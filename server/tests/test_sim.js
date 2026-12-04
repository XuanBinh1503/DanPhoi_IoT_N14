/**
 * ESP32 GIẢ LẬP THEO GIAO THỨC (dùng khi không chạy được Wokwi) để kiểm thử Backend + Web + Node-RED.
 *
 *  - Bắt tay xác thực auth/req -> auth/res, nhận Session KEY
 *  - Gửi collect (2 s) kèm KEY, keep_alive (15 s và ngay khi đổi trạng thái) có state/rack_pct/auto/hold
 *  - Nhận control (kiểm tra KEY), config (kiểm tra KEY, trả config/ack)
 *  - Máy trạng thái rút gọn theo đúng quy tắc của firmware/sketch/sketch.ino
 *    (ngưỡng mưa/gió/lux, xác nhận mưa 3x500 ms, hành trình 5 s, timeout 8 s, RAIN_DELAY, giữ giàn thu)
 *
 * LƯU Ý: Đây KHÔNG phải firmware thật. Ảnh Serial/OLED/mạch phải lấy từ Wokwi.
 *
 * Chạy:  node server/test_sim.js            (chạy mãi, điều khiển cảm biến qua HTTP)
 *        node server/test_sim.js --once     (chỉ kiểm tra auth + 1 gói collect rồi thoát - như bản cũ)
 * Điều khiển cảm biến giả lập: POST http://localhost:3100/set  {"rain":1200,"wind":800,"lux":650,"temp":32,"hum":55}
 *                              POST http://localhost:3100/jam  {"on":true}  -> công tắc hành trình không chạm (kẹt motor)
 *                              POST http://localhost:3100/button {"name":"stop"|"ext"|"ret"} -> nút tại tủ
 *                              GET  http://localhost:3100/state
 */
const mqtt = require('mqtt');
const http = require('http');

const BROKER = process.env.SIM_BROKER || 'mqtt://broker.hivemq.com:1883';
const PREFIX = 'dphoi_n14/';
const DEVICE_ID = 'SmartDryingRack_N14_ESP32';
const PASSWORD = 'n14_secure_pass';
const ONCE = process.argv.includes('--once');
const HTTP_PORT = parseInt(process.env.SIM_PORT, 10) || 3100;

// ---------- Cấu hình (giống firmware) ----------
const cfg = { rain_th: 2000, wind_th: 2500, lux_night: 50, lux_day: 100, rain_delay_s: 5, hold_s: 1800 };
const MOTOR_TIMEOUT_MS = 8000;
const TRAVEL_MS = 5000;

// ---------- Trạng thái ----------
const env = { rain: 3800, wind: 850, lux: 650, temp: 32.5, hum: 50 };
let state = 'IDLE', autoMode = true, rack = 100, motionStartPct = 100, motorStart = 0;
let rainCount = 0, rainTimer = 0, delayStart = 0, jam = false;
let hold = false, holdStart = 0, holdDur = 0;
let sessionKey = null, authenticated = false;
const t0 = Date.now();
const now = () => Date.now();

const client = mqtt.connect(BROKER, { clientId: 'sim_esp32_' + Math.random().toString(16).slice(2, 8) });

function log(...a) { console.log(`[${new Date().toLocaleTimeString('vi-VN')}]`, ...a); }
function raining() { return env.rain < cfg.rain_th; }
function windy() { return env.wind > cfg.wind_th; }
function night() { return env.lux < cfg.lux_night; }
function holdActive() {
  if (!hold) return false;
  if (holdDur > 0 && now() - holdStart >= holdDur) { hold = false; log('[HOLD] Hết thời gian giữ giàn thu'); return false; }
  return true;
}

function dryingIdx() {
  let s = 0;
  if (env.temp >= 30 && env.temp <= 38) s += 35; else if (env.temp >= 25) s += 25; else if (env.temp >= 20) s += 15;
  if (env.hum < 40) s += 30; else if (env.hum < 60) s += 20; else if (env.hum < 75) s += 10;
  if (env.lux >= 800) s += 20; else if (env.lux >= 500) s += 15; else if (env.lux >= 100) s += 8;
  if (!windy() && env.wind > 500) s += 15;
  if (raining()) s -= 50;
  return Math.max(0, Math.min(100, s));
}

function toState(next, reason) {
  log(`[STATE CHANGE] ${state} -> ${next} | Ly do: ${reason}`);
  state = next;
  publishKeepAlive();
  switch (next) {
    case 'IDLE': rack = 100; break;
    case 'DETECTING': rainCount = 0; rainTimer = now(); break;
    case 'RETRACTING': case 'EXTENDING': motionStartPct = rack; motorStart = now(); break;
    case 'RETRACTED': rack = 0; break;
    case 'RAIN_DELAY': delayStart = now(); break;
    case 'NIGHT_MODE': if (rack > 0) toState('RETRACTING', 'Night auto-retract'); break;
    default: break;
  }
}

function fsm() {
  const el = now() - motorStart;
  switch (state) {
    case 'IDLE':
      if (autoMode) {
        if (raining()) toState('DETECTING', 'Rain sensor triggered');
        else if (windy()) toState('RETRACTING', 'Wind sensor triggered (Gio manh)');
        else if (night()) toState('NIGHT_MODE', 'Troi toi');
      }
      break;
    case 'DETECTING':
      if (!raining()) { toState('IDLE', 'False alarm (Mua thoang qua)'); break; }
      if (now() - rainTimer >= 500) { rainTimer = now(); if (++rainCount >= 3) toState('RETRACTING', 'Rain confirmed 3x'); }
      break;
    case 'RETRACTING':
      if (!jam && el >= TRAVEL_MS * motionStartPct / 100) toState('RETRACTED', 'Limit Switch SW1 triggered');
      else if (el > MOTOR_TIMEOUT_MS) toState('ERROR', 'Motor Timeout (8s)');
      else rack = Math.max(5, motionStartPct - Math.floor(el * 100 / TRAVEL_MS));
      break;
    case 'RETRACTED':
      if (autoMode) {
        if (night()) toState('NIGHT_MODE', 'Duy tri Night Mode');
        else if (holdActive()) { /* giữ giàn thu theo dự báo / lịch */ }
        else if (!raining() && !windy()) toState('RAIN_DELAY', 'Mua/gio da het, bat dau cho');
      }
      break;
    case 'RAIN_DELAY':
      if (raining() || windy()) toState('RETRACTED', 'Mua/gio tro lai trong thoi gian delay');
      else if (night()) toState('NIGHT_MODE', 'Chuyen dem trong thoi gian delay');
      else if (now() - delayStart >= cfg.rain_delay_s * 1000 && authenticated) toState('EXTENDING', 'Het thoi gian delay, phoi lai');
      break;
    case 'EXTENDING':
      if (raining()) toState('RETRACTING', 'Troi mua khi dang extend');
      else if (windy()) toState('RETRACTING', 'Gio manh khi dang extend');
      else if (autoMode && night()) toState('RETRACTING', 'Troi toi khi dang extend');
      else if (!jam && el >= TRAVEL_MS * (100 - motionStartPct) / 100) {
        if (autoMode) toState('IDLE', 'Limit Switch SW2 triggered');
        else { rack = 100; toState('MANUAL', 'Limit Switch SW2 triggered (giu che do thu cong)'); }
      } else if (el > MOTOR_TIMEOUT_MS) toState('ERROR', 'Motor Timeout khi mo (8s)');
      else rack = Math.min(95, motionStartPct + Math.floor(el * 100 / TRAVEL_MS));
      break;
    case 'NIGHT_MODE':
      if (autoMode && !holdActive() && !night() && env.lux >= cfg.lux_day && !raining() && !windy() && authenticated) {
        toState('EXTENDING', 'Troi sang va thoi tiet tot, tu dong mo gian');
      }
      break;
    case 'MANUAL':
      if (raining() && rack > 0) toState('RETRACTING', 'Emergency rain in manual mode');
      break;
    default: break;
  }
}

// ---------- MQTT ----------
function pub(topic, obj) { if (client.connected) client.publish(PREFIX + topic, JSON.stringify(obj)); }

function sendAuth() {
  pub('auth/req', { id: DEVICE_ID, passwd: PASSWORD, ts: Math.floor((now() - t0) / 1000) });
  log('📤 [AUTH] Da phat yeu cau xac thuc');
}

function publishSensors() {
  if (!authenticated) return;
  pub('collect', {
    id: DEVICE_ID, key: sessionKey,
    sensors: { rain: env.rain, ldr: Math.round(env.lux), wind: env.wind, temp: env.temp, humidity: env.hum, drying_index: dryingIdx(), rack_pct: rack },
    ts: Math.floor((now() - t0) / 1000)
  });
}

function publishKeepAlive() {
  pub('keep_alive', { id: DEVICE_ID, uptime_s: Math.floor((now() - t0) / 1000), state, rack_pct: rack, auto: autoMode, hold, ts: Math.floor((now() - t0) / 1000) });
}

client.on('connect', () => {
  log('✅ [SIM] Da ket noi broker', BROKER);
  client.subscribe([`${PREFIX}auth/res`, `${PREFIX}control`, `${PREFIX}config`], () => sendAuth());
});

client.on('message', (topic, payload) => {
  let d; try { d = JSON.parse(payload.toString()); } catch (e) { return; }
  if (d.id && d.id !== DEVICE_ID) return;

  if (topic === `${PREFIX}auth/res`) {
    if (d.result === 'PASS') {
      sessionKey = d.key; authenticated = true;
      log(`🎉 [AUTH] XAC THUC THANH CONG! KEY = ${sessionKey.slice(0, 4)}****`);
      publishKeepAlive();
      if (ONCE) { publishSensors(); setTimeout(() => { log('✨ Hoan tat kiem tra --once'); process.exit(0); }, 2000); }
    } else {
      authenticated = false; log('❌ [AUTH] That bai:', d.msg);
    }
    return;
  }

  if (!authenticated || !d.key || d.key !== sessionKey) {
    log(`🔒 [SECURITY] Tu choi ${topic.replace(PREFIX, '')} do sai hoac thieu Session Key!`);
    return;
  }

  if (topic === `${PREFIX}config`) {
    let changed = 0;
    const lim = { rain_th: [200, 4000], wind_th: [500, 4095], lux_night: [1, 500], lux_day: [2, 1000], rain_delay_s: [1, 3600], hold_s: [10, 21600] };
    for (const [k, [lo, hi]] of Object.entries(lim)) if (Number.isFinite(d[k]) && d[k] >= lo && d[k] <= hi) { cfg[k] = d[k]; changed++; }
    if (cfg.lux_day <= cfg.lux_night) cfg.lux_day = cfg.lux_night * 2;
    log(`⚙️ [CONFIG] Cap nhat ${changed} tham so:`, cfg);
    pub('config/ack', { id: DEVICE_ID, key: sessionKey, ok: changed > 0, msg: changed > 0 ? 'applied' : 'no_valid_field', ...cfg });
    return;
  }

  // control
  const { action, source = 'unknown' } = d;
  log(`🎮 [MQTT CONTROL NHAN]: action=${action} | source=${source} | state=${state}`);
  if (state === 'ERROR' && !['reset', 'auto', 'stop'].includes(action)) { log('⚠️ [SAFETY] Dang o ERROR, can reset truoc'); return; }
  const web = source === 'web_dashboard';
  if (action === 'retract') {
    if (source === 'forecast_rain_high') { hold = true; holdStart = now(); holdDur = cfg.hold_s * 1000; log(`[HOLD] Giu gian thu ${cfg.hold_s}s (du bao mua)`); }
    else if (source === 'schedule') { hold = true; holdStart = now(); holdDur = 0; log('[HOLD] Giu gian thu den khi co lenh mo (lich hen)'); }
    if (state === 'RETRACTING' || state === 'RETRACTED' || rack === 0) { log('ℹ️ Bo qua retract: gian da/dang thu'); publishKeepAlive(); return; }
    if (web) autoMode = false;
    toState('RETRACTING', 'Server Command Retract');
  } else if (action === 'extend') {
    hold = false;
    if (state === 'EXTENDING' || (state === 'IDLE' && rack === 100)) { log('ℹ️ Bo qua extend: gian da/dang mo'); return; }
    if (web) autoMode = false;
    toState('EXTENDING', 'Server Command Extend');
  } else if (action === 'stop') { autoMode = false; toState('MANUAL', 'Server Command Stop'); }
  else if (action === 'reset') { hold = false; jam = false; toState('IDLE', 'Server Reset Command'); }
  else if (action === 'auto') { hold = false; autoMode = true; toState('IDLE', 'Chuyen che do AUTO'); }
  else if (action === 'manual') { autoMode = false; toState('MANUAL', 'Chuyen che do MANUAL'); }
});

setInterval(() => { if (client.connected && !authenticated) sendAuth(); }, 5000);
setInterval(fsm, 100);
setInterval(publishSensors, 2000);
setInterval(publishKeepAlive, 15000);

// ---------- HTTP điều khiển cảm biến giả lập ----------
if (!ONCE) {
  http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let d = {}; try { d = body ? JSON.parse(body) : {}; } catch (e) { /* bỏ qua */ }
      if (req.url === '/set') {
        for (const k of Object.keys(env)) if (Number.isFinite(d[k])) env[k] = d[k];
        log('🌦️  [SENSOR]', env);
      } else if (req.url === '/jam') {
        jam = !!d.on; log(`🔧 [SIM] Ket motor = ${jam}`);
      } else if (req.url === '/button') {
        if (d.name === 'stop') {
          if (state === 'RETRACTING' || state === 'EXTENDING') { autoMode = false; toState('MANUAL', 'Local Button E-Stop'); }
          else if (state === 'ERROR') { autoMode = true; jam = false; toState('IDLE', 'Local Button Reset Error'); }
          else { autoMode = !autoMode; toState(autoMode ? 'IDLE' : 'MANUAL', autoMode ? 'Local Button -> AUTO' : 'Local Button -> MANUAL'); }
        } else if (d.name === 'ext' && state !== 'ERROR' && rack < 100) { autoMode = false; toState('EXTENDING', 'Local Button Extend'); }
        else if (d.name === 'ret' && state !== 'ERROR' && rack > 0) { autoMode = false; toState('RETRACTING', 'Local Button Retract'); }
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ state, rack, autoMode, hold, authenticated, env, cfg }));
    });
  }).listen(HTTP_PORT, () => log(`🕹️  [SIM] HTTP dieu khien cam bien: http://localhost:${HTTP_PORT}`));
}
