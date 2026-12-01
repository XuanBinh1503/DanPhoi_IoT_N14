const { pool } = require('../config/database');
const { sendTelegramAlert } = require('./telegramService');

/**
 * Xử lý bản tin nhịp tim từ ESP32 (Topic: dphoi_n14/keep_alive)
 * Payload nhận: { id: string, uptime_s: number, state: string, rack_pct: number, ts: number }
 */
async function handleKeepAlive(payload) {
  const { id, uptime_s, state, rack_pct } = payload;
  if (!id) return;

  try {
    await pool.query(
      'UPDATE devices SET last_seen = NOW(), status = "ONLINE" WHERE id = ?',
      [id]
    );
    // console.log(`💓 [Keep-Alive] Nhịp tim từ ${id} (Uptime: ${uptime_s}s, State: ${state}, Rack: ${rack_pct}%)`);

    // Kích hoạt cảnh báo Telegram khi phát hiện sự cố khẩn cấp
    if (state === 'ERROR') {
      sendTelegramAlert({
        level: 'DANGER',
        title: 'BÁO ĐỘNG KẸT ĐỘNG CƠ (MOTOR TIMEOUT)',
        message: 'Động cơ hoạt động quá 8 giây mà chưa chạm công tắc hành trình! Hệ thống đã tự động ngắt điện an toàn.',
        fsmState: 'ST_ERROR',
        deviceId: id
      });
    } else if (state === 'NIGHT_MODE') {
      sendTelegramAlert({
        level: 'INFO',
        title: 'KÍCH HOẠT CHẾ ĐỘ BAN ĐÊM',
        message: 'Trời đã tối (Ánh sáng < 50 Lux). Giàn phơi tự động thu vào nhà tránh sương đêm.',
        fsmState: 'ST_NIGHT_MODE',
        deviceId: id
      });
    }
  } catch (err) {
    console.error('❌ [Keep-Alive Service] Lỗi cập nhật last_seen:', err.message);
  }
}

/**
 * Quét định kỳ kiểm tra các thiết bị mất kết nối (> 60s không có nhịp tim)
 */
function startOfflineMonitor(intervalMs = 30000, timeoutSeconds = 60) {
  setInterval(async () => {
    try {
      const [result] = await pool.query(
        `UPDATE devices 
         SET status = 'OFFLINE' 
         WHERE status = 'ONLINE' 
           AND last_seen < (NOW() - INTERVAL ? SECOND)`,
        [timeoutSeconds]
      );
      if (result.changedRows > 0) {
        console.warn(`⚠️ [Keep-Alive Monitor] Đã chuyển ${result.changedRows} thiết bị sang trạng thái OFFLINE do mất tín hiệu.`);
      }
    } catch (err) {
      // Bỏ qua lỗi nếu CSDL chưa kết nối
    }
  }, intervalMs);
}

module.exports = {
  handleKeepAlive,
  startOfflineMonitor
};
