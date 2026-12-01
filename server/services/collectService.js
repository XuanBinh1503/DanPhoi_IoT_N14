const { pool } = require('../config/database');
const { verifySessionKey } = require('./authService');
const { sendTelegramAlert } = require('./telegramService');

/**
 * Xử lý dữ liệu cảm biến gửi từ ESP32 (Topic: dphoi_n14/collect)
 * Payload nhận: { id: string, key: string, sensors: { rain, ldr, wind, temp, humidity, drying_index, rack_pct }, ts: number }
 */
async function handleCollectData(payload) {
  const { id, key, sensors, ts } = payload;

  if (!id || !key || !sensors) {
    console.warn('⚠️ [Collect Service] Gói tin collect không đúng định dạng:', payload);
    return;
  }

  // 1. Xác thực tính hợp lệ của khóa phiên KEY
  const isKeyValid = await verifySessionKey(id, key);
  if (!isKeyValid) {
    console.warn(`🔒 [Collect Service] Khóa KEY không hợp lệ hoặc thiết bị chưa xác thực: ${id}`);
    return;
  }

  // 2. Trích xuất 7 trường số liệu cảm biến chuẩn
  const {
    rain = 4095,
    ldr = 0,
    wind = 0,
    temp = 0.0,
    humidity = 0.0,
    drying_index = 0,
    rack_pct = 100
  } = sensors;

  const MIN_VALID_EPOCH_SEC = 1577836800; // 2020-01-01T00:00:00Z
  const recordedAt = (typeof ts === 'number' && ts >= MIN_VALID_EPOCH_SEC)
    ? new Date(ts * 1000)
    : new Date();

  // 3. Ghi vào CSDL MySQL (Bảng sensor_logs)
  try {
    await pool.query(
      `INSERT INTO sensor_logs 
        (device_id, rain, ldr, wind, temp, humidity, drying_index, rack_pct, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, rain, ldr, wind, temp, humidity, drying_index, rack_pct, recordedAt]
    );

    // Cập nhật last_seen cho thiết bị
    await pool.query(
      'UPDATE devices SET last_seen = NOW(), status = "ONLINE" WHERE id = ?',
      [id]
    );

    console.log(`📊 [Collect Service] Đã lưu log sensor cho ${id}: T=${temp}°C, H=${humidity}%, DI=${drying_index}, Rack=${rack_pct}%`);

    // 4. Kích hoạt cảnh báo Telegram tự động khi thời tiết xấu
    if (rain < 2000) {
      sendTelegramAlert({
        level: 'WARNING',
        title: 'CẢNH BÁO MƯA',
        message: `Cảm biến phát hiện trời mưa (ADC: ${rain}). Hệ thống đang tự động thu giàn phơi vào nhà!`,
        fsmState: 'DETECTING',
        deviceId: id
      });
    }

    if (wind > 2500) {
      sendTelegramAlert({
        level: 'WARNING',
        title: 'CẢNH BÁO GIÓ LỚN',
        message: `Gió tầng cao vượt ngưỡng an toàn (ADC: ${wind}). Giàn phơi tự động thu gọn tránh bay đồ.`,
        fsmState: 'RETRACTING',
        deviceId: id
      });
    }
  } catch (err) {
    console.error('❌ [Collect Service] Lỗi ghi CSDL sensor_logs:', err.message);
  }
}

module.exports = {
  handleCollectData
};
