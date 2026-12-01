# TÀI LIỆU KIỂM THỬ HỆ THỐNG (TEST CASES SPECIFICATION)
## DỰ ÁN DÀN PHƠI QUẦN ÁO THÔNG MINH V2.0 - NHÓM 14

Tài liệu này định nghĩa chi tiết danh mục 15 kịch bản kiểm thử (Test Cases) tiêu chuẩn phục vụ nghiệm thu giai đoạn Milestone 1 (M1), bao gồm các tầng Cảm biến, Điều khiển máy trạng thái (FSM), An toàn phần cứng và Giao tiếp kết nối IoT.

---

## BẢNG TỔNG HỢP 15 TEST CASES

| Mã TC | Tên Kịch Bản Kiểm Thử | Nhóm Chức Năng | Mức Độ Ưu Tiên |
| :---: | :--- | :--- | :---: |
| **TC01** | Kiểm tra đọc ADC Cảm biến Mưa | Cảm biến (Sensors) | Cao (P1) |
| **TC02** | Kiểm tra đọc ADC Cảm biến Gió | Cảm biến (Sensors) | Cao (P1) |
| **TC03** | Kiểm tra đọc ADC LDR & Cảm biến DHT22 | Cảm biến (Sensors) | Cao (P1) |
| **TC04** | Kiểm tra thuật toán tính Smart Drying Index (0-100) | Thuật toán (Algorithm) | Cao (P1) |
| **TC05** | Kiểm tra chuyển trạng thái IDLE -> DETECTING khi chớm mưa | Máy trạng thái (FSM) | Nghiêm ngặt (P0) |
| **TC06** | Kiểm tra xác nhận mưa 3 chu kỳ liên tiếp -> RETRACTING | Máy trạng thái (FSM) | Nghiêm ngặt (P0) |
| **TC07** | Kiểm tra dừng động cơ & chuyển RETRACTED khi chạm SW_RET | Động cơ & Hành trình | Nghiêm ngặt (P0) |
| **TC08** | Kiểm tra bộ đếm Rain Delay sau khi tạnh mưa -> EXTENDING | Máy trạng thái (FSM) | Cao (P1) |
| **TC09** | Kiểm tra bảo vệ quá thời gian hành trình (Motor Timeout 8s) | An toàn (Safety) | Nghiêm ngặt (P0) |
| **TC10** | Kiểm tra chức năng dừng khẩn cấp từ Web Dashboard (E-Stop) | An toàn (Safety) | Nghiêm ngặt (P0) |
| **TC11** | Kiểm tra cảnh báo còi Buzzer & nhấp nháy LED trạng thái | Chỉ thị & Âm thanh | Trung bình (P2) |
| **TC12** | Kiểm tra bắt tay xác thực mạng (`auth/req` ➔ `auth/res`) & hiển thị OLED | Xác thực IoT (Auth/I2C) | Nghiêm ngặt (P0) |
| **TC13** | Kiểm tra thu thập Telemetry 7 chỉ số kèm `sessionKey` (`dphoi_n14/collect`) | Truyền thông (MQTT/DB) | Cao (P1) |
| **TC14** | Kiểm tra truy vấn phân tích MySQL 24h, Web Dashboard & biểu đồ Chart.js | Giao diện & CSDL | Cao (P1) |
| **TC15** | Kiểm tra Keep-Alive, lệnh bảo mật 2 chiều & khóa chế độ Manual Lock | Điều khiển & Bảo mật | Cao (P1) |

---

## HƯỚNG DẪN CÀI ĐẶT & KHỞI CHẠY HỆ THỐNG ĐỂ KIỂM THỬ
### (SYSTEM SETUP & EXECUTION GUIDE)

Để có thể tiến hành kiểm thử toàn diện 15 Test Cases, toàn bộ hệ thống gồm 3 thành phần liên kết: **Cơ sở dữ liệu & Backend Server (Node.js/MySQL)**, **Firmware ESP32 (Mô phỏng Wokwi hoặc mạch thật)**, và **Giao diện Web Dashboard (Frontend)** cần được thiết lập và khởi chạy theo các bước dưới đây.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        KIẾN TRÚC VẬN HÀNH & KIỂM THỬ                    │
└────────────────────────────────────────────────────────────────────────┘
 [ESP32 Firmware / Wokwi] ◄──(MQTT TCP :1883)──► [MQTT Broker: HiveMQ]
  - Cảm biến mưa, gió, LDR Lux, DHT22            ▲  - broker.hivemq.com
  - Servo Tay đòn, L298N, 2 Limit Switches       │  - Topic: dphoi_n14/*
  - OLED, 3 Nút tại tủ, 3 LED, Buzzer            │
                                                 ├──► [Node-RED (:1880)]
                                                 │     - Open-Meteo API 15p
                                                 ▼
 [Web Dashboard (HTML/JS)] ◄──(REST API 2s)──► [Backend Server (Node.js)] ◄──► [MySQL DB]
  - Trực quan hóa SVG, gauge, Chart.js          - Auth, Collect, Control       - schema.sql (4 bảng)
  - Bảng điều khiển, Lịch hẹn & E-Stop          - Cổng REST API: 3000          - Cổng: 3306
                                                └──(HTTPS POST)──► [ntfy.sh Điện thoại]
```

---

### Bước 1: Khởi động Cơ sở dữ liệu MySQL & Backend Server

#### 1.1. Khởi tạo Cơ sở dữ liệu MySQL
1. Khởi động dịch vụ MySQL (qua **Docker `danphoi-mysql`**, **XAMPP**, hoặc **MySQL Server** trên máy).
2. Thực thi tệp script [`server/db/schema.sql`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/db/schema.sql) để tạo cơ sở dữ liệu `danphoi_iot_n14` và 4 bảng (`devices`, `sensor_logs`, `control_logs`, `alerts`):
   ```powershell
   # Chạy qua Docker PowerShell:
   Get-Content server\db\schema.sql | docker exec -i danphoi-mysql mysql -u root
   ```
   *(Hoặc mở file `server/db/schema.sql` trong phpMyAdmin / MySQL Workbench và nhấn **Execute**).*

#### 1.2. Cấu hình thông tin môi trường (.env)
Kiểm tra tệp [`server/.env`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/.env), đảm bảo thông tin kết nối trùng khớp với hệ thống:
```env
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=danphoi_iot_n14
MQTT_BROKER_URL=mqtt://broker.hivemq.com:1883
MQTT_CLIENT_ID=danphoi_n14_backend_server
MQTT_TOPIC_PREFIX=dphoi_n14/
NTFY_TOPIC=danphoi_n14
NTFY_ENABLED=true
```

#### 1.3. Cài đặt thư viện & Khởi chạy Backend Server
Mở terminal tại thư mục `server/` và khởi động server:
```powershell
# Di chuyển vào thư mục server
cd d:\DoAn\IoT\DanPhoi_IoT_N14\server

# Cài đặt các thư viện (chỉ cần chạy lần đầu):
npm install

# Khởi chạy máy chủ:
npm start
# Hoặc khởi chạy chế độ theo dõi tự reload khi dev:
npm run dev
```
> Khi màn hình hiển thị:
> ```text
> [SERVER] Backend API running at http://localhost:3000
> [MQTT] Connected to broker.hivemq.com:1883
> [DATABASE] MySQL Pool connected successfully to danphoi_iot_n14
> ```
> Backend Server đã sẵn sàng phục vụ cấp phát Auth Key, tiếp nhận dữ liệu telemetry và ghi nhận log vào MySQL.

---

### Bước 2: Biên dịch & Chạy Mô Phỏng Firmware ESP32 trên Wokwi

Hệ thống hỗ trợ chạy mô phỏng trực tiếp trên máy tính qua extension **Wokwi Simulator** trong VS Code (không cần phần cứng thật):

#### 2.1. Cài đặt Wokwi Simulator trong VS Code (Nếu chưa cài)
1. Mở VS Code -> tab **Extensions** (`Ctrl + Shift + X`).
2. Tìm kiếm **"Wokwi Simulator"** và nhấn **Install**.
3. Kích hoạt license miễn phí của Wokwi theo hướng dẫn trên màn hình.

#### 2.2. Biên dịch Firmware (Khi có chỉnh sửa code)
Dự án đã tích hợp sẵn script tự động biên dịch bằng Arduino CLI. Mở terminal PowerShell tại thư mục gốc dự án:
```powershell
cd d:\DoAn\IoT\DanPhoi_IoT_N14
.\build.ps1
```
Script sẽ tự động biên dịch tệp [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino) và xuất file nhị phân ra `firmware/build/sketch.ino.bin` cùng `sketch.ino.elf`.

#### 2.3. Khởi chạy Mô phỏng Wokwi
1. Trong VS Code, mở tệp [`diagram.json`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/diagram.json) ở thư mục gốc.
2. Nhấn tổ hợp phím `F1` (hoặc `Ctrl + Shift + P`), gõ:
   ```text
   Wokwi: Start Simulation
   ```
   *(Hoặc nhấn vào nút Play màu xanh trên góc trình xem sơ đồ Wokwi).*
3. **Quan sát thiết bị hoạt động trên Wokwi**:
   - **Serial Monitor**: Sẽ in tiến trình kết nối WiFi `Wokwi-GUEST`, kết nối MQTT broker, gửi bản tin `auth/req` và nhận `auth/res`.
   - **Màn hình OLED 0.96"**: Hiển thị trạng thái máy trạng thái `IDLE`, nhiệt độ, độ ẩm và chỉ số phơi đồ `Drying Index`.
   - **3 Đèn LED**: LED Xanh sáng báo hệ thống OK, LED Vàng nhấp nháy khi motor chạy, LED Đỏ sáng khi mưa.

---

### Bước 3: Khởi chạy Giao diện Web Dashboard (Frontend)

1. Mở tệp [`webapp/index.html`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/webapp/index.html) trực tiếp bằng bất kỳ trình duyệt nào (Google Chrome, Microsoft Edge, Firefox):
   ```powershell
   # Mở nhanh qua PowerShell trên Windows:
   Start-Process "d:\DoAn\IoT\DanPhoi_IoT_N14\webapp\index.html"
   ```
   *(Hoặc click chuột phải vào file `webapp/index.html` trong VS Code chọn **"Open with Live Server"**).*
2. **Kiểm tra kết nối trên Web Dashboard**:
   - Biểu tượng trạng thái kết nối MQTT góc trên sẽ chuyển sang **"ĐÃ KẾT NỐI (ONLINE)"** màu xanh lá.
   - Các đồng hồ đo (Gauges) nhiệt độ, độ ẩm, ánh sáng, cảm biến mưa bắt đầu nhảy số đồng bộ thời gian thực với Wokwi.
   - Biểu đồ thời gian thực Chart.js vẽ liên tục các điểm dữ liệu mới mỗi 2 giây.
   - Hình ảnh mô phỏng giàn phơi SVG co giãn linh hoạt theo tỷ lệ phần trăm hành trình.

---

### Bước 4: Trình Tự Thao Tác Kiểm Thử 15 Test Cases Trên Hệ Thống

Sau khi cả 3 khối đã chạy đồng thời, tiến hành thử nghiệm theo thứ tự các kịch bản:

| Bước kiểm thử | Thao tác trên Wokwi / Web / Backend | Quan sát kết quả đối chiếu | Test Case nghiệm thu |
| :---: | :--- | :--- | :---: |
| **Bước 1** | Kéo chiết áp `pot_rain` (GPIO34) từ 4095 xuống < 2000 | Serial in `rainVal`, OLED hiển thị mưa, Web cập nhật gauge mưa | **TC01, TC05** |
| **Bước 2** | Kéo chiết áp `pot_wind` (GPIO33) vượt ngưỡng 2500 | Cờ `windy` = true, WebApp báo gió nguy hiểm | **TC02** |
| **Bước 3** | Kéo thanh trượt nhiệt độ/độ ẩm trên DHT22 & lux trên LDR | Nhiệt độ/độ ẩm cập nhật mượt, tính đúng điểm `Drying Index` | **TC03, TC04** |
| **Bước 4** | Duy trì mưa 1.5 giây (3 chu kỳ xác nhận) | Còi kêu bíp, State chuyển `ST_RETRACTING`, LED Vàng chớp | **TC06, TC11** |
| **Bước 5** | Nhấn nút công tắc hành trình SW1 đỏ (`GPIO18` - Thu hết) | Motor dừng lập tức, State chuyển `ST_RETRACTED`, rack = 0% | **TC07** |
| **Bước 6** | Kéo mưa lên khô (>2000), đợi bộ đếm delay 5 giây | Chuyển `ST_RAIN_DELAY` đếm ngược rồi tự động chuyển `ST_EXTENDING` | **TC08** |
| **Bước 7** | Để motor chạy quá 8 giây mà không nhấn công tắc hành trình | Motor tự ngắt an toàn, State chuyển `ST_ERROR`, còi hú báo động | **TC09** |
| **Bước 8** | Bấm nút **"Dừng khẩn cấp"** (E-Stop) trên Web Dashboard | Motor ngắt PWM về 0 ngay lập tức, chuyển sang `ST_MANUAL` | **TC10** |
| **Bước 9** | Theo dõi chu kỳ gửi Telemetry 2 giây và màn hình OLED | Topic `dphoi_n14/collect` nhận đủ dữ liệu kèm KEY | **TC12, TC13** |
| **Bước 10**| Mở Web Dashboard kiểm tra biểu đồ Chart.js & chuyển chế độ | Đồ thị vẽ mượt 30 điểm; bấm nút đổi chế độ Auto / Manual | **TC14, TC15** |

---

## CHI TIẾT CÁC KỊCH BẢN KIỂM THỬ

### Nhóm 1: Cảm Biến & Thuật Toán (Sensors & Algorithm)

#### TC01: Kiểm tra đọc ADC Cảm biến Mưa
- **Tiền điều kiện**: ESP32 đã cấp nguồn, cảm biến mưa nối chân `GPIO34`.
- **Các bước thực hiện**:
  1. Điều chỉnh chiết áp mô phỏng mưa (`pot_rain`) trên Wokwi từ 4095 xuống dưới 2000.
  2. Quan sát giá trị `rainVal` trên Serial Monitor và màn hình OLED.
- **Kết quả kỳ vọng**: Khi ADC < 2000, biến `raining` chuyển thành `true`. Khi ADC >= 2000, `raining` chuyển thành `false`.
- **Mã nguồn hiện thực**: Hàm `readSensors()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L187).

#### TC02: Kiểm tra đọc ADC Cảm biến Gió
- **Tiền điều kiện**: Chiết áp gió nối chân `GPIO33`.
- **Các bước thực hiện**:
  1. Kéo chiết áp gió (`pot_wind`) vượt qua ngưỡng 2500.
  2. Quan sát trạng thái cờ `windy`.
- **Kết quả kỳ vọng**: Khi ADC > 2500, biến `windy` chuyển sang `true`, hệ thống nhận diện gió nguy hiểm.
- **Mã nguồn hiện thực**: Hàm `readSensors()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L188).

#### TC03: Kiểm tra đọc Lux LDR & Cảm biến DHT22
- **Tiền điều kiện**: LDR nối `GPIO32`, DHT22 nối `GPIO4`.
- **Các bước thực hiện**:
  1. Thay đổi nhiệt độ/độ ẩm trên widget DHT22 và thanh trượt Illumination (Lux) trên LDR.
  2. Kiểm tra biến `temp`, `hum`, `currentLux` (`ldrVal`).
- **Kết quả kỳ vọng**: Giá trị nhiệt độ, độ ẩm được cập nhật chính xác (bỏ qua nếu `isnan()`), hàm `readLux()` quy đổi chuẩn thang đo `0.1 – 1000 Lux`, nhận diện trời tối khi `currentLux < 50 Lux` (`isNight = true`).
- **Mã nguồn hiện thực**: Hàm `readLux()` và `readSensors()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L221-L248).

#### TC04: Kiểm tra thuật toán tính Smart Drying Index (0-100)
- **Tiền điều kiện**: Cảm biến đã có dữ liệu đo hợp lệ.
- **Các bước thực hiện**:
  1. Thử nghiệm điều kiện lý tưởng (Nhiệt độ 32.5°C, độ ẩm 50%, LDR > 800 Lux, gió 1000): Điểm đạt >= 85.
  2. Kéo mưa xuống thấp (< 2000 ADC): Điểm bị trừ phạt nặng 50 điểm.
- **Kết quả kỳ vọng**: Giá trị trả về luôn nằm trong khoảng `[0, 100]` nhờ hàm `constrain()`.
- **Mã nguồn hiện thực**: Hàm `dryingIdx()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L251-L280).

---

### Nhóm 2: Điều Khiển Động Cơ & State Machine (Motor & FSM)

#### TC05: Chuyển IDLE -> DETECTING khi chớm mưa
- **Tiền điều kiện**: Hệ thống đang ở `ST_IDLE`, dàn phơi đang mở (`rackPercent = 100`), `autoMode = true`.
- **Các bước thực hiện**: Kéo chiết áp mưa xuống dưới 2000.
- **Kết quả kỳ vọng**: Chuyển ngay sang `ST_DETECTING`, bộ đếm thời gian `rainDetectTimer` và đếm lần xác nhận `rainConfirmCounter` được kích hoạt.
- **Mã nguồn hiện thực**: Hàm `runStateMachine()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L335).

#### TC06: DETECTING -> RETRACTING sau 3 lần xác nhận
- **Tiền điều kiện**: Đang ở trạng thái `ST_DETECTING`.
- **Các bước thực hiện**: Duy trì mưa liên tục trong 1.5 giây (3 chu kỳ 500ms).
- **Kết quả kỳ vọng**: Khi `rainConfirmCounter >= 3`, phát còi bip, gửi cảnh báo `DANGER` lên MQTT và chuyển máy trạng thái sang `ST_RETRACTING`. Động cơ bắt đầu quay thu giàn (`motorControl(1, 255)`).
- **Mã nguồn hiện thực**: Hàm `runStateMachine()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L344-L353).

#### TC07: Dừng motor & chuyển RETRACTED khi chạm SW_RET
- **Tiền điều kiện**: Động cơ đang thu giàn (`ST_RETRACTING`).
- **Các bước thực hiện**: Nhấn nút công tắc hành trình SW1 đỏ (`GPIO18` nối xuống GND).
- **Kết quả kỳ vọng**: Chuyển ngay sang `ST_RETRACTED`, gọi `motorControl(0, 0)` ngắt xung PWM về 0, đặt `rackPercent = 0%`.
- **Mã nguồn hiện thực**: Hàm `runStateMachine()` và `toState()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L294,L360).

#### TC08: Đếm Rain Delay sau tạnh mưa trước khi EXTENDING
- **Tiền điều kiện**: Dàn phơi đã thu gọn (`ST_RETRACTED`), trời tạnh mưa (`raining == false`), trời sáng (`isNight == false`).
- **Các bước thực hiện**: Quan sát quá trình chuyển sang `ST_RAIN_DELAY`. Đợi hết bộ đếm 5.000ms.
- **Kết quả kỳ vọng**: Khi hết thời gian delay, tự động chuyển sang `ST_EXTENDING` để đẩy giàn phơi ra ngoài trời phơi đồ tiếp tục.
- **Mã nguồn hiện thực**: Hàm `runStateMachine()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L375-L384).

---

### Nhóm 3: An Toàn & Xử Lý Sự Cố (Safety & Error Handling)

#### TC09: Bảo vệ kẹt motor quá thời gian (Motor Timeout 8s)
- **Tiền điều kiện**: Động cơ đang chạy ở `ST_RETRACTING` hoặc `ST_EXTENDING`.
- **Các bước thực hiện**: Không nhấn công tắc hành trình trong suốt 8 giây.
- **Kết quả kỳ vọng**: Khi `millis() - motorStartTime > 8000ms`, hệ thống lập tức ngắt động cơ về 0, chuyển sang `ST_ERROR`, hú còi báo động và bắn cảnh báo `DANGER` lên MQTT.
- **Mã nguồn hiện thực**: [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L362-L364,L391-L393).

#### TC10: Dừng khẩn cấp từ Web Dashboard (E-Stop)
- **Tiền điều kiện**: Động cơ đang chuyển động.
- **Các bước thực hiện**: Nhấn nút "Dừng khẩn" (Stop) trên Web Dashboard.
- **Kết quả kỳ vọng**: WebApp gửi payload `{"action": "stop"}`. ESP32 nhận lệnh lập tức ngắt PWM động cơ, chuyển sang chế độ thủ công `ST_MANUAL`.
- **Mã nguồn hiện thực**: Hàm `sendCommand("stop")` trong [`webapp/app.js`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/webapp/app.js#L241) và callback trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L455).

#### TC11: Báo động Buzzer & nhấp nháy LED trạng thái
- **Tiền điều kiện**: Hệ thống hoạt động bình thường hoặc chuyển sang lỗi.
- **Các bước thực hiện**: Quan sát LED vàng khi motor chạy và âm thanh còi khi vào `ST_ERROR`.
- **Kết quả kỳ vọng**: LED vàng nhấp nháy chu kỳ 250ms không chặn luồng; còi kêu tần số 1000Hz khi gặp lỗi.
- **Mã nguồn hiện thực**: Hàm `updateLEDs()` và `beep()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino#L246,L254).

---

### Nhóm 4: Kiến Trúc IoT 4 Khối, CSDL MySQL & Điều Khiển Bảo Mật

#### TC12: Bắt tay xác thực thiết bị (Authentication Handshake) & Hiển thị OLED
- **Tiền điều kiện**: ESP32 kết nối WiFi & Broker HiveMQ, Backend Server và MySQL đang chạy.
- **Các bước thực hiện**: Khởi động ESP32, quan sát quá trình gửi `{id, passwd, ts}` lên `dphoi_n14/auth/req`.
- **Kết quả kỳ vọng**: Backend (`authService.js`) đối chiếu bảng `devices`, cấp `sessionKey` ngẫu nhiên 128-bit trả về `dphoi_n14/auth/res` (`result: "PASS"`). ESP32 lưu `sessionKey`, mở khóa `isAuthenticated = true` và cập nhật màn hình OLED SSD1306.
- **Mã nguồn hiện thực**: `sendAuthRequest()`, `mqttCallback()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino) và [`server/services/authService.js`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/services/authService.js).

#### TC13: Thu thập Telemetry 7 chỉ số kèm Session Key (`dphoi_n14/collect`)
- **Tiền điều kiện**: Thiết bị đã xác thực thành công (`isAuthenticated == true`).
- **Các bước thực hiện**: Theo dõi chu kỳ gửi dữ liệu cảm biến mỗi 2 giây.
- **Kết quả kỳ vọng**: Gói tin trên `dphoi_n14/collect` chứa `id`, `key` và object `sensors` đủ 7 trường (`rain`, `ldr`, `wind`, `temp`, `humidity`, `drying_index`, `rack_pct`). Backend (`collectService.js`) kiểm tra khớp `sessionKey`, ghi thời gian thực vào bảng `sensor_logs` và bắn cảnh báo `ntfy.sh` khi có mưa/gió lớn.
- **Mã nguồn hiện thực**: `publishSensors()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino) và [`server/services/collectService.js`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/services/collectService.js).

#### TC14: Truy vấn Phân tích MySQL 24h, Đồng bộ Web Dashboard & Biểu đồ Chart.js
- **Tiền điều kiện**: Web Dashboard mở tại `http://localhost:3000` (hoặc `webapp/index.html`).
- **Các bước thực hiện**: Quan sát chu kỳ đồng bộ REST API mỗi 2 giây và chuyển đổi các mốc lọc biểu đồ (30 mẫu, 100 mẫu, 24h).
- **Kết quả kỳ vọng**: Thanh Gauge (Mưa 0–100%, LDR Lux, Gió, Nhiệt/Ẩm), vòng tròn Smart Drying Index, mô hình hoạt họa SVG tay đòn (0–100%), thống kê KPI 24h và biểu đồ lịch sử Chart.js cập nhật chính xác từ CSDL MySQL.
- **Mã nguồn hiện thực**: [`server/routes/api.js`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/routes/api.js) và [`webapp/app.js`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/webapp/app.js).

#### TC15: Nhịp tim Keep-Alive, Điều khiển Bảo mật 2 chiều & Khóa Manual Lock
- **Tiền điều kiện**: Hệ thống đang ở chế độ `AUTO`.
- **Các bước thực hiện**:
  1. Kiểm tra gói `dphoi_n14/keep_alive` định kỳ 15s cập nhật trạng thái `ONLINE/OFFLINE`.
  2. Bấm nút điều khiển (`Mở ra`, `Thu vào`, `Dừng`) từ Web Dashboard hoặc bấm trực tiếp 3 nút cơ học tại tủ Wokwi (`GPIO 23, 17, 5`).
- **Kết quả kỳ vọng**: Lệnh từ Server qua `dphoi_n14/control` bắt buộc khớp `sessionKey` mới được ESP32 thực thi; biến `autoMode` tự động khóa về `false` (giữ nguyên vị trí người dùng chọn, chỉ ưu tiên thu khẩn cấp khi mưa/gió bão) cho đến khi bật lại `auto`.
- **Mã nguồn hiện thực**: `handleLocalButtons()`, `mqttCallback()` trong [`firmware/sketch/sketch.ino`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/firmware/sketch/sketch.ino) và [`server/services/controlService.js`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/services/controlService.js).
