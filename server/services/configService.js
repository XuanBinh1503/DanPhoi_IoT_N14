const { pool } = require('../config/database');
const { publish, TOPIC_CONFIG } = require('../config/mqtt');
const { verifySessionKey } = require('./authService');

/**
 * Cấu hình ngưỡng cảm biến từ xa.
 * Web -> POST /api/config -> lưu bảng device_config (PENDING) -> publish dphoi_n14/config kèm KEY
 * ESP32 kiểm tra KEY, áp dụng giá trị hợp lệ, trả về dphoi_n14/config/ack -> Server đánh dấu APPLIED.
 * Khi ESP32 xác thực lại (khởi động lại), Server gửi lại cấu hình đã lưu (resendConfig).
 */

// Khoảng hợp lệ - trùng với kiểm tra trong firmware handleConfig()
const LIMITS = {
  rain_th: [200, 4000],
  wind_th: [500, 4095],
  lux_night: [1, 500],
  lux_day: [2, 1000],
  rain_delay_s: [1, 3600],
  hold_s: [10, 21600]
};

function validateConfig(body) {
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    if (body[k] === undefined || body[k] === null || body[k] === '') continue;
    const v = Number(body[k]);
    if (!Number.isFinite(v) || v < lo || v > hi) {
      return { error: `${k} phải trong khoảng ${lo}..${hi}` };
    }
    out[k] = Math.round(v);
  }
  if (Object.keys(out).length === 0) return { error: 'Không có tham số cấu hình hợp lệ' };
  return { values: out };
}

async function getConfig(deviceId) {
  const [rows] = await pool.query('SELECT * FROM device_config WHERE device_id = ?', [deviceId]);
  return rows[0] || null;
}

async function publishConfig(deviceId, values) {
  const [devRows] = await pool.query(
    'SELECT session_key FROM devices WHERE id = ? AND is_active = 1',
    [deviceId]
  );
  const key = devRows.length ? devRows[0].session_key : null;
  if (!key) return false;
  return publish(TOPIC_CONFIG, { id: deviceId, key, ...values, ts: Math.floor(Date.now() / 1000) }, 1);
}

async function updateConfig(deviceId, body) {
  const v = validateConfig(body);
  if (v.error) throw Object.assign(new Error(v.error), { status: 400 });

  const cols = Object.keys(v.values);
  await pool.query(
    `INSERT INTO device_config (device_id, ${cols.join(', ')}, status)
     VALUES (?, ${cols.map(() => '?').join(', ')}, 'PENDING')
     ON DUPLICATE KEY UPDATE ${cols.map((c) => `${c} = VALUES(${c})`).join(', ')}, status = 'PENDING'`,
    [deviceId, ...cols.map((c) => v.values[c])]
  );

  const sent = await publishConfig(deviceId, v.values);
  console.log(`⚙️  [Config] ${sent ? 'Đã gửi' : 'Chưa gửi được (thiết bị chưa xác thực)'} cấu hình tới ${deviceId}:`, v.values);
  return { sent, values: v.values };
}

// Gửi lại toàn bộ cấu hình đã lưu (gọi sau khi ESP32 xác thực thành công)
async function resendConfig(deviceId) {
  const cfg = await getConfig(deviceId);
  if (!cfg) return false;
  const values = {};
  for (const k of Object.keys(LIMITS)) values[k] = cfg[k];
  return publishConfig(deviceId, values);
}

// Xử lý xác nhận từ ESP32 (Topic: dphoi_n14/config/ack)
async function handleConfigAck(payload) {
  const { id, key, ok } = payload;
  if (!id || !(await verifySessionKey(id, key))) {
    console.warn('🔒 [Config] Bỏ qua config/ack sai KEY hoặc thiếu id');
    return;
  }
  const applied = {};
  for (const k of Object.keys(LIMITS)) {
    if (Number.isFinite(payload[k])) applied[k] = Math.round(payload[k]);
  }
  const cols = Object.keys(applied);
  await pool.query(
    `UPDATE device_config SET ${cols.map((c) => `${c} = ?`).join(', ')}${cols.length ? ',' : ''}
       status = ?, applied_at = NOW() WHERE device_id = ?`,
    [...cols.map((c) => applied[c]), ok ? 'APPLIED' : 'REJECTED', id]
  );
  console.log(`✅ [Config] ESP32 ${id} xác nhận cấu hình (${ok ? 'APPLIED' : 'REJECTED'}):`, applied);
}

module.exports = {
  getConfig,
  updateConfig,
  resendConfig,
  handleConfigAck,
  LIMITS
};
