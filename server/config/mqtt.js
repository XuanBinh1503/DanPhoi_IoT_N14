const mqtt = require('mqtt');
require('dotenv').config();

const brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://broker.hivemq.com:1883';
const clientId = (process.env.MQTT_CLIENT_ID || 'danphoi_n14_server') + '_' + Math.random().toString(16).substr(2, 6);
const topicPrefix = process.env.MQTT_TOPIC_PREFIX || 'dphoi_n14/';

const TOPIC_AUTH_REQ = `${topicPrefix}auth/req`;
const TOPIC_AUTH_RES = `${topicPrefix}auth/res`;
const TOPIC_COLLECT = `${topicPrefix}collect`;
const TOPIC_CONTROL = `${topicPrefix}control`;
const TOPIC_KEEP_ALIVE = `${topicPrefix}keep_alive`;
const TOPIC_CONFIG = `${topicPrefix}config`;
const TOPIC_CONFIG_ACK = `${topicPrefix}config/ack`;

let client = null;

function connectMQTT(messageHandler) {
  client = mqtt.connect(brokerUrl, {
    clientId: clientId,
    clean: true,
    connectTimeout: 15000,
    reconnectPeriod: 3000
  });

  client.on('connect', () => {
    console.log(`✅ [MQTT] Đã kết nối Broker: ${brokerUrl}`);

    // Subscribe các topic mà Server cần lắng nghe từ ESP32
    const subscribeTopics = [TOPIC_AUTH_REQ, TOPIC_COLLECT, TOPIC_KEEP_ALIVE, TOPIC_CONFIG_ACK];
    client.subscribe(subscribeTopics, (err) => {
      if (!err) {
        console.log(`📡 [MQTT] Đã subscribe các topic: ${subscribeTopics.join(', ')}`);
      } else {
        console.error('❌ [MQTT] Lỗi subscribe:', err);
      }
    });
  });

  client.on('message', (topic, payload) => {
    if (messageHandler) {
      try {
        const json = JSON.parse(payload.toString());
        messageHandler(topic, json);
      } catch (e) {
        console.error(`⚠️ [MQTT] Lỗi parse JSON topic ${topic}:`, e.message);
      }
    }
  });

  client.on('error', (err) => {
    console.error('❌ [MQTT Error]:', err.message);
  });

  client.on('offline', () => {
    console.warn('⚠️ [MQTT] Mất kết nối tới broker!');
  });

  return client;
}

function publish(topic, message, qos = 1) {
  if (!client || !client.connected) {
    console.warn(`⚠️ [MQTT] Không thể publish vì client chưa kết nối.`);
    return false;
  }
  const payloadStr = typeof message === 'string' ? message : JSON.stringify(message);
  client.publish(topic, payloadStr, { qos }, (err) => {
    if (err) {
      console.error(`❌ [MQTT] Lỗi publish ${topic}:`, err.message);
    }
  });
  return true;
}

module.exports = {
  connectMQTT,
  publish,
  TOPIC_AUTH_REQ,
  TOPIC_AUTH_RES,
  TOPIC_COLLECT,
  TOPIC_CONTROL,
  TOPIC_KEEP_ALIVE,
  TOPIC_CONFIG,
  TOPIC_CONFIG_ACK
};
