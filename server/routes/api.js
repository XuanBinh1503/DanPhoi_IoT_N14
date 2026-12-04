const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { sendControlCommand, VALID_ACTIONS } = require('../services/controlService');
const { sendTelegramAlert, isTelegramConfigured } = require('../services/telegramService');
const { listSchedules, saveSchedule } = require('../services/scheduleService');
const { getConfig, updateConfig } = require('../services/configService');

// 1. Lấy danh sách thiết bị
router.get('/devices', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, device_name, is_active, status, last_seen, created_at FROM devices'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Lấy trạng thái hiện tại của một thiết bị
router.get('/device/:id/status', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      `SELECT id, device_name, is_active, status, last_seen,
              fsm_state, rack_pct, uptime_s, auto_mode
         FROM devices WHERE id = ?`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy thiết bị' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Lấy dữ liệu cảm biến mới nhất
router.get('/sensors/latest', async (req, res) => {
  const deviceId = req.query.deviceId || 'SmartDryingRack_N14_ESP32';
  try {
    const [rows] = await pool.query(
      'SELECT * FROM sensor_logs WHERE device_id = ? ORDER BY id DESC LIMIT 1',
      [deviceId]
    );
    res.json({ success: true, data: rows[0] || null });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Lấy lịch sử cảm biến vẽ biểu đồ Chart.js
router.get('/sensors/history', async (req, res) => {
  const deviceId = req.query.deviceId || 'SmartDryingRack_N14_ESP32';
  const limit = parseInt(req.query.limit, 10) || 30;

  try {
    const [rows] = await pool.query(
      `SELECT id, device_id, rain, ldr, wind, temp, humidity, drying_index, rack_pct, recorded_at 
       FROM sensor_logs 
       WHERE device_id = ? 
       ORDER BY id DESC 
       LIMIT ?`,
      [deviceId, limit]
    );
    // Đảo ngược mảng để theo thứ tự thời gian tăng dần cho biểu đồ
    res.json({ success: true, data: rows.reverse() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Thống kê & Phân tích dữ liệu phơi đồ (Data Analysis)
router.get('/analysis/drying-summary', async (req, res) => {
  const deviceId = req.query.deviceId || 'SmartDryingRack_N14_ESP32';
  try {
    const [rows] = await pool.query(
      `SELECT 
         COUNT(*) as total_records,
         AVG(temp) as avg_temp,
         AVG(humidity) as avg_hum,
         AVG(drying_index) as avg_drying_index,
         MAX(drying_index) as max_drying_index,
         MIN(humidity) as min_hum
       FROM sensor_logs 
       WHERE device_id = ? AND recorded_at >= (NOW() - INTERVAL 24 HOUR)`,
      [deviceId]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Gửi lệnh điều khiển (Control GUI Endpoint)
router.post('/control/command', async (req, res) => {
  const { deviceId = 'SmartDryingRack_N14_ESP32', action, source = 'web_dashboard' } = req.body;

  if (!action || !VALID_ACTIONS.includes(action)) {
    return res.status(400).json({
      success: false,
      error: `Hành động không hợp lệ. Danh sách hỗ trợ: ${VALID_ACTIONS.join(', ')}`
    });
  }

  try {
    const result = await sendControlCommand(deviceId, action, source);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Lấy danh sách cảnh báo hệ thống
router.get('/alerts', async (req, res) => {
  const deviceId = req.query.deviceId || 'SmartDryingRack_N14_ESP32';
  const limit = parseInt(req.query.limit, 10) || 20;

  try {
    const [rows] = await pool.query(
      'SELECT * FROM alerts WHERE device_id = ? ORDER BY id DESC LIMIT ?',
      [deviceId, limit]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Bắn tin nhắn thử nghiệm Telegram
router.post('/test/telegram', async (req, res) => {
  try {
    const result = await sendTelegramAlert({
      level: 'INFO',
      title: 'KIỂM TRA KẾT NỐI BOT TELEGRAM',
      message: 'Chúc mừng bạn! Kết nối giữa Backend Giàn Phơi N14 và Telegram Bot đã sẵn sàng 100%.',
      fsmState: 'ST_IDLE',
      force: true
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Kiểm tra trạng thái cấu hình Telegram
router.get('/telegram/status', (req, res) => {
  res.json({ configured: isTelegramConfigured() });
});

// 10. Lịch hẹn tự động: đọc 5 slot
router.get('/schedules', async (req, res) => {
  const deviceId = req.query.deviceId || 'SmartDryingRack_N14_ESP32';
  try {
    res.json({ success: true, data: await listSchedules(deviceId) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 11. Lịch hẹn tự động: lưu 1 slot { slot, label, hour, minute, action, enabled }
router.post('/schedules', async (req, res) => {
  const deviceId = req.body.deviceId || 'SmartDryingRack_N14_ESP32';
  try {
    res.json({ success: true, data: await saveSchedule(deviceId, req.body) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

// 12. Cấu hình ngưỡng: đọc cấu hình hiện tại và trạng thái áp dụng
router.get('/config', async (req, res) => {
  const deviceId = req.query.deviceId || 'SmartDryingRack_N14_ESP32';
  try {
    res.json({ success: true, data: await getConfig(deviceId) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 13. Cấu hình ngưỡng: lưu và gửi xuống ESP32 qua MQTT (topic dphoi_n14/config)
router.post('/config', async (req, res) => {
  const deviceId = req.body.deviceId || 'SmartDryingRack_N14_ESP32';
  try {
    const result = await updateConfig(deviceId, req.body);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

module.exports = router;
