const { pool } = require('../config/database');
const { sendTelegramAlert } = require('./telegramService');

// Trạng thái FSM gần nhất của từng thiết bị (để chỉ cảnh báo khi trạng thái THAY ĐỔI)
const lastStates = {};

/**
 * Xử lý bản tin nhịp tim từ ESP32 (Topic: dphoi_n14/keep_alive)
 * Payload nhận: { id, uptime_s, state, rack_pct, auto, hold, ts }
 * ESP32 gửi keep_alive định kỳ 15 s và gửi ngay mỗi lần đổi trạng thái FSM.
 */
async function handleKeepAlive(payload) {
  const { id, uptime_s, state, rack_pct } = payload;
  if (!id) return;

  const autoMode = typeof payload.auto === 'boolean' ? (payload.auto ? 1 : 0) : null;

  try {
    await pool.query(
      `UPDATE devices
         SET last_seen = NOW(), status = 'ONLINE',
             fsm_state = COALESCE(?, fsm_state),
             rack_pct = COALESCE(?, rack_pct),
             uptime_s = COALESCE(?, uptime_s),
             auto_mode = COALESCE(?, auto_mode)
       WHERE id = ?`,
      [state || null, Number.isFinite(rack_pct) ? rack_pct : null,
       Number.isFinite(uptime_s) ? uptime_s : null, autoMode, id]
    );

    // Chỉ cảnh báo khi vừa CHUYỂN vào ERROR / NIGHT_MODE (không lặp lại ở mỗi nhịp tim 15 s)
    const prev = lastStates[id];
    lastStates[id] = state;
    if (!state || state === prev) return;

    if (state === 'ERROR') {
      sendTelegramAlert({
        level: 'DANGER',
        title: 'BÁO ĐỘNG KẸT ĐỘNG CƠ (MOTOR TIMEOUT)',
        message: 'Động cơ hoạt động quá 8 giây mà chưa chạm công tắc hành trình! Hệ thống đã tự động ngắt điện an toàn.',
        fsmState: 'ST_ERROR',
        deviceId: id,
        force: true
      });
    } else if (state === 'NIGHT_MODE') {
      sendTelegramAlert({
        level: 'INFO',
        title: 'KÍCH HOẠT CHẾ ĐỘ BAN ĐÊM',
        message: 'Trời đã tối (Ánh sáng dưới ngưỡng đêm). Giàn phơi tự động thu vào nhà tránh sương đêm.',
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
