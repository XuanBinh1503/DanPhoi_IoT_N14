const { pool } = require('../config/database');
const { sendControlCommand } = require('./controlService');

/**
 * Lịch hẹn tự động (5 slot / thiết bị) lưu trong bảng schedules.
 * Bộ lập lịch chạy trên Server, mỗi 30 giây so giờ hiện tại (giờ máy chủ, Asia/Ho_Chi_Minh)
 * với các slot đang bật; đến giờ thì phát lệnh qua controlService với source = 'schedule'.
 * Cột last_run_date bảo đảm mỗi slot chỉ chạy 1 lần/ngày dù bộ quét chạy nhiều lần trong cùng phút.
 */

const MAX_SLOTS = 5;
const SCHEDULE_ACTIONS = ['extend', 'retract'];
const CATCH_UP_MINUTES = 2; // Cho phép chạy bù nếu Server bị trễ tối đa 2 phút

function validateSlot(body) {
  const slot = parseInt(body.slot, 10);
  const hour = parseInt(body.hour, 10);
  const minute = parseInt(body.minute, 10);
  const label = String(body.label || '').trim().slice(0, 50) || `Lịch ${slot + 1}`;
  const action = body.action;
  const enabled = body.enabled ? 1 : 0;

  if (!(slot >= 0 && slot < MAX_SLOTS)) return { error: `slot phải trong khoảng 0..${MAX_SLOTS - 1}` };
  if (!(hour >= 0 && hour <= 23)) return { error: 'hour phải trong khoảng 0..23' };
  if (!(minute >= 0 && minute <= 59)) return { error: 'minute phải trong khoảng 0..59' };
  if (!SCHEDULE_ACTIONS.includes(action)) return { error: `action chỉ nhận: ${SCHEDULE_ACTIONS.join(', ')}` };
  return { slot, hour, minute, label, action, enabled };
}

async function listSchedules(deviceId) {
  const [rows] = await pool.query(
    `SELECT slot, label, hour, minute, action, enabled, last_run_date, updated_at
       FROM schedules WHERE device_id = ? ORDER BY slot`,
    [deviceId]
  );
  return rows;
}

async function saveSchedule(deviceId, body) {
  const v = validateSlot(body);
  if (v.error) throw Object.assign(new Error(v.error), { status: 400 });

  // Đổi giờ hẹn thì xóa last_run_date để slot có thể chạy lại ngay trong ngày
  await pool.query(
    `INSERT INTO schedules (device_id, slot, label, hour, minute, action, enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       last_run_date = IF(hour <> VALUES(hour) OR minute <> VALUES(minute) OR action <> VALUES(action), NULL, last_run_date),
       label = VALUES(label), hour = VALUES(hour), minute = VALUES(minute),
       action = VALUES(action), enabled = VALUES(enabled)`,
    [deviceId, v.slot, v.label, v.hour, v.minute, v.action, v.enabled]
  );
  console.log(`🗓️  [Schedule] Lưu slot #${v.slot + 1} (${v.label}) ${String(v.hour).padStart(2, '0')}:${String(v.minute).padStart(2, '0')} → ${v.action} [${v.enabled ? 'BẬT' : 'TẮT'}]`);
  return v;
}

function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function runDueSchedules(now = new Date()) {
  const today = localDateStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const [rows] = await pool.query(
    `SELECT s.device_id, s.slot, s.label, s.hour, s.minute, s.action,
            DATE_FORMAT(s.last_run_date, '%Y-%m-%d') AS last_run
       FROM schedules s JOIN devices d ON d.id = s.device_id
      WHERE s.enabled = 1 AND d.is_active = 1`
  );

  for (const r of rows) {
    const dueMin = r.hour * 60 + r.minute;
    const late = nowMin - dueMin;
    if (late < 0 || late > CATCH_UP_MINUTES || r.last_run === today) continue;

    await pool.query(
      'UPDATE schedules SET last_run_date = ? WHERE device_id = ? AND slot = ?',
      [today, r.device_id, r.slot]
    );
    console.log(`⏰ [Schedule] Đến giờ slot #${r.slot + 1} "${r.label}" → phát lệnh ${r.action.toUpperCase()}`);
    try {
      await sendControlCommand(r.device_id, r.action, 'schedule');
    } catch (err) {
      console.error('❌ [Schedule] Lỗi phát lệnh theo lịch:', err.message);
    }
  }
}

function startScheduler(intervalMs = 30000) {
  const tick = () => runDueSchedules().catch((err) => {
    console.error('❌ [Schedule] Lỗi quét lịch hẹn:', err.message);
  });
  tick();
  console.log(`🗓️  [Schedule] Bộ lập lịch đã chạy (quét mỗi ${intervalMs / 1000} s)`);
  return setInterval(tick, intervalMs);
}

module.exports = {
  listSchedules,
  saveSchedule,
  runDueSchedules,
  startScheduler,
  MAX_SLOTS
};
