const env = require('./config/env');
const app = require('./app');
const prisma = require('./lib/prisma');
const { startJobs } = require('./jobs/cron');

async function main() {
  await prisma.$connect();
  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`API chạy tại http://localhost:${env.PORT}/api`);
    console.log(env.PAYMENT_MOCK ? 'Thanh toán: CỔNG GIẢ LẬP (chưa cấu hình VNPAY)' : 'Thanh toán: VNPAY sandbox');
  });
  if (process.env.DISABLE_CRON !== 'true') startJobs();
}

main().catch((e) => {
  console.error('Không khởi động được server:', e);
  process.exit(1);
});
