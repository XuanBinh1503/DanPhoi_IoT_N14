const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: parseInt(process.env.DB_PORT, 10) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'danphoi_iot_n14',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4'
});

// Kiểm tra kết nối ban đầu
async function testConnection() {
  try {
    const connection = await pool.getConnection();
    console.log('✅ [MySQL] Kết nối CSDL thành công!');
    connection.release();
    return true;
  } catch (err) {
    console.error('❌ [MySQL] Lỗi kết nối CSDL:', err.message);
    return false;
  }
}

module.exports = {
  pool,
  testConnection
};
