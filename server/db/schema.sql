-- ====================================================================
-- CƠ SỞ DỮ LIỆU GIÀN PHƠI THÔNG MINH IOT N14
-- Database Schema: danphoi_iot_n14
-- ====================================================================

SET NAMES utf8mb4;   -- Bảo đảm tiếng Việt trong dữ liệu mẫu không bị lỗi mã hóa khi Docker nạp file

CREATE DATABASE IF NOT EXISTS danphoi_iot_n14
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE danphoi_iot_n14;

-- 1. BẢNG QUẢN TRỊ THIẾT BỊ (DEVICES)
CREATE TABLE IF NOT EXISTS devices (
    id VARCHAR(50) PRIMARY KEY,                         -- ID thiết bị (khớp với CLIENT_ID ESP32)
    device_name VARCHAR(100) NOT NULL,                  -- Tên hiển thị thân thiện
    password_hash VARCHAR(255) NOT NULL,                -- Mật khẩu xác thực (hoặc SHA256 hash)
    session_key VARCHAR(64) DEFAULT NULL,               -- Khóa phiên KEY cấp cho ESP32 sau khi PASS
    is_active TINYINT(1) DEFAULT 1,                     -- Trạng thái kích hoạt (1=Active, 0=Locked)
    status ENUM('ONLINE', 'OFFLINE') DEFAULT 'OFFLINE', -- Trạng thái kết nối thời gian thực
    last_seen DATETIME DEFAULT NULL,                    -- Thời điểm nhận keep-alive gần nhất
    fsm_state VARCHAR(20) DEFAULT NULL,                 -- Trạng thái FSM gần nhất (từ keep_alive)
    rack_pct INT DEFAULT NULL,                          -- Độ mở giàn gần nhất (từ keep_alive)
    uptime_s INT DEFAULT NULL,                          -- Thời gian chạy của ESP32 (giây)
    auto_mode TINYINT(1) DEFAULT NULL,                  -- 1 = AUTO, 0 = MANUAL
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. BẢNG NHẬT KÝ CẢM BIẾN (SENSOR_LOGS)
CREATE TABLE IF NOT EXISTS sensor_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    device_id VARCHAR(50) NOT NULL,
    rain INT NOT NULL,                                  -- ADC Mưa (0 - 4095)
    ldr INT NOT NULL,                                   -- ADC Ánh sáng (0 - 4095)
    wind INT NOT NULL,                                  -- ADC Tốc độ gió (0 - 4095)
    temp FLOAT(4,2) NOT NULL,                           -- Nhiệt độ (°C)
    humidity FLOAT(4,2) NOT NULL,                       -- Độ ẩm (%)
    drying_index INT NOT NULL,                          -- Chỉ số phơi đồ (0 - 100)
    rack_pct INT NOT NULL,                              -- Độ mở giàn phơi (0 - 100%)
    recorded_at DATETIME NOT NULL,                      -- Thời điểm ESP32 ghi nhận
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_device_time (device_id, recorded_at),
    CONSTRAINT fk_sensor_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. BẢNG LỊCH SỬ LỆNH ĐIỀU KHIỂN (CONTROL_LOGS)
CREATE TABLE IF NOT EXISTS control_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    device_id VARCHAR(50) NOT NULL,
    action ENUM('extend', 'retract', 'stop', 'auto', 'manual', 'reset') NOT NULL,
    source VARCHAR(50) NOT NULL,                        -- "web_dashboard", "node_red", "rule_engine"
    status ENUM('SENT', 'ACKNOWLEDGED', 'FAILED') DEFAULT 'SENT',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_device_action (device_id, created_at),
    CONSTRAINT fk_control_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. BẢNG CẢNH BÁO HỆ THỐNG (ALERTS)
CREATE TABLE IF NOT EXISTS alerts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    device_id VARCHAR(50) NOT NULL,
    level ENUM('INFO', 'WARNING', 'DANGER') NOT NULL,
    message VARCHAR(255) NOT NULL,
    fsm_state VARCHAR(30) NOT NULL,                     -- Trạng thái FSM khi xảy ra sự cố
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_device_alert (device_id, created_at),
    CONSTRAINT fk_alert_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. BẢNG LỊCH HẸN TỰ ĐỘNG (SCHEDULES) - Server kiểm tra mỗi 30 giây
CREATE TABLE IF NOT EXISTS schedules (
    id INT AUTO_INCREMENT PRIMARY KEY,
    device_id VARCHAR(50) NOT NULL,
    slot TINYINT NOT NULL,                              -- Vị trí slot 0..4 trên Dashboard
    label VARCHAR(50) NOT NULL,
    hour TINYINT NOT NULL,                              -- 0..23
    minute TINYINT NOT NULL,                            -- 0..59
    action ENUM('extend', 'retract') NOT NULL,
    enabled TINYINT(1) DEFAULT 1,
    last_run_date DATE DEFAULT NULL,                    -- Ngày đã chạy gần nhất (chống chạy lặp trong ngày)
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_device_slot (device_id, slot),
    CONSTRAINT fk_schedule_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. BẢNG CẤU HÌNH NGƯỠNG (DEVICE_CONFIG) - gửi xuống ESP32 qua topic dphoi_n14/config
CREATE TABLE IF NOT EXISTS device_config (
    device_id VARCHAR(50) PRIMARY KEY,
    rain_th INT NOT NULL DEFAULT 2000,                  -- ADC < rain_th: có mưa
    wind_th INT NOT NULL DEFAULT 2500,                  -- ADC > wind_th: gió mạnh
    lux_night INT NOT NULL DEFAULT 50,                  -- Lux < lux_night: ban đêm
    lux_day INT NOT NULL DEFAULT 100,                   -- Lux >= lux_day: mở lại sau đêm
    rain_delay_s INT NOT NULL DEFAULT 5,                -- Chờ tạnh (Wokwi 5 s, thực tế 300 s)
    hold_s INT NOT NULL DEFAULT 1800,                   -- Giữ giàn thu khi có dự báo mưa
    status ENUM('PENDING', 'APPLIED', 'REJECTED') DEFAULT 'PENDING',
    applied_at DATETIME DEFAULT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_config_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ====================================================================
-- DỮ LIỆU KHỞI TẠO MẪU (SEED DATA)
-- ====================================================================

-- Thêm thiết bị mặc định ESP32 N14. Mật khẩu "n14_secure_pass" chỉ lưu dạng băm SHA-256
-- (authService băm mật khẩu ESP32 gửi lên rồi so sánh với cột password_hash)
INSERT INTO devices (id, device_name, password_hash, is_active)
VALUES ('SmartDryingRack_N14_ESP32', 'Giàn Phơi N14 ESP32 (Wokwi)',
        '5af556fc0ca8204987dfe80f10c5303005c91ee30774d11e5206f173f5d953c2', 1)
ON DUPLICATE KEY UPDATE device_name=VALUES(device_name), password_hash=VALUES(password_hash);

-- Cấu hình ngưỡng mặc định (trùng giá trị mặc định trong firmware)
INSERT INTO device_config (device_id, status) VALUES ('SmartDryingRack_N14_ESP32', 'APPLIED')
ON DUPLICATE KEY UPDATE device_id=device_id;

-- 5 slot lịch hẹn mặc định (2 slot bật)
INSERT INTO schedules (device_id, slot, label, hour, minute, action, enabled) VALUES
('SmartDryingRack_N14_ESP32', 0, 'Sáng sớm', 6, 0, 'extend', 1),
('SmartDryingRack_N14_ESP32', 1, 'Tối muộn', 21, 0, 'retract', 1),
('SmartDryingRack_N14_ESP32', 2, 'Buổi trưa', 12, 0, 'retract', 0),
('SmartDryingRack_N14_ESP32', 3, 'Chiều mát', 16, 30, 'extend', 0),
('SmartDryingRack_N14_ESP32', 4, 'Lịch dự phòng', 18, 0, 'retract', 0)
ON DUPLICATE KEY UPDATE slot=slot;
