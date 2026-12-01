# TẦNG MÁY CHỦ & DỊCH VỤ MQTT (BACKEND SERVER)
## HỆ THỐNG GIÀN PHƠI THÔNG MINH IOT N14

Backend Server đóng vai trò **Khối 2 (MQTT Services)** và **Khối 3 (Web Server App & MySQL Database)** theo kiến trúc 4 tầng chuẩn hóa.

---

## 1. Cấu Trúc Thư Mục

```text
server/
├── config/
│   ├── database.js          # Kết nối MySQL Connection Pool
│   └── mqtt.js              # Khởi tạo kết nối MQTT Broker & định tuyến
├── db/
│   └── schema.sql           # Script khởi tạo 4 bảng CSDL và seed tài khoản mẫu
├── routes/
│   └── api.js               # REST API endpoints cho Web Dashboard & Data Analysis
├── services/
│   ├── authService.js       # (1) Authentication Service: Đối soát (id, passwd) & cấp KEY 128-bit
│   ├── collectService.js    # (2) Collect Service: Kiểm tra KEY, lưu MySQL & kích hoạt cảnh báo thời tiết
│   ├── controlService.js    # (3) Control Service: Đính kèm sessionKey bảo mật 2 chiều & phát lệnh MQTT
│   ├── keepAliveService.js  # (4) Keep-Alive Service: Quản lý Online/Offline & giám sát lỗi ST_ERROR
│   └── telegramService.js   # (5) Notification Service: Đẩy cảnh báo tức thì qua ntfy.sh (kèm lưu bảng alerts)
├── .env                     # Cấu hình môi trường (DB, Broker, Port)
├── package.json             # Danh sách dependencies (Express, MQTT, MySQL2...)
├── server.js                # Điểm khởi chạy máy chủ chính
└── test_sim.js              # Script giả lập ESP32 để kiểm thử luồng hoạt động
```

---

## 2. Hướng Dẫn Cài Đặt & Chạy Server

### Bước 1: Khởi tạo Cơ sở dữ liệu MySQL
1. Mở công cụ quản trị MySQL (MySQL Workbench, phpMyAdmin trong XAMPP, hoặc terminal `mysql`).
2. Chạy nội dung tệp [`server/db/schema.sql`](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/db/schema.sql) để tạo cơ sở dữ liệu `danphoi_iot_n14` và các bảng:
   ```bash
   mysql -u root -p < server/db/schema.sql
   ```

### Bước 2: Cấu hình thông tin kết nối
Mở tệp [server/.env](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/server/.env) và cập nhật mật khẩu MySQL nếu có:
```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=danphoi_iot_n14
```

### Bước 3: Cài đặt thư viện dependencies
Tại thư mục `server/`, chạy lệnh:
```bash
cd server
npm install
```

### Bước 4: Khởi chạy Server
```bash
npm start
```
Server sẽ tự động:
- Kiểm tra kết nối CSDL MySQL.
- Kết nối tới HiveMQ Broker và subscribe các topic: `dphoi_n14/auth/req`, `dphoi_n14/collect`, `dphoi_n14/keep_alive`.
- Bật bộ giám sát offline tự động (30s quét 1 lần).
- Mở cổng HTTP tại: `http://localhost:3000`.

---

## 3. Kiểm Thử Nhanh Với ESP32 Simulator

Trong khi server đang chạy, mở một terminal khác và chạy script:
```bash
node server/test_sim.js
```
Script sẽ giả lập:
1. Gửi gói tin `{ id, passwd, ts }` lên `dphoi_n14/auth/req`.
2. Nhận kết quả `PASS` kèm khóa `session_key` từ `dphoi_n14/auth/res`.
3. Gửi dữ liệu cảm biến kèm khóa `session_key` lên `dphoi_n14/collect` để server lưu vào MySQL.
4. Gửi heartbeat lên `dphoi_n14/keep_alive` để cập nhật trạng thái `ONLINE`.
