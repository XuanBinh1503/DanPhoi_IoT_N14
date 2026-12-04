const { pool } = require('../config/database');

// Cấu hình ntfy.sh (Mặc định - Không cần tài khoản hay token)
const NTFY_TOPIC = process.env.NTFY_TOPIC || 'danphoi_n14';
const NTFY_ENABLED = process.env.NTFY_ENABLED !== 'false';

// Cấu hình Telegram (Tùy chọn)
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
const TELEGRAM_ENABLED = process.env.TELEGRAM_ENABLED === 'true';

// Quản lý chống spam tin nhắn (Debounce / Rate-limiting)
const lastAlertTimestamps = {};
const MIN_ALERT_INTERVAL_MS = 60000; // Mỗi loại sự cố chỉ gửi tối đa 1 lần / 60 giây

/**
 * Gửi thông báo đẩy tới ntfy.sh (Điện thoại) và Telegram
 * @param {Object} options
 * @param {string} options.level - 'INFO' | 'WARNING' | 'DANGER'
 * @param {string} options.title - Tiêu đề thông báo
 * @param {string} options.message - Nội dung chi tiết
 * @param {string} options.fsmState - Trạng thái FSM ('DETECTING', 'ST_ERROR', ...)
 * @param {string} [options.deviceId] - ID thiết bị
 * @param {boolean} [options.force] - Bỏ qua rate-limiting
 */
async function sendTelegramAlert({ level = 'INFO', title, message, fsmState = 'UNKNOWN', deviceId = 'SmartDryingRack_N14_ESP32', force = false }) {
  const now = Date.now();
  const alertKey = `${level}_${fsmState}`;

  // 1. Chống spam thông báo lặp liên tục
  if (!force && lastAlertTimestamps[alertKey] && (now - lastAlertTimestamps[alertKey] < MIN_ALERT_INTERVAL_MS)) {
    return { success: false, reason: 'rate_limited' };
  }
  lastAlertTimestamps[alertKey] = now;

  // 2. Lưu vào CSDL MySQL (Bảng alerts)
  try {
    await pool.query(
      'INSERT INTO alerts (device_id, level, message, fsm_state) VALUES (?, ?, ?, ?)',
      [deviceId, level, `${title}: ${message}`, fsmState]
    );
  } catch (err) {
    console.error('❌ [Alert Service] Lỗi ghi CSDL bảng alerts:', err.message);
  }

  const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fullBody = `${message}\n• Thời gian: ${timeStr}\n• Trạng thái FSM: ${fsmState}\n• Thiết bị: ${deviceId}`;

  let ntfySuccess = false;

  // 3. GỬI QUA NTFY.SH (ĐIỆN THOẠI KHÔNG CẦN TÀI KHOẢN)
  if (NTFY_ENABLED && NTFY_TOPIC) {
    try {
      // Mức ưu tiên ntfy: 3 = default, 4 = high, 5 = urgent
      let priority = 3;
      let tags = ['information_source'];

      if (level === 'WARNING') {
        priority = 4;
        tags = ['warning', 'cloud_with_rain'];
      } else if (level === 'DANGER') {
        priority = 5;
        tags = ['rotating_light', 'fire'];
      }

      if (fsmState.includes('NIGHT')) tags = ['crescent_moon'];
      if (title.includes('E-STOP') || title.includes('KHẨN CẤP')) tags = ['stop_sign', 'rotating_light'];

      // Gửi dạng JSON tới gốc ntfy.sh: hỗ trợ tiêu đề tiếng Việt UTF-8
      // (HTTP header chỉ nhận ký tự Latin-1 nên đặt tiêu đề có dấu vào header sẽ bị lỗi)
      const res = await fetch('https://ntfy.sh/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: NTFY_TOPIC, title, message: fullBody, priority, tags })
      });

      if (res.ok) {
        ntfySuccess = true;
        console.log(`📲 [ntfy.sh Push] Đã gửi thông báo thành công tới kênh: https://ntfy.sh/${NTFY_TOPIC} ("${title}")`);
      } else {
        console.error(`❌ [ntfy.sh Error] HTTP ${res.status}: ${await res.text()}`);
      }
    } catch (err) {
      console.error('❌ [ntfy.sh Error] Lỗi kết nối ntfy.sh:', err.message);
    }
  }

  // 4. GỬI QUA TELEGRAM (NẾU ĐƯỢC BẬT VÀ CẤU HÌNH)
  let telegramSuccess = false;
  if (TELEGRAM_ENABLED && BOT_TOKEN && CHAT_ID) {
    try {
      let icon = level === 'DANGER' ? '🚨' : level === 'WARNING' ? '⚠️' : 'ℹ️';
      const tgText = `${icon} *GIÀN PHƠI THÔNG MINH N14*
━━━━━━━━━━━━━━━━━━━━
📌 *${title}*
${message}
━━━━━━━━━━━━━━━━━━━━
⚙️ Trạng thái FSM: \`${fsmState}\`
🕒 Thời gian: \`${timeStr}\``;

      const tgUrl = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
      const tgRes = await fetch(tgUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: CHAT_ID, text: tgText, parse_mode: 'Markdown' })
      });
      const tgData = await tgRes.json();
      if (tgData.ok) telegramSuccess = true;
    } catch (err) {
      console.error('❌ [Telegram Error]:', err.message);
    }
  }

  return {
    success: ntfySuccess || telegramSuccess,
    reason: (ntfySuccess || telegramSuccess) ? undefined : 'Không gửi được tới ntfy.sh/Telegram (đã lưu vào bảng alerts)',
    ntfy: ntfySuccess,
    telegram: telegramSuccess,
    topic: NTFY_TOPIC
  };
}

function isTelegramConfigured() {
  return Boolean(NTFY_ENABLED || (BOT_TOKEN && CHAT_ID));
}

module.exports = {
  sendTelegramAlert,
  isTelegramConfigured
};
