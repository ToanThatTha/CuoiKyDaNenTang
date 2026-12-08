require('dotenv').config();

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '4000', 10),
  DATABASE_URL: process.env.DATABASE_URL,
  // URL công khai của backend: dùng để tạo link ảnh và vnp_ReturnUrl
  PUBLIC_BASE_URL: (process.env.PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, ''),
  CORS_ORIGINS: (process.env.CORS_ORIGINS || 'http://localhost:5173').split(',').map((s) => s.trim()),
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_me',
  JWT_ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES || '30m',
  REFRESH_TOKEN_DAYS: parseInt(process.env.REFRESH_TOKEN_DAYS || '30', 10),
  // VNPAY sandbox — đăng ký tại https://sandbox.vnpayment.vn/devreg/
  VNPAY_TMN_CODE: process.env.VNPAY_TMN_CODE || '',
  VNPAY_HASH_SECRET: process.env.VNPAY_HASH_SECRET || '',
  VNPAY_PAY_URL: process.env.VNPAY_PAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
  VNPAY_API_URL: process.env.VNPAY_API_URL || 'https://sandbox.vnpayment.vn/merchant_webapi/api/transaction',
  // SMTP (tùy chọn) để gửi OTP quên mật khẩu
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'Đặt sân cầu lông <no-reply@example.com>',
};

env.isProd = env.NODE_ENV === 'production';
// Khi chưa cấu hình VNPAY, dùng cổng giả lập (mock) có ký HMAC để test toàn bộ luồng xác minh
env.PAYMENT_MOCK = !env.VNPAY_TMN_CODE || !env.VNPAY_HASH_SECRET;
env.MOCK_HASH_SECRET = 'MOCK_SECRET_FOR_LOCAL_DEV_ONLY';

if (env.isProd && env.JWT_ACCESS_SECRET.startsWith('dev_')) {
  throw new Error('JWT_ACCESS_SECRET phải được cấu hình khi chạy production');
}

module.exports = env;
