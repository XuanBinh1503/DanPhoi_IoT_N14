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
unsigned long RAIN_DELAY_MS = 5000;  // Giả lập Wokwi: 5 giây (thực tế 5 phút)
const unsigned long MOTOR_TIMEOUT_MS = 8000; // Timeout bảo vệ động cơ 8s
const unsigned long RACK_SIM_TRAVEL_MS = 5000; // Thời gian nội suy hành trình tay đòn 0-100% (5s)

// 4 Mốc ngưỡng ánh sáng chuẩn (theo Lux)
const float LUX_NIGHT_THRESHOLD  = 50.0;   // Mốc 1: Ban đêm (< 50 lux)
const float LUX_WEAK_SUNSHINE    = 100.0;  // Mốc 2: Nắng nhẹ (100 - 300 lux)
const float LUX_NORMAL_SUNSHINE  = 500.0;  // Mốc 3: Nắng vừa (500 - 700 lux)
const float LUX_BRIGHT_SUNSHINE  = 800.0;  // Mốc 4: Nắng to (> 800 lux)

float currentLux = 500.0; // Biến lưu trữ giá trị Lux hiện tại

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
  if (!mqtt.connected()) {
    connectMQTT();
  }
  mqtt.loop();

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

void beep(int freq, int duration, int times) {
  for (int i = 0; i < times; i++) {
    tone(PIN_BUZZER, freq, duration);
    delay(duration + 50);
  }
  noTone(PIN_BUZZER);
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
        toState(ST_IDLE, "Limit Switch SW2 triggered");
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
      if (autoMode && !isNight && currentLux >= LUX_WEAK_SUNSHINE && !raining && !windy) {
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
void connectWiFi() {
  Serial.print("Dang ket noi WiFi");
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi Connected! IP: " + WiFi.localIP().toString());
}

void connectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("Dang ket noi MQTT Broker...");
    if (mqtt.connect(CLIENT_ID)) {
      Serial.println(" Thanh cong!");
      // 1. Subscribe topic nhận kết quả xác thực từ Server
      mqtt.subscribe(TOPIC_AUTH_RES);
      // 2. Subscribe topic nhận lệnh điều khiển từ Server
      mqtt.subscribe(TOPIC_CONTROL);

      Serial.println("📡 [MQTT] Da subscribe " TOPIC_AUTH_RES " va " TOPIC_CONTROL);
      
      // Bắt đầu quy trình bắt tay xác thực ngay sau khi kết nối
      sendAuthRequest();
    } else {
      Serial.print(" That bai, rc=");
      Serial.print(mqtt.state());
      Serial.println(" Thu lai sau 3s...");
      delay(3000);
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
        Serial.printf("🎉 [AUTH] XAC THUC THANH CONG! KEY = %s\n", sessionKey);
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
  // 2. Xử lý lệnh điều khiển từ Server (Topic: dphoi_n14/control)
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
      toState(ST_IDLE, "Server Reset Command");

    } else if (strcmp(action, "auto") == 0) {
      autoMode = true;
      toState(ST_IDLE, "Chuyen che do AUTO");

    } else if (strcmp(action, "manual") == 0) {
      autoMode = false;
      motorControl(0, 0);
      toState(ST_MANUAL, "Chuyen che do MANUAL");
    }
  }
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
  StaticJsonDocument<200> doc;
  doc["id"]       = CLIENT_ID;
  doc["uptime_s"] = millis() / 1000;
  doc["state"]    = stateNames[currentState];
  doc["rack_pct"] = rackPercent;
  doc["ts"]       = millis() / 1000;

  char buf[200];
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