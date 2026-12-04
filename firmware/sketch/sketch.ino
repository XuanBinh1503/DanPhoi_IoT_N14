#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// ==================== CẤU HÌNH CHÂN GPIO ====================
#define PIN_RAIN        34   // Cảm biến Nước mưa FC-37 (Analog ADC1_CH6 - Input Only)
#define PIN_WIND        33   // Cảm biến Tốc độ gió (Analog ADC1_CH5)
#define PIN_LDR         32   // Cảm biến Ánh sáng LDR (Analog ADC1_CH4)
#define PIN_DHT         4    // Cảm biến Nhiệt độ - Độ ẩm DHT22 (Digital 1-Wire)

#define PIN_IN1         25   // L298N IN1 (Chiều Thu vào)
#define PIN_IN2         26   // L298N IN2 (Chiều Mở ra)
#define PIN_ENA         27   // L298N ENA (PWM)
#define PIN_SERVO       16   // Động cơ Servo mô phỏng cơ cấu Tay đòn Giàn phơi (0°-180°)

#define PIN_SW_RET      18   // Limit Switch Thu hết (Red - Pullup)
#define PIN_SW_EXT      19   // Limit Switch Mở hết (Green - Pullup)

// Cụm 3 nút nhấn điều khiển cơ học tại tủ điện (HMI Local Control)
#define PIN_BTN_EXT     23   // Nút nhấn Mở giàn tại chỗ (Blue - Pullup)
#define PIN_BTN_RET     17   // Nút nhấn Thu giàn tại chỗ (Yellow - Pullup, nhãn TX2 trên Wokwi)
#define PIN_BTN_STOP    5    // Nút nhấn E-Stop / Đổi chế độ Auto-Manual tại chỗ (Black - Pullup)

#define PIN_LED_RAIN    12   // LED Đỏ - Báo mưa
#define PIN_LED_MOTOR   13   // LED Vàng - Báo motor chạy
#define PIN_LED_OK      14   // LED Xanh - Báo hệ thống OK
#define PIN_BUZZER      15   // Còi Buzzer

#define SCREEN_WIDTH    128
#define SCREEN_HEIGHT   64
#define OLED_RESET      -1
#define SCREEN_ADDRESS  0x3C

// ==================== ĐỊNH NGHĨA STATE MACHINE (9 TRẠNG THÁI) ====================
enum SystemState {
  ST_IDLE,          // Dàn mở, trời nắng, chờ sự kiện
  ST_DETECTING,     // Phát hiện mưa, xác nhận 3 lần lọc nhiễu
  ST_RETRACTING,    // Motor đang kéo giàn phơi vào
  ST_RETRACTED,     // Dàn phơi đã thu gọn hoàn toàn
  ST_RAIN_DELAY,    // Tạnh mưa, chờ bộ đếm delay trước khi mở lại
  ST_EXTENDING,     // Motor đang kéo giàn phơi ra
  ST_NIGHT_MODE,    // Chế độ ban đêm (thu giàn vào)
  ST_MANUAL,        // Chế độ can thiệp thủ công (khóa auto)
  ST_ERROR          // Lỗi kẹt motor hoặc quá thời gian bảo vệ
};

SystemState currentState = ST_IDLE;
const char* stateNames[] = {
  "IDLE", "DETECTING", "RETRACTING", "RETRACTED",
  "RAIN_DELAY", "EXTENDING", "NIGHT_MODE", "MANUAL", "ERROR"
};

// ==================== CẤU HÌNH MẠNG & MQTT (CHUẨN KIẾN TRÚC 4 KHỐI) ====================
const char* WIFI_SSID     = "Wokwi-GUEST";
const char* WIFI_PASS     = "";
const char* MQTT_BROKER   = "broker.hivemq.com";
const int   MQTT_PORT     = 1883;
const char* CLIENT_ID     = "SmartDryingRack_N14_ESP32";
const char* DEVICE_PASS   = "n14_secure_pass";

// 4 Nhóm Topic MQTT chuẩn hóa theo project-rules.md
#define TOPIC_AUTH_REQ      "dphoi_n14/auth/req"
#define TOPIC_AUTH_RES      "dphoi_n14/auth/res"
#define TOPIC_COLLECT       "dphoi_n14/collect"
#define TOPIC_CONTROL       "dphoi_n14/control"
#define TOPIC_KEEP_ALIVE    "dphoi_n14/keep_alive"
#define TOPIC_CONFIG        "dphoi_n14/config"       // Server -> ESP32: cập nhật ngưỡng (kèm KEY)
#define TOPIC_CONFIG_ACK    "dphoi_n14/config/ack"   // ESP32 -> Server: xác nhận ngưỡng đang áp dụng

// ==================== THIẾT LẬP THƯ VIỆN & BIẾN TOÀN CỤC ====================
DHT dht(PIN_DHT, DHT22);
Adafruit_SSD1306 oled(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
WiFiClient espClient;
PubSubClient mqtt(espClient);

// Biến xác thực mạng & Khóa phiên KEY (Network Authentication Lock)
bool isAuthenticated = false;
char sessionKey[65] = "";
unsigned long lastAuthAttempt = 0;
const unsigned long AUTH_RETRY_INTERVAL = 5000; // Thử lại xác thực mỗi 5s nếu chưa nhận được PASS

// Ngưỡng mặc định cảm biến
int  RAIN_THRESHOLD       = 2000;    // ADC < 2000 coi như có mưa (FC-37)
int  WIND_THRESHOLD       = 2500;    // ADC > 2500 coi như gió mạnh nguy hiểm
unsigned long RAIN_DELAY_MS = 5000;  // Giả lập Wokwi: 5 giây (thực tế 5 phút) - đổi được qua topic config
const unsigned long MOTOR_TIMEOUT_MS = 8000; // Timeout bảo vệ động cơ 8s
const unsigned long RACK_SIM_TRAVEL_MS = 5000; // Thời gian nội suy hành trình tay đòn 0-100% (5s)

// 4 Mốc ngưỡng ánh sáng chuẩn (theo Lux)
float LUX_NIGHT_THRESHOLD  = 50.0;   // Mốc 1: Ban đêm (< 50 lux) - đổi được qua topic config
float LUX_WEAK_SUNSHINE    = 100.0;  // Mốc 2: Nắng nhẹ (>= 100 lux mới mở lại sau đêm) - đổi được qua topic config
const float LUX_NORMAL_SUNSHINE  = 500.0;  // Mốc 3: Nắng vừa (500 - 700 lux)
const float LUX_BRIGHT_SUNSHINE  = 800.0;  // Mốc 4: Nắng to (> 800 lux)

float currentLux = 500.0; // Biến lưu trữ giá trị Lux hiện tại

// Giữ giàn ở trạng thái thu khi lệnh thu đến từ dự báo mưa (Node-RED) hoặc lịch hẹn (Server)
// -> tránh việc FSM tự mở lại sau RAIN_DELAY chỉ vì cảm biến tại chỗ chưa thấy mưa
unsigned long FORECAST_HOLD_MS = 1800000UL;  // Giữ 30 phút cho lệnh dự báo (đổi được qua topic config)
bool holdRetracted = false;                  // Đang giữ giàn thu
unsigned long holdStartMs = 0;
unsigned long holdDurationMs = 0;            // 0 = giữ cho tới khi có lệnh extend/auto/reset

// Còi không chặn (non-blocking buzzer)
int  buzFreq = 0, buzRemaining = 0;
unsigned long buzDurMs = 0, buzNextMs = 0;
bool buzOn = false;

// Kết nối mạng không chặn
unsigned long lastWifiAttempt = 0, lastMqttAttempt = 0;
const unsigned long NET_RETRY_MS = 5000;
bool wasMqttConnected = false;

// Biến cảm biến và trạng thái
float temp = 0.0, hum = 0.0;
int rainVal = 0, windVal = 0, ldrVal = 0;
bool raining = false, windy = false, isNight = false;
bool autoMode = true;
int rackPercent = 100; // 100% = Mở hết (IDLE), 0% = Thu hết (RETRACTED)
int motionStartPct = 100; // Vị trí % bắt đầu khi motor chuyển động

// Biến đo thời gian không chặn (Non-blocking Timers)
unsigned long lastSensorPublish = 0;
unsigned long lastHeartbeat = 0;
unsigned long motorStartTime = 0;
unsigned long rainDelayStartTime = 0;
unsigned long rainDetectTimer = 0;
unsigned long lastServoPulseMs = 0;
unsigned long lastLocalBtnMs = 0;
bool prevBtnExt = HIGH, prevBtnRet = HIGH, prevBtnStop = HIGH;
int rainConfirmCounter = 0;

// ==================== KHAI BÁO NGUYÊN MẪU HÀM ====================
void setupPins();
void connectWiFi();
void connectMQTT();
void sendAuthRequest();
void mqttCallback(char* topic, byte* payload, unsigned int length);
float readLux();
void readSensors();
int  dryingIdx();
void handleLocalButtons();
void runStateMachine();
void toState(SystemState next, const char* reason);
void motorControl(int direction, int speed); // 0: Dừng, 1: Kéo vào, 2: Kéo ra
void updateLEDs();
void updateServoActuator();
void beep(int freq, int duration, int times);
void serviceBuzzer();
void maintainNetwork();
void handleConfig(JsonDocument& doc);
void publishConfigAck(bool ok, const char* msg);
bool holdActive();
void setHold(unsigned long durationMs, const char* why);
void clearHold(const char* why);
void publishSensors();
void publishKeepAlive();
void updateOLED();

// ==================== SETUP ====================
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== HE THONG DAN PHOI QUAN AO TU DONG V2.0 (4-TIER ARCH) ===");

  setupPins();
  dht.begin();

  if (oled.begin(SSD1306_SWITCHCAPVCC, SCREEN_ADDRESS)) {
    oled.clearDisplay();
    oled.setTextColor(SSD1306_WHITE);
    oled.setTextSize(1);
    oled.setCursor(10, 20);
    oled.println("DAN PHOI THONG MINH");
    oled.setCursor(10, 40);
    oled.println("Khoi dong...");
    oled.display();
  }

  connectWiFi();
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setCallback(mqttCallback);

  beep(2000, 100, 1);
  toState(ST_IDLE, "Boot Complete");
}


// ==================== MAIN LOOP ====================
void loop() {
  maintainNetwork();          // Không chặn: mỗi 5s thử lại Wi-Fi/MQTT một lần, FSM vẫn chạy khi mất mạng
  if (mqtt.connected()) mqtt.loop();
  serviceBuzzer();

  // Định kỳ thử lại xác thực nếu chưa nhận được PASS từ Server
  if (mqtt.connected() && !isAuthenticated) {
    if (millis() - lastAuthAttempt >= AUTH_RETRY_INTERVAL) {
      sendAuthRequest();
    }
  }

  readSensors();
  handleLocalButtons();
  runStateMachine();
  updateLEDs();
  updateServoActuator();

  // Gửi telemetry mỗi 2 giây (Chỉ gửi khi đã xác thực mạng thành công)
  if (millis() - lastSensorPublish >= 2000) {
    lastSensorPublish = millis();
    if (isAuthenticated) {
      publishSensors();
    }
    updateOLED();
  }

  // Gửi nhịp tim keep_alive mỗi 15 giây
  if (millis() - lastHeartbeat >= 15000) {
    lastHeartbeat = millis();
    publishKeepAlive();
  }
}


// ==================== XỬ LÝ PHẦN CỨNG & CẢM BIẾN ====================
void setupPins() {
  pinMode(PIN_RAIN, INPUT);
  pinMode(PIN_WIND, INPUT);
  pinMode(PIN_LDR, INPUT);

  pinMode(PIN_IN1, OUTPUT);
  pinMode(PIN_IN2, OUTPUT);
  pinMode(PIN_ENA, OUTPUT);
  pinMode(PIN_SERVO, OUTPUT);
  digitalWrite(PIN_SERVO, LOW);

  pinMode(PIN_SW_RET, INPUT_PULLUP);
  pinMode(PIN_SW_EXT, INPUT_PULLUP);

  pinMode(PIN_BTN_EXT, INPUT_PULLUP);
  pinMode(PIN_BTN_RET, INPUT_PULLUP);
  pinMode(PIN_BTN_STOP, INPUT_PULLUP);

  pinMode(PIN_LED_RAIN, OUTPUT);
  pinMode(PIN_LED_MOTOR, OUTPUT);
  pinMode(PIN_LED_OK, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);

  motorControl(0, 0);
}

// Hàm chuyển đổi từ giá trị ADC ESP32 sang Lux thực tế
float readLux() {
  int rawADC = analogRead(PIN_LDR);
  float vOut = (float)rawADC / 4095.0 * 3.3;
  if (vOut <= 0.05) return 0.1;
  if (vOut >= 3.25) return 1000.0;

  // Công thức đặc tuyến quang trở LDR module: Vout = Vcc * (10k / (R_ldr + 10k))
  float rLdr = 10000.0 * (3.3 - vOut) / vOut;
  float lux = pow(50.0 * 1e3 * pow(10, 0.7) / rLdr, (1.0 / 0.7));
  return constrain(lux, 0.1, 1000.0);
}

void readSensors() {
  rainVal    = analogRead(PIN_RAIN);
  windVal    = analogRead(PIN_WIND);
  currentLux = readLux();
  ldrVal     = (int)currentLux; // Lưu giá trị Lux để hiển thị và gửi telemetry

  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (!isnan(t)) temp = t;
  if (!isnan(h)) hum  = h;

  // Xử lý mức logic thời tiết từ các cảm biến độc lập
  raining = (rainVal < RAIN_THRESHOLD);         // FC-37: Mưa làm tụt điện áp ADC < 2000
  windy   = (windVal > WIND_THRESHOLD);         // Gió bão nguy hiểm khi ADC > 2500
  isNight = (currentLux < LUX_NIGHT_THRESHOLD);  // Mốc 1: < 50 lux là kích hoạt Night Mode
}

// Thuật toán tính Smart Drying Index (0 - 100) theo đề tài
int dryingIdx() {
  int s = 0;
  // Nhiệt độ (max 35 điểm)
  if (temp >= 30 && temp <= 38) s += 35;
  else if (temp >= 25) s += 25;
  else if (temp >= 20) s += 15;

  // Độ ẩm (max 30 điểm)
  if (hum < 40) s += 30;
  else if (hum < 60) s += 20;
  else if (hum < 75) s += 10;

  // Ánh sáng LDR theo 4 mốc chuẩn (max 20 điểm)
  if (currentLux >= LUX_BRIGHT_SUNSHINE) {
    s += 20; // Mốc 4: > 800 lux (Nắng gắt rực rỡ)
  } else if (currentLux >= LUX_NORMAL_SUNSHINE) {
    s += 15; // Mốc 3: 500 - 700 lux (Nắng vừa)
  } else if (currentLux >= LUX_WEAK_SUNSHINE) {
    s += 8;  // Mốc 2: 100 - 300 lux (Nắng yếu / Râm mát)
  } else {
    s += 0;  // Mốc 1: < 50 lux (Ban đêm / Trời tối)
  }

  // Gió hỗ trợ (max 15 điểm)
  if (!windy && windVal > 500) s += 15;

  // Phạt trừ nặng khi mưa (-50 điểm)
  if (raining) s -= 50;

  return constrain(s, 0, 100);
}

// ==================== ĐIỀU KHIỂN ĐỘNG CƠ & HIỆN THỊ ====================
void motorControl(int direction, int speed) {
  if (direction == 1) {        // Thu vào (RETRACT)
    digitalWrite(PIN_IN1, HIGH);
    digitalWrite(PIN_IN2, LOW);
    analogWrite(PIN_ENA, speed);
  } else if (direction == 2) { // Kéo ra (EXTEND)
    digitalWrite(PIN_IN1, LOW);
    digitalWrite(PIN_IN2, HIGH);
    analogWrite(PIN_ENA, speed);
  } else {                     // Dừng (STOP)
    digitalWrite(PIN_IN1, LOW);
    digitalWrite(PIN_IN2, LOW);
    analogWrite(PIN_ENA, 0);
  }
}

// Còi KHÔNG CHẶN: beep() chỉ ghi lịch phát, serviceBuzzer() trong loop() bật/tắt theo millis()
void beep(int freq, int duration, int times) {
  noTone(PIN_BUZZER);
  buzFreq = freq;
  buzDurMs = duration;
  buzRemaining = times;
  buzOn = false;
  buzNextMs = millis();
}

void serviceBuzzer() {
  if (buzRemaining <= 0 && !buzOn) return;
  unsigned long now = millis();
  if ((long)(now - buzNextMs) < 0) return;
  if (!buzOn) {
    tone(PIN_BUZZER, buzFreq);
    buzOn = true;
    buzNextMs = now + buzDurMs;
  } else {
    noTone(PIN_BUZZER);
    buzOn = false;
    buzRemaining--;
    buzNextMs = now + 50;   // Khoảng nghỉ 50ms giữa 2 tiếng bíp
  }
}

// ==================== GIỮ GIÀN THU (DỰ BÁO / LỊCH HẸN) ====================
bool holdActive() {
  if (!holdRetracted) return false;
  if (holdDurationMs > 0 && millis() - holdStartMs >= holdDurationMs) {
    holdRetracted = false;
    Serial.println("[HOLD] Het thoi gian giu gian thu, FSM duoc phep mo lai");
    return false;
  }
  return true;
}

void setHold(unsigned long durationMs, const char* why) {
  holdRetracted = true;
  holdStartMs = millis();
  holdDurationMs = durationMs;
  if (durationMs > 0) Serial.printf("[HOLD] Giu gian thu %lus | Ly do: %s\n", durationMs / 1000, why);
  else Serial.printf("[HOLD] Giu gian thu den khi co lenh mo | Ly do: %s\n", why);
}

void clearHold(const char* why) {
  if (holdRetracted) Serial.printf("[HOLD] Huy giu gian thu | Ly do: %s\n", why);
  holdRetracted = false;
}

void updateLEDs() {
  digitalWrite(PIN_LED_RAIN, raining ? HIGH : LOW);
  digitalWrite(PIN_LED_OK, (currentState != ST_ERROR) ? HIGH : LOW);

  // LED Vàng nhấp nháy khi động cơ chuyển động
  if (currentState == ST_RETRACTING || currentState == ST_EXTENDING) {
    digitalWrite(PIN_LED_MOTOR, (millis() / 250) % 2 == 0 ? HIGH : LOW);
  } else {
    digitalWrite(PIN_LED_MOTOR, LOW);
  }
}

void updateServoActuator() {
  // Chu kỳ làm tươi chuẩn RC Servo 50Hz (mỗi 20ms phát 1 xung 544us - 2400us ứng với 0° - 180°)
  if (millis() - lastServoPulseMs >= 20) {
    lastServoPulseMs = millis();
    int angle = map(constrain(rackPercent, 0, 100), 0, 100, 0, 180);
    int pulseUs = map(angle, 0, 180, 544, 2400);
    digitalWrite(PIN_SERVO, HIGH);
    delayMicroseconds(pulseUs);
    digitalWrite(PIN_SERVO, LOW);
  }
}

void handleLocalButtons() {
  bool curExt  = digitalRead(PIN_BTN_EXT);
  bool curRet  = digitalRead(PIN_BTN_RET);
  bool curStop = digitalRead(PIN_BTN_STOP);
  unsigned long now = millis();

  // Bắt sườn xuống (HIGH -> LOW) kèm chống dội phím 250ms
  if (now - lastLocalBtnMs >= 250) {
    if (prevBtnStop == HIGH && curStop == LOW) {
      lastLocalBtnMs = now;
      if (currentState == ST_RETRACTING || currentState == ST_EXTENDING) {
        // Đang chuyển động -> Dừng khẩn cấp E-Stop tại chỗ
        autoMode = false;
        motorControl(0, 0);
        beep(1500, 150, 2);
        toState(ST_MANUAL, "Local Button E-Stop");
      } else if (currentState == ST_ERROR) {
        // Đang báo lỗi -> Reset lỗi tại chỗ về AUTO
        autoMode = true;
        beep(2000, 80, 2);
        toState(ST_IDLE, "Local Button Reset Error");
      } else {
        // Đang đứng yên -> Đảo chế độ AUTO <-> MANUAL
        autoMode = !autoMode;
        beep(2000, 80, 1);
        toState(autoMode ? ST_IDLE : ST_MANUAL, autoMode ? "Local Button -> AUTO" : "Local Button -> MANUAL");
      }
      updateOLED();
    } else if (prevBtnExt == HIGH && curExt == LOW) {
      lastLocalBtnMs = now;
      if (currentState == ST_ERROR) {
        Serial.println("⚠️ [LOCAL BTN] Dang o ST_ERROR! Bam nut E-Stop/Mode de Reset loi truoc.");
        beep(1000, 150, 1);
      } else if (currentState != ST_EXTENDING && !(currentState == ST_IDLE && rackPercent == 100) && digitalRead(PIN_SW_EXT) != LOW) {
        autoMode = false;
        beep(2000, 60, 1);
        toState(ST_EXTENDING, "Local Button Extend");
      }
    } else if (prevBtnRet == HIGH && curRet == LOW) {
      lastLocalBtnMs = now;
      if (currentState == ST_ERROR) {
        Serial.println("⚠️ [LOCAL BTN] Dang o ST_ERROR! Bam nut E-Stop/Mode de Reset loi truoc.");
        beep(1000, 150, 1);
      } else if (currentState != ST_RETRACTING && currentState != ST_RETRACTED && !(currentState == ST_NIGHT_MODE && rackPercent == 0) && digitalRead(PIN_SW_RET) != LOW) {
        autoMode = false;
        beep(2000, 60, 1);
        toState(ST_RETRACTING, "Local Button Retract");
      }
    }
  }

  prevBtnExt  = curExt;
  prevBtnRet  = curRet;
  prevBtnStop = curStop;
}

// ==================== STATE MACHINE LOGIC ====================
void toState(SystemState next, const char* reason) {
  Serial.print("[STATE CHANGE] ");
  Serial.print(stateNames[currentState]);
  Serial.print(" -> ");
  Serial.print(stateNames[next]);
  Serial.print(" | Ly do: ");
  Serial.println(reason);

  currentState = next;
  publishKeepAlive();

  switch (currentState) {
    case ST_IDLE:
      motorControl(0, 0);
      rackPercent = 100;
      break;

    case ST_DETECTING:
      rainConfirmCounter = 0;
      rainDetectTimer = millis();
      break;

    case ST_RETRACTING:
      motionStartPct = rackPercent;
      motorControl(1, 255);
      motorStartTime = millis();
      break;

    case ST_RETRACTED:
      motorControl(0, 0);
      rackPercent = 0;
      break;

    case ST_RAIN_DELAY:
      motorControl(0, 0);
      rainDelayStartTime = millis();
      break;

    case ST_EXTENDING:
      motionStartPct = rackPercent;
      motorControl(2, 255);
      motorStartTime = millis();
      break;

    case ST_NIGHT_MODE:
      if (rackPercent > 0) {
        toState(ST_RETRACTING, "Night auto-retract");
      } else {
        motorControl(0, 0);
      }
      break;

    case ST_MANUAL:
      break;

    case ST_ERROR:
      motorControl(0, 0);
      beep(1000, 300, 2);
      publishKeepAlive();
      break;
  }
}

void runStateMachine() {
  bool swRetracted = (digitalRead(PIN_SW_RET) == LOW); // Nhấn nút SW1
  bool swExtended  = (digitalRead(PIN_SW_EXT) == LOW); // Nhấn nút SW2

  switch (currentState) {
    case ST_IDLE:
      if (autoMode) {
        if (raining) {
          toState(ST_DETECTING, "Rain sensor triggered");
        } else if (windy) {
          toState(ST_RETRACTING, "Wind sensor triggered (Gio manh)");
        } else if (isNight) {
          toState(ST_NIGHT_MODE, "Troi toi hoac qua gio");
        }
      }
      break;

    case ST_DETECTING:
      if (raining) {
        if (millis() - rainDetectTimer >= 500) {
          rainDetectTimer = millis();
          rainConfirmCounter++;
          if (rainConfirmCounter >= 3) {
            beep(1500, 200, 3);
            toState(ST_RETRACTING, "Rain confirmed 3x");
          }
        }
      } else {
        rainConfirmCounter = 0;
        toState(ST_IDLE, "False alarm (Mua thoang qua)");
      }
      break;

    case ST_RETRACTING: {
      unsigned long elapsed = millis() - motorStartTime;
      if (swRetracted) {
        toState(ST_RETRACTED, "Limit Switch SW1 triggered");
      } else if (elapsed > MOTOR_TIMEOUT_MS) {
        toState(ST_ERROR, "Motor Timeout (8s)");
      } else {
        int deltaPct = (int)((elapsed * 100UL) / RACK_SIM_TRAVEL_MS);
        rackPercent = max(5, motionStartPct - deltaPct);
      }
      break;
    }

    case ST_RETRACTED:
      if (autoMode) {
        if (isNight) {
          toState(ST_NIGHT_MODE, "Duy tri trang thai Night Mode khi troi toi");
        } else if (holdActive()) {
          // Đang giữ giàn thu theo dự báo mưa / lịch hẹn -> chưa đếm RAIN_DELAY
        } else if (!raining && !windy) {
          toState(ST_RAIN_DELAY, "Mua/gio da het, bat dau cho");
        }
      }
      break;

    case ST_RAIN_DELAY:
      if (raining) {
        toState(ST_RETRACTED, "Mua tro lai trong thoi gian delay");
      } else if (windy) {
        toState(ST_RETRACTED, "Gio manh trong thoi gian delay");
      } else if (isNight) {
        toState(ST_NIGHT_MODE, "Chuyen dem trong thoi gian delay");
      } else if (millis() - rainDelayStartTime >= RAIN_DELAY_MS) {
        // Khóa mạng: Chỉ mở giàn khi đã xác thực mạng thành công
        if (isAuthenticated) {
          toState(ST_EXTENDING, "Het thoi gian delay, phoi lai");
        } else {
          Serial.println("🔒 [FSM Lock] Chua xac thuc mang, giu nguyen gian phoi thu gon!");
        }
      }
      break;

    case ST_EXTENDING: {
      unsigned long elapsed = millis() - motorStartTime;
      if (raining) {
        toState(ST_RETRACTING, "Troi mua khi dang extend");
      } else if (windy) {
        toState(ST_RETRACTING, "Gio manh khi dang extend");
      } else if (autoMode && isNight) {
        toState(ST_RETRACTING, "Troi toi khi dang extend");
      } else if (swExtended) {
        if (autoMode) {
          toState(ST_IDLE, "Limit Switch SW2 triggered");
        } else {
          rackPercent = 100;   // Thủ công: về MANUAL để vẫn còn nhánh bảo vệ mưa khẩn cấp
          toState(ST_MANUAL, "Limit Switch SW2 triggered (giu che do thu cong)");
        }
      } else if (elapsed > MOTOR_TIMEOUT_MS) {
        toState(ST_ERROR, "Motor Timeout khi mo (8s)");
      } else {
        int deltaPct = (int)((elapsed * 100UL) / RACK_SIM_TRAVEL_MS);
        rackPercent = min(95, motionStartPct + deltaPct);
      }
      break;
    }

    case ST_NIGHT_MODE:
      // Chỉ tự động mở khi trời sáng (Lux >= 100), hết tối, và điều kiện thời tiết khô ráo, không gió giật
      if (autoMode && !holdActive() && !isNight && currentLux >= LUX_WEAK_SUNSHINE && !raining && !windy) {
        if (isAuthenticated) {
          toState(ST_EXTENDING, "Troi sang va thoi tiet tot, tu dong mo gian");
        }
      }
      break;

    case ST_MANUAL:
      // 1. Bảo vệ khẩn cấp: Mưa to luôn tự động thu giàn bảo vệ quần áo
      if (raining && rackPercent > 0) {
        toState(ST_RETRACTING, "Emergency rain in manual mode");
      }
      // 2. Nút vật lý SW1 để thu luôn được phép, SW2 mở giàn cần xác thực mạng
      else if (swRetracted && rackPercent > 0) {
        toState(ST_RETRACTING, "Manual button SW1 pressed");
      } else if (swExtended && rackPercent < 100) {
        if (isAuthenticated) {
          toState(ST_EXTENDING, "Manual button SW2 pressed");
        } else {
          Serial.println("🔒 [FSM Lock] Chua xac thuc mang, tu choi lenh mo gian thu cong!");
          beep(1000, 100, 1);
        }
      }
      break;

    case ST_ERROR:
      // 1. Cảnh báo bíp chu kỳ mỗi 3 giây (non-blocking)
      static unsigned long lastErrorBeep = 0;
      if (millis() - lastErrorBeep >= 3000) {
        lastErrorBeep = millis();
        tone(PIN_BUZZER, 1000, 100);
      }

      // 2. Nhấn nút SW1 hoặc SW2 để Reset thoát khỏi trạng thái lỗi trực tiếp trên mạch
      if (swRetracted || swExtended) {
        noTone(PIN_BUZZER);
        beep(2000, 150, 2); // 2 tiếng bíp xác nhận reset thành công
        Serial.println("[RESET] Da nhan nut thoat trang thai ERROR");

        // Trở về trạng thái an toàn phù hợp với thời tiết hiện tại
        if (raining) {
          toState(ST_RETRACTED, "Reset loi ve RETRACTED vi troi dang mua");
        } else {
          autoMode = true;
          toState(ST_IDLE, "Reset loi ve IDLE va bat lai Auto");
        }
      }
      break;
  }
}


// ==================== GIAO TIẾP MQTT & WIFI ====================
// Chỉ chờ Wi-Fi tối đa 10s lúc khởi động; nếu chưa có mạng thì FSM vẫn chạy cục bộ
void connectWiFi() {
  Serial.print("Dang ket noi WiFi");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  lastWifiAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - lastWifiAttempt < 10000) {
    delay(250);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi Connected! IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("\n[WiFi] Chua ket noi duoc, chay che do cuc bo va thu lai trong loop()");
  }
}

// Thử kết nối MQTT đúng 1 lần (không có vòng lặp chờ)
void connectMQTT() {
  Serial.print("Dang ket noi MQTT Broker...");
  if (mqtt.connect(CLIENT_ID)) {
    Serial.println(" Thanh cong!");
    mqtt.subscribe(TOPIC_AUTH_RES);   // Nhận kết quả xác thực
    mqtt.subscribe(TOPIC_CONTROL);    // Nhận lệnh điều khiển
    mqtt.subscribe(TOPIC_CONFIG);     // Nhận cấu hình ngưỡng
    Serial.println("📡 [MQTT] Da subscribe " TOPIC_AUTH_RES ", " TOPIC_CONTROL ", " TOPIC_CONFIG);
    sendAuthRequest();                // Bắt tay xác thực ngay sau khi kết nối
  } else {
    Serial.printf(" That bai, rc=%d. Thu lai sau %lus (FSM van chay)\n", mqtt.state(), NET_RETRY_MS / 1000);
  }
}

// Giữ kết nối Wi-Fi/MQTT theo kiểu KHÔNG CHẶN, gọi mỗi vòng loop()
void maintainNetwork() {
  unsigned long now = millis();

  // Phát hiện vừa mất MQTT -> hủy phiên, khi kết nối lại sẽ xác thực lấy KEY mới
  if (wasMqttConnected && !mqtt.connected()) {
    wasMqttConnected = false;
    isAuthenticated = false;
    sessionKey[0] = '\0';
    Serial.println("⚠️ [NET] Mat ket noi MQTT -> khoa phien, FSM tiep tuc bao ve cuc bo");
  }

  if (WiFi.status() != WL_CONNECTED) {
    if (now - lastWifiAttempt >= NET_RETRY_MS) {
      lastWifiAttempt = now;
      Serial.println("[WiFi] Mat ket noi, thu ket noi lai...");
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASS);
    }
    return;
  }

  if (!mqtt.connected()) {
    if (lastMqttAttempt == 0 || now - lastMqttAttempt >= NET_RETRY_MS) {
      lastMqttAttempt = now;
      connectMQTT();
      if (mqtt.connected()) wasMqttConnected = true;
    }
  }
}

void sendAuthRequest() {
  lastAuthAttempt = millis();
  StaticJsonDocument<150> doc;
  doc["id"]     = CLIENT_ID;
  doc["passwd"] = DEVICE_PASS;
  doc["ts"]     = millis() / 1000;

  char buf[150];
  serializeJson(doc, buf);
  mqtt.publish(TOPIC_AUTH_REQ, buf);
  Serial.println("📤 [AUTH] Da phat yeu cau xac thuc len " TOPIC_AUTH_REQ);
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  StaticJsonDocument<384> doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.println("⚠️ [MQTT] Loi parse JSON payload");
    return;
  }

  // 1. Xử lý phản hồi xác thực từ Server (Topic: dphoi_n14/auth/res)
  if (strcmp(topic, TOPIC_AUTH_RES) == 0) {
    const char* id = doc["id"];
    if (id && strcmp(id, CLIENT_ID) == 0) {
      const char* result = doc["result"];
      if (result && strcmp(result, "PASS") == 0) {
        const char* key = doc["key"];
        if (key) {
          strncpy(sessionKey, key, sizeof(sessionKey) - 1);
        }
        isAuthenticated = true;
        beep(2000, 100, 2);
        Serial.printf("🎉 [AUTH] XAC THUC THANH CONG! KEY = %.4s**** (an bot)\n", sessionKey);
        publishKeepAlive();
      } else {
        isAuthenticated = false;
        const char* msg = doc["msg"];
        Serial.printf("❌ [AUTH] XAC THUC THAT BAI: %s\n", msg ? msg : "Unknown");
        beep(1000, 300, 1);
      }
      updateOLED();
    }
  }
  // 2. Cập nhật cấu hình ngưỡng từ Server (Topic: dphoi_n14/config)
  else if (strcmp(topic, TOPIC_CONFIG) == 0) {
    const char* id = doc["id"];
    if (id && strcmp(id, CLIENT_ID) != 0) return;
    const char* cfgKey = doc["key"];
    if (!isAuthenticated || !cfgKey || strlen(sessionKey) == 0 || strcmp(cfgKey, sessionKey) != 0) {
      Serial.println("🔒 [SECURITY] Tu choi cau hinh do sai hoac thieu Session Key!");
      return;
    }
    handleConfig(doc);
  }
  // 3. Xử lý lệnh điều khiển từ Server (Topic: dphoi_n14/control)
  else if (strcmp(topic, TOPIC_CONTROL) == 0) {
    const char* id = doc["id"];
    if (id && strcmp(id, CLIENT_ID) != 0) {
      return; // Bỏ qua nếu lệnh dành cho thiết bị khác
    }

    if (!isAuthenticated) {
      Serial.println("🔒 [CONTROL] Tu choi lenh vi thiet bi chua xac thuc mang!");
      return;
    }

    const char* cmdKey = doc["key"];
    if (!cmdKey || strlen(sessionKey) == 0 || strcmp(cmdKey, sessionKey) != 0) {
      Serial.println("🔒 [SECURITY] Tu choi lenh dieu khien do sai hoac thieu Session Key!");
      return;
    }

    const char* action = doc["action"];
    const char* source = doc["source"] | "unknown";
    bool isManualWebCmd = (strcmp(source, "web_dashboard") == 0);
    bool isForecastCmd  = (strcmp(source, "forecast_rain_high") == 0);
    bool isScheduleCmd  = (strcmp(source, "schedule") == 0);

    Serial.printf("🎮 [MQTT CONTROL NHAN]: action=%s | source=%s | state=%s\n",
                  action ? action : "null", source, stateNames[currentState]);
    if (!action) return;

    // 1. Khi đang ở trạng thái LỖI KẸT MOTOR (ST_ERROR), chỉ cho phép lệnh 'reset', 'auto' hoặc 'stop'
    if (currentState == ST_ERROR &&
        strcmp(action, "reset") != 0 &&
        strcmp(action, "auto") != 0 &&
        strcmp(action, "stop") != 0) {
      Serial.println("⚠️ [SAFETY] Dang o ST_ERROR! Vui long Reset loi truoc khi dieu khien motor.");
      return;
    }

    bool swRetracted = (digitalRead(PIN_SW_RET) == LOW);
    bool swExtended  = (digitalRead(PIN_SW_EXT) == LOW);

    if (strcmp(action, "retract") == 0) {
      // Lệnh thu chủ động (dự báo / lịch hẹn): giữ giàn thu, kể cả khi giàn đã thu sẵn
      if (isForecastCmd) setHold(FORECAST_HOLD_MS, "Du bao mua (Open-Meteo)");
      else if (isScheduleCmd) setHold(0, "Lich hen thu gian");
      if (currentState == ST_RETRACTING) {
        Serial.println("ℹ️ [FSM] Bo qua retract: Motor dang thu gian (giu nguyen bo dem Timeout 8s).");
        return;
      }
      if (currentState == ST_RETRACTED || swRetracted || (currentState == ST_NIGHT_MODE && rackPercent == 0)) {
        Serial.println("ℹ️ [FSM] Bo qua retract: Gian phoi da thu gon 0%.");
        return;
      }
      if (isManualWebCmd) autoMode = false; // Khóa Manual theo chuẩn TC15
      toState(ST_RETRACTING, "Server Command Retract");

    } else if (strcmp(action, "extend") == 0) {
      clearHold("Lenh extend");
      if (currentState == ST_EXTENDING) {
        Serial.println("ℹ️ [FSM] Bo qua extend: Motor dang keo gian ra (giu nguyen bo dem Timeout 8s).");
        return;
      }
      if ((currentState == ST_IDLE && rackPercent == 100) || swExtended) {
        Serial.println("ℹ️ [FSM] Bo qua extend: Gian phoi da mo het 100%.");
        return;
      }
      if (isManualWebCmd) autoMode = false; // Khóa Manual theo chuẩn TC15
      toState(ST_EXTENDING, "Server Command Extend");

    } else if (strcmp(action, "stop") == 0) {
      autoMode = false;
      motorControl(0, 0);
      toState(ST_MANUAL, "Server Command Stop");

    } else if (strcmp(action, "reset") == 0) {
      clearHold("Lenh reset");
      toState(ST_IDLE, "Server Reset Command");

    } else if (strcmp(action, "auto") == 0) {
      clearHold("Lenh auto");
      autoMode = true;
      toState(ST_IDLE, "Chuyen che do AUTO");

    } else if (strcmp(action, "manual") == 0) {
      autoMode = false;
      motorControl(0, 0);
      toState(ST_MANUAL, "Chuyen che do MANUAL");
    }
  }
}

// Áp dụng cấu hình ngưỡng nhận qua MQTT (chỉ nhận giá trị trong khoảng hợp lệ)
void handleConfig(JsonDocument& doc) {
  int changed = 0;
  if (doc.containsKey("rain_th")) {
    int v = doc["rain_th"]; if (v >= 200 && v <= 4000) { RAIN_THRESHOLD = v; changed++; }
  }
  if (doc.containsKey("wind_th")) {
    int v = doc["wind_th"]; if (v >= 500 && v <= 4095) { WIND_THRESHOLD = v; changed++; }
  }
  if (doc.containsKey("lux_night")) {
    float v = doc["lux_night"]; if (v >= 1 && v <= 500) { LUX_NIGHT_THRESHOLD = v; changed++; }
  }
  if (doc.containsKey("lux_day")) {
    float v = doc["lux_day"]; if (v >= 2 && v <= 1000) { LUX_WEAK_SUNSHINE = v; changed++; }
  }
  // Giữ khoảng trễ (hysteresis) giữa ngưỡng tối và ngưỡng sáng
  if (LUX_WEAK_SUNSHINE <= LUX_NIGHT_THRESHOLD) LUX_WEAK_SUNSHINE = LUX_NIGHT_THRESHOLD * 2;
  if (doc.containsKey("rain_delay_s")) {
    long v = doc["rain_delay_s"]; if (v >= 1 && v <= 3600) { RAIN_DELAY_MS = (unsigned long)v * 1000UL; changed++; }
  }
  if (doc.containsKey("hold_s")) {
    long v = doc["hold_s"]; if (v >= 10 && v <= 21600) { FORECAST_HOLD_MS = (unsigned long)v * 1000UL; changed++; }
  }
  Serial.printf("⚙️ [CONFIG] Cap nhat %d tham so: rain<%d | wind>%d | lux_night<%.0f | lux_day>=%.0f | delay=%lus | hold=%lus\n",
                changed, RAIN_THRESHOLD, WIND_THRESHOLD, LUX_NIGHT_THRESHOLD, LUX_WEAK_SUNSHINE,
                RAIN_DELAY_MS / 1000, FORECAST_HOLD_MS / 1000);
  beep(2500, 60, 1);
  publishConfigAck(changed > 0, changed > 0 ? "applied" : "no_valid_field");
}

void publishConfigAck(bool ok, const char* msg) {
  StaticJsonDocument<256> doc;
  doc["id"]           = CLIENT_ID;
  doc["key"]          = sessionKey;
  doc["ok"]           = ok;
  doc["msg"]          = msg;
  doc["rain_th"]      = RAIN_THRESHOLD;
  doc["wind_th"]      = WIND_THRESHOLD;
  doc["lux_night"]    = LUX_NIGHT_THRESHOLD;
  doc["lux_day"]      = LUX_WEAK_SUNSHINE;
  doc["rain_delay_s"] = RAIN_DELAY_MS / 1000;
  doc["hold_s"]       = FORECAST_HOLD_MS / 1000;
  char buf[256];
  serializeJson(doc, buf);
  mqtt.publish(TOPIC_CONFIG_ACK, buf);
}

void publishSensors() {
  if (!isAuthenticated) return;

  StaticJsonDocument<384> doc;
  doc["id"]  = CLIENT_ID;
  doc["key"] = sessionKey;

  JsonObject sensors = doc.createNestedObject("sensors");
  sensors["rain"]         = rainVal;
  sensors["ldr"]          = ldrVal;
  sensors["wind"]         = windVal;
  sensors["temp"]         = temp;
  sensors["humidity"]     = hum;
  sensors["drying_index"] = dryingIdx();
  sensors["rack_pct"]     = rackPercent;

  doc["ts"] = millis() / 1000;

  char buf[384];
  serializeJson(doc, buf);
  mqtt.publish(TOPIC_COLLECT, buf);
}

void publishKeepAlive() {
  if (!mqtt.connected()) return;
  StaticJsonDocument<256> doc;
  doc["id"]       = CLIENT_ID;
  doc["uptime_s"] = millis() / 1000;
  doc["state"]    = stateNames[currentState];
  doc["rack_pct"] = rackPercent;
  doc["auto"]     = autoMode;
  doc["hold"]     = holdRetracted;
  doc["ts"]       = millis() / 1000;

  char buf[256];
  serializeJson(doc, buf);
  mqtt.publish(TOPIC_KEEP_ALIVE, buf);
}

void updateOLED() {
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);

  if (!isAuthenticated) {
    oled.println("TRANG THAI: CHO AUTH");
  } else {
    oled.print("TRANG THAI: ");
    oled.println(stateNames[currentState]);
  }

  oled.setCursor(0, 16);
  oled.printf("T:%.1fC | H:%.0f%%\n", temp, hum);

  oled.setCursor(0, 32);
  oled.printf("Mua:%s | Lux:%d\n", raining ? "CO MUA" : "KHO", ldrVal);

  oled.setCursor(0, 48);
  if (!isAuthenticated) {
    oled.println("Mang: DANG KHOA AUTH");
  } else {
    oled.printf("Drying Index: %d/100\n", dryingIdx());
  }
  oled.display();
}
