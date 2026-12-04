const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');

/**
 * Nâng cấp CSDL tạo từ schema cũ (v1.0) lên v1.1 mà không xóa dữ liệu:
 *  - thêm cột fsm_state, rack_pct, uptime_s, auto_mode vào devices
 *  - tạo bảng schedules, device_config và dữ liệu mặc định
 *  - đổi mật khẩu thiết bị mặc định lưu dạng chữ rõ sang SHA-256
 */
const DEVICE_COLUMNS = {
  fsm_state: 'VARCHAR(20) DEFAULT NULL',
  rack_pct: 'INT DEFAULT NULL',
  uptime_s: 'INT DEFAULT NULL',
  auto_mode: 'TINYINT(1) DEFAULT NULL'
};

async function ensureSchema() {
  try {
    const [cols] = await pool.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'devices'`
    );
    const have = new Set(cols.map((c) => c.COLUMN_NAME));
    for (const [name, def] of Object.entries(DEVICE_COLUMNS)) {
      if (!have.has(name)) {
        await pool.query(`ALTER TABLE devices ADD COLUMN ${name} ${def}`);
        console.log(`🛠️  [Migrate] Đã thêm cột devices.${name}`);
      }
    }

    // Chạy lại các khối CREATE TABLE IF NOT EXISTS / INSERT ... ON DUPLICATE trong schema.sql
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const statements = sql
      .split(/;\s*(?:\r?\n|$)/)
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter((s) => /^(CREATE TABLE|INSERT INTO (device_config|schedules))/i.test(s));
    for (const st of statements) await pool.query(st);

    // Mật khẩu thiết bị mặc định còn lưu dạng chữ rõ -> chuyển sang SHA-256
    await pool.query(
      `UPDATE devices SET password_hash = SHA2(password_hash, 256)
        WHERE id = 'SmartDryingRack_N14_ESP32' AND password_hash = 'n14_secure_pass'`
    );
  } catch (err) {
    console.error('❌ [Migrate] Lỗi nâng cấp CSDL:', err.message);
  }
}

module.exports = { ensureSchema };
