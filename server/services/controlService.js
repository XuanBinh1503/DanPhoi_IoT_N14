const { pool } = require('../config/database');
const { publish, TOPIC_CONTROL } = require('../config/mqtt');
const { sendTelegramAlert } = require('./telegramService');

const VALID_ACTIONS = ['extend', 'retract', 'stop', 'auto', 'manual', 'reset'];

/**
 * Phát lệnh điều khiển tới ESP32 (Topic: dphoi_n14/control)
 * và lưu lịch sử vào bảng control_logs
 */
async function sendControlCommand(deviceId, action, source = 'web_dashboard') {
  if (!VALID_ACTIONS.includes(action)) {
    throw new Error(`Hành động '${action}' không hợp lệ. Chỉ chấp nhận: ${VALID_ACTIONS.join(', ')}`);
  }

  // Lấy khóa phiên session_key hiện tại của thiết bị từ MySQL để xác thực 2 chiều
  let activeKey = '';
  try {
    const [devRows] = await pool.query(
      'SELECT session_key FROM devices WHERE id = ? AND is_active = 1',
      [deviceId]
    );
    if (devRows.length > 0 && devRows[0].session_key) {
      activeKey = devRows[0].session_key;
    }
  } catch (err) {
    console.error('⚠️ [Control Service] Không thể truy vấn session_key:', err.message);
  }

  const payload = {
    id: deviceId,
    key: activeKey,
    action: action,
    source: source,
    ts: Math.floor(Date.now() / 1000)
  };

  // 1. Phát qua MQTT xuống ESP32
  const isPublished = publish(TOPIC_CONTROL, payload, 1);

  // 2. Lưu vào CSDL MySQL (Bảng control_logs)
  try {
    const [result] = await pool.query(
      'INSERT INTO control_logs (device_id, action, source, status) VALUES (?, ?, ?, ?)',
      [deviceId, action, source, isPublished ? 'SENT' : 'FAILED']
    );

    console.log(`🎮 [Control Service] Đã phát lệnh '${action}' tới ${deviceId} từ nguồn '${source}'`);

    // Gửi cảnh báo khẩn cấp khi người dùng kích hoạt E-Stop
    if (action === 'stop') {
      sendTelegramAlert({
        level: 'DANGER',
        title: 'KÍCH HOẠT DỪNG KHẨN CẤP (E-STOP)',
        message: `Người dùng đã phát lệnh Dừng Khẩn Cấp từ nguồn '${source}'. Động cơ đã ngắt điện tức thì!`,
        fsmState: 'ST_MANUAL',
        deviceId: deviceId,
        force: true
      });
    }
    return {
      success: true,
      logId: result.insertId,
      command: payload
    };
  } catch (err) {
    console.error('❌ [Control Service] Lỗi ghi CSDL control_logs:', err.message);
    return {
      success: isPublished,
      warning: 'Không thể ghi log CSDL',
      command: payload
    };
  }
}

module.exports = {
  sendControlCommand,
  VALID_ACTIONS
};
