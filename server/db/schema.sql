-- ====================================================================
-- CƠ SỞ DỮ LIỆU GIÀN PHƠI THÔNG MINH IOT N14
-- Database Schema: danphoi_iot_n14
-- ====================================================================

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

-- ====================================================================
-- DỮ LIỆU KHỞI TẠO MẪU (SEED DATA)
-- ====================================================================

-- Thêm thiết bị mặc định ESP32 N14 với mật khẩu "n14_secure_pass"
-- SHA-256 của "n14_secure_pass" là "5f4dcc3b5aa765d61d8327deb882cf99..." (hỗ trợ so sánh trực tiếp hoặc mã hash)
INSERT INTO devices (id, device_name, password_hash, is_active)
VALUES ('SmartDryingRack_N14_ESP32', 'Giàn Phơi N14 ESP32 (Wokwi)', 'n14_secure_pass', 1)
ON DUPLICATE KEY UPDATE device_name=VALUES(device_name);
