const crypto = require('crypto');
const { pool } = require('../config/database');
const { publish, TOPIC_AUTH_RES } = require('../config/mqtt');

/**
 * Xử lý yêu cầu xác thực từ ESP32 (Topic: dphoi_n14/auth/req)
 * Payload nhận: { id: string, passwd: string, ts: number }
 */
async function handleAuthRequest(payload) {
  const { id, passwd } = payload;
  if (!id || !passwd) {
    console.warn('⚠️ [Auth Service] Thiếu id hoặc passwd trong gói tin xác thực:', payload);
    return;
  }

  try {
    const [rows] = await pool.query(
      'SELECT id, password_hash, is_active FROM devices WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      console.warn(`❌ [Auth Service] Không tìm thấy thiết bị: ${id}`);
      publish(TOPIC_AUTH_RES, {
        id: id,
        result: 'FAIL',
        key: '',
        msg: 'Device ID not found'
      });
      return;
    }

    const device = rows[0];
    if (!device.is_active) {
      console.warn(`❌ [Auth Service] Thiết bị đang bị vô hiệu hóa: ${id}`);
      publish(TOPIC_AUTH_RES, {
        id: id,
        result: 'FAIL',
        key: '',
        msg: 'Device account is locked'
      });
      return;
    }

    // Kiểm tra khớp mật khẩu (hỗ trợ cả chuỗi trực tiếp và SHA-256)
    const passHash = crypto.createHash('sha256').update(passwd).digest('hex');
    const isValid = (passwd === device.password_hash || passHash === device.password_hash);

    if (!isValid) {
      console.warn(`❌ [Auth Service] Sai mật khẩu cho thiết bị: ${id}`);
      publish(TOPIC_AUTH_RES, {
        id: id,
        result: 'FAIL',
        key: '',
        msg: 'Invalid password'
      });
      return;
    }

    // Xác thực thành công -> Cấp khóa phiên KEY ngẫu nhiên
    const sessionKey = crypto.randomBytes(16).toString('hex');
    await pool.query(
      'UPDATE devices SET session_key = ?, status = "ONLINE", last_seen = NOW() WHERE id = ?',
      [sessionKey, id]
    );

    console.log(`🔑 [Auth Service] Xác thực thành công cho ${id}! Đã cấp KEY: ${sessionKey}`);
    publish(TOPIC_AUTH_RES, {
      id: id,
      result: 'PASS',
      key: sessionKey,
      msg: 'Authentication successful'
    });

  } catch (err) {
    console.error('❌ [Auth Service] Lỗi truy vấn CSDL:', err.message);
  }
}

/**
 * Kiểm tra tính hợp lệ của session key gửi kèm telemetry
 */
async function verifySessionKey(deviceId, key) {
  if (!deviceId || !key) return false;
  try {
    const [rows] = await pool.query(
      'SELECT id FROM devices WHERE id = ? AND session_key = ? AND is_active = 1',
      [deviceId, key]
    );
    return rows.length > 0;
  } catch (e) {
    console.error('❌ [Auth Service] Lỗi kiểm tra key:', e.message);
    return false;
  }
}

module.exports = {
  handleAuthRequest,
  verifySessionKey
};
