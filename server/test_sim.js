/**
 * Test Simulator cho ESP32 Client giả lập để kiểm tra Backend Server
 * Chạy lệnh: node server/test_sim.js
 */

const mqtt = require('mqtt');

const BROKER = 'mqtt://broker.hivemq.com:1883';
const PREFIX = 'dphoi_n14/';
const DEVICE_ID = 'SmartDryingRack_N14_ESP32';
const PASSWORD = 'n14_secure_pass';

const client = mqtt.connect(BROKER, {
  clientId: 'sim_esp32_' + Math.random().toString(16).substr(2, 6)
});

let sessionKey = null;

client.on('connect', () => {
  console.log('✅ [Simulator] Đã kết nối HiveMQ Broker!');

  // 1. Subscribe topic nhận kết quả xác thực
  const resTopic = `${PREFIX}auth/res`;
  client.subscribe(resTopic, () => {
    console.log(`📡 [Simulator] Đã subscribe ${resTopic}. Bắt đầu gửi Auth Request...`);

    // 2. Gửi gói tin xác thực
    const authReq = {
      id: DEVICE_ID,
      passwd: PASSWORD,
      ts: Math.floor(Date.now() / 1000)
    };
    client.publish(`${PREFIX}auth/req`, JSON.stringify(authReq));
    console.log('📤 [Simulator] Đã gửi Auth Request:', authReq);
  });

  // Subscribe topic nhận lệnh điều khiển
  client.subscribe(`${PREFIX}control`, () => {
    console.log(`📡 [Simulator] Đã subscribe ${PREFIX}control để nhận lệnh từ Server.`);
  });
});

client.on('message', (topic, payload) => {
  try {
    const data = JSON.parse(payload.toString());
    console.log(`📥 [Simulator] Nhận tin nhắn từ [${topic}]:`, data);

    if (topic === `${PREFIX}auth/res` && data.id === DEVICE_ID) {
      if (data.result === 'PASS') {
        sessionKey = data.key;
        console.log(`🎉 [Simulator] Xác thực THÀNH CÔNG! Được cấp KEY = ${sessionKey}`);

        // Bắt đầu gửi dữ liệu cảm biến (Collect) và nhịp tim (Keep-Alive)
        sendTelemetry();
      } else {
        console.error('❌ [Simulator] Xác thực THẤT BẠI:', data.msg);
      }
    } else if (topic === `${PREFIX}control` && data.id === DEVICE_ID) {
      if (data.key && data.key === sessionKey) {
        console.log(`🔐 [Simulator] Lệnh điều khiển '${data.action}' hợp lệ (khớp Session Key)!`);
      } else {
        console.warn('🔒 [Simulator] Từ chối lệnh điều khiển do thiếu hoặc sai Session Key!');
      }
    }
  } catch (e) {
    console.error('Lỗi parse message:', e);
  }
});

function sendTelemetry() {
  if (!sessionKey) return;

  const collectPayload = {
    id: DEVICE_ID,
    key: sessionKey,
    sensors: {
      rain: 3800,       // Trời khô ráo (ADC >= 2000)
      ldr: 650,         // Nắng đẹp chuẩn Lux (0 - 1000 lx)
      wind: 850,        // Gió nhẹ hỗ trợ phơi đồ (ADC <= 2500)
      temp: 32.5,       // 32.5°C
      humidity: 50.0,   // 50%
      drying_index: 90, // Rất tốt cho phơi đồ
      rack_pct: 100     // Giàn mở hết 100%
    },
    ts: Math.floor(Date.now() / 1000)
  };

  client.publish(`${PREFIX}collect`, JSON.stringify(collectPayload));
  console.log('📤 [Simulator] Đã gửi Collect Telemetry kèm KEY:', collectPayload);

  // Gửi tiếp Keep-alive
  const keepAlivePayload = {
    id: DEVICE_ID,
    uptime_s: 120,
    state: 'IDLE',
    rack_pct: 100,
    ts: Math.floor(Date.now() / 1000)
  };
  client.publish(`${PREFIX}keep_alive`, JSON.stringify(keepAlivePayload));
  console.log('📤 [Simulator] Đã gửi Keep-Alive Heartbeat:', keepAlivePayload);

  setTimeout(() => {
    console.log('✨ [Simulator] Hoàn tất phiên kiểm thử giả lập.');
    process.exit(0);
  }, 2000);
}
