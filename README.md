# HỆ THỐNG GIÀN PHƠI QUẦN ÁO THÔNG MINH IOT (4-TIER ARCHITECTURE)

**Đồ Án Cuối Kỳ Môn Học Internet Vạn Vật (IoT) — Nhóm 14**  
**Trường Đại Học Công Thương TP. Hồ Chí Minh (HUIT)**  
**Sinh viên thực hiện:** Nguyễn Xuân Bình | Nguyễn Trần Anh Thư

---

## 1. Tổng Quan Đề Tài

Hệ thống **Giàn Phơi Quần Áo Thông Minh IoT V2.0** tự động hóa hoàn toàn việc phơi và thu quần áo tại ban công căn hộ chung cư / nhà phố dựa trên điều kiện vi khí hậu thời gian thực, kết hợp bảo vệ cơ khí đa lớp, giám sát lịch sử CSDL MySQL và cảnh báo đẩy tức thì qua điện thoại.

### Các tính năng kỹ thuật nổi bật:
- **Máy trạng thái hữu hạn (FSM 9 trạng thái):** Lọc nhiễu mưa 3 chu kỳ liên tiếp (`1.5s`), đếm trễ sau mưa (`Rain Delay 5s`), tự thu giàn ban đêm (`< 50 Lux`) và tự thu khi gió giật tầng cao (`ADC > 2500`).
- **Bảo vệ an toàn động cơ kép:** Ngắt điện tức thì qua 2 công tắc hành trình (`SW1/SW2`), tự ngắt chống cháy quá thời gian hành trình (`Motor Timeout 8s` ➔ `ST_ERROR`) và dừng khẩn cấp `E-Stop` từ cả Web lẫn nút cơ học tại tủ.
- **Thuật toán `Smart Drying Index` (0–100 điểm):** Đánh giá tổng hợp 4 yếu tố (Nhiệt độ, Độ ẩm, Cường độ nắng Lux, Tốc độ gió & Phạt mưa).
- **Bảo mật xác thực 2 chiều (`Session Key` 128-bit):** Bắt tay cấp khóa phiên ngẫu nhiên trước khi thu thập Telemetry (`collect`) và kiểm tra khóa phiên trên mọi lệnh điều khiển (`control`).
- **Tự động hóa & Cảnh báo tức thì (`ntfy.sh` + Node-RED):** Đẩy thông báo khẩn cấp về điện thoại không cần đăng ký tài khoản và quét dự báo mưa TP.HCM mỗi 15 phút qua API `Open-Meteo`.

---

## 2. Kiến Trúc Kết Nối 4 Tầng

```text
 [ESP32 Firmware / Wokwi] ◄──(MQTT TCP :1883)──► [MQTT Broker: HiveMQ]
  - 4 Cảm biến (Mưa, Gió, LDR Lux, DHT22)        ▲  - broker.hivemq.com
  - Servo Tay đòn, Cầu H L298N, 2 Limit SW       │  - Topic: dphoi_n14/*
  - OLED I2C, 3 Nút tủ điện, 3 LED, Buzzer       │
                                                 ├──► [Node-RED (:1880)]
                                                 │     - Open-Meteo API (15p/lần)
                                                 ▼     - Phân tích nồm ẩm nâng cao
 [Web Dashboard (HTML/JS)] ◄──(REST API 2s)──► [Backend Server (Node.js)] ◄──► [MySQL 8.4 (:3306)]
  - Mô phỏng SVG (0-100%), Gauge, Chart.js      - Auth, Collect, Control       - 4 bảng chuẩn InnoDB
  - Điều khiển 2 chiều, Lịch hẹn & E-Stop       - Keep-Alive & Alert Service
                                                └──(HTTPS POST)──► [ntfy.sh Điện thoại]
```

---

## 3. Cấu Trúc Thư Mục Dự Án

```text
DanPhoi_IoT_N14/
├── firmware/                  # Tầng 1: Mã nguồn nhúng ESP32 & Mô phỏng phần cứng Wokwi
│   ├── sketch/sketch.ino      # Firmware FSM 9 trạng thái, đọc Lux/ADC, điều khiển Servo & MQTT
│   ├── diagram.json           # Sơ đồ mạch Wokwi 18 linh kiện & 43 dây nối chuẩn
│   ├── build/                 # File nhị phân đã biên dịch (sketch.ino.bin / .elf)
│   └── lib/                   # Bộ thư viện Arduino đóng gói sẵn offline
├── server/                    # Tầng 2 & 3: Backend Node.js Express + MQTT Services + MySQL
│   ├── config/                # Cấu hình MySQL Connection Pool & MQTT Client
│   ├── db/schema.sql          # Lược đồ 4 bảng (devices, sensor_logs, control_logs, alerts)
│   ├── routes/api.js          # REST API phục vụ Web Dashboard & Thống kê 24h
│   ├── services/              # 5 dịch vụ (auth, collect, control, keepAlive, telegram/ntfy)
│   └── server.js              # Điểm khởi chạy máy chủ (Cổng 3000)
├── middleware/                # Luồng tự động hóa Node-RED (flows.json)
├── webapp/                    # Tầng 4: Giao diện Web Dashboard (index.html, style.css, app.js)
├── docs/                      # Hồ sơ bản vẽ kỹ thuật, 15 Test Cases & Slide báo cáo cuối kỳ
├── docker-compose.yml         # Khởi tạo nhanh CSDL MySQL 8.4 tự động nạp schema.sql
└── build.ps1                  # Script biên dịch nhanh Firmware ESP32 bằng Arduino CLI
```

---

## 4. Bảng Đấu Nối Phần Cứng ESP32 (18 Linh Kiện)

| Nhóm | Thiết bị ngoại vi | Chân ESP32 | Nhãn Wokwi | Chức năng |
| :--- | :--- | :---: | :---: | :--- |
| **Cảm biến** | Cảm biến Mưa (`pot_rain`) | `GPIO 34` | `esp:D34` | Đọc Analog ADC1 (`< 2000`: Có mưa) |
| **Cảm biến** | Cảm biến Gió (`pot_wind`) | `GPIO 33` | `esp:D33` | Đọc Analog ADC1 (`> 2500`: Gió bão) |
| **Cảm biến** | Quang trở Ánh sáng (`ldr`) | `GPIO 32` | `esp:D32` | Quy đổi `0.1–1000 Lux` (`< 50 lx`: Đêm) |
| **Cảm biến** | Nhiệt độ & Độ ẩm (`dht`) | `GPIO 4` | `esp:D4` | Giao tiếp Digital 1-Wire (`DHT22`) |
| **Chấp hành** | Cầu H L298N (`IN1 / IN2 / ENA`) | `GPIO 25, 26, 27` | `D25, D26` | Điều khiển chiều Thu vào / Mở ra & PWM |
| **Chấp hành** | Servo Tay đòn (`servo_rack`) | `GPIO 16` | `esp:RX2` | Mô phỏng cơ khí `0°` (0%) ↔ `180°` (100%) |
| **Hành trình** | Công tắc `SW1` (Thu) / `SW2` (Mở) | `GPIO 18, 19` | `D18, D19` | Ngắt motor tức thì tại điểm cuối (`PULLUP`) |
| **Tủ tại chỗ** | 3 Nút `Mở tay / Thu tay / E-Stop` | `GPIO 23, 17, 5` | `D23, TX2, D5` | Điều khiển cơ học trực tiếp tại tủ IP65 |
| **Hiển thị** | Màn hình OLED 0.96" (`0x3C`) | `GPIO 21, 22` | `D21, D22` | Chuẩn giao tiếp `I2C (SDA, SCL)` |
| **Cảnh báo** | 3 Đèn LED (`Mưa, Motor, OK`) & Còi | `GPIO 12, 13, 14, 15`| `D12..D15` | Báo hiệu trạng thái trực quan & âm thanh |

---

## 5. Hướng Dẫn Khởi Chạy Nhanh Toàn Hệ Thống (4 Bước)

### Bước 1: Khởi chạy Cơ sở dữ liệu MySQL (Docker)
```powershell
docker compose up -d
```
*(Hoặc nạp thủ công file `server/db/schema.sql` vào MySQL Server ở cổng `3306`).*

### Bước 2: Khởi động Backend Server (Cổng `3000`)
```powershell
cd server
Copy-Item .env.example .env   # (Chỉ cần chạy lần đầu nếu chưa có .env)
npm install
npm start
```

### Bước 3: Mở Giao diện Web Dashboard & Kênh Thông Báo Điện Thoại
- **Web Dashboard:** Truy cập trực tiếp tại **`http://localhost:3000`** *(hoặc mở `webapp/index.html`)*.
- **Nhận cảnh báo trên điện thoại:** Mở trình duyệt điện thoại vào **`https://ntfy.sh/danphoi_n14`** và nhấn **Subscribe**.
- **Node-RED *(Tùy chọn)*:** Chạy `node-red --userDir .\middleware` và mở `http://localhost:1880`.

### Bước 4: Chạy Mô phỏng Phần cứng ESP32 Wokwi
- **Trên Wokwi Web:** Truy cập [wokwi.com](https://wokwi.com/projects/new/esp32), nạp nội dung `firmware/sketch/sketch.ino`, `firmware/diagram.json`, `firmware/libraries.txt` và nhấn **Play**.
- **Trên VS Code Wokwi Extension:** Chạy `.\build.ps1` ở thư mục gốc rồi mở `firmware/diagram.json` nhấn **Start Simulation**.

---

## 6. Tài Liệu Chi Tiết Đính Kèm
- 📐 **Hồ sơ thiết kế cơ điện & lắp đặt ban công:** [docs/SoDo.md](docs/SoDo.md) & [docs/reports/CacSoDo.docx](docs/reports/CacSoDo.docx)
- 🧪 **Đặc tả & hướng dẫn nghiệm thu 15 Test Cases:** [docs/test_cases.md](docs/test_cases.md)
- 📊 **Slide thuyết trình báo cáo cuối kỳ:** [docs/reports/BaoCaoDoAn_N14_GianPhoiThongMinh_v2.pptx](docs/reports/BaoCaoDoAn_N14_GianPhoiThongMinh_v2.pptx)
