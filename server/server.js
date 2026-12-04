const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { testConnection } = require('./config/database');
const {
  connectMQTT,
  TOPIC_AUTH_REQ,
  TOPIC_COLLECT,
  TOPIC_KEEP_ALIVE,
  TOPIC_CONFIG_ACK
} = require('./config/mqtt');

const { handleAuthRequest } = require('./services/authService');
const { handleCollectData } = require('./services/collectService');
const { handleKeepAlive, startOfflineMonitor } = require('./services/keepAliveService');
const { handleConfigAck } = require('./services/configService');
const { startScheduler } = require('./services/scheduleService');
const { ensureSchema } = require('./db/migrate');
const apiRoutes = require('./routes/api');

const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api', apiRoutes);

// Phục vụ giao diện Web Dashboard
app.use(express.static(path.join(__dirname, '../webapp')));

// Trang kiểm tra trạng thái sức khỏe máy chủ
app.get('/health', (req, res) => {
  res.json({
    status: 'online',
    service: 'Smart Drying Rack IoT N14 Backend Server',
    version: '1.1.0',
    timestamp: new Date()
  });
});

// Điều hướng tin nhắn MQTT từ Broker tới đúng Service
function mqttMessageHandler(topic, payload) {
  if (topic === TOPIC_AUTH_REQ) {
    handleAuthRequest(payload);
  } else if (topic === TOPIC_COLLECT) {
    handleCollectData(payload);
  } else if (topic === TOPIC_KEEP_ALIVE) {
    handleKeepAlive(payload);
  } else if (topic === TOPIC_CONFIG_ACK) {
    handleConfigAck(payload).catch((e) => console.error('❌ [Config] Lỗi xử lý ack:', e.message));
  }
}

// Khởi động hệ thống
async function bootstrap() {
  console.log('====================================================');
  console.log('🚀 KHỞI ĐỘNG HỆ THỐNG BACKEND SERVER GIÀN PHƠI N14');
  console.log('====================================================');

  // 1. Kiểm tra CSDL MySQL
  await testConnection();
  await ensureSchema();   // Bổ sung bảng/cột mới nếu CSDL được tạo từ schema cũ

  // 2. Kết nối MQTT Broker và lắng nghe sự kiện
  connectMQTT(mqttMessageHandler);

  // 3. Khởi chạy bộ giám sát offline
  startOfflineMonitor(30000, 60);

  // 4. Bộ lập lịch hẹn giờ thu/mở giàn (quét mỗi 30 giây)
  startScheduler(30000);

  // 5. Mở cổng HTTP Server
  app.listen(PORT, () => {
    console.log(`🌐 [Web Server App] Đang lắng nghe tại cổng: http://localhost:${PORT}`);
    console.log(`📡 [API Docs]: http://localhost:${PORT}/api/devices`);
  });
}

bootstrap();
