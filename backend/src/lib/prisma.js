const { PrismaClient } = require('@prisma/client');
const { PrismaMariaDb } = require('@prisma/adapter-mariadb');
const env = require('../config/env');

function poolConfigFromUrl(url) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: u.port ? parseInt(u.port, 10) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
    connectionLimit: 10,
    // MySQL 8 dùng caching_sha2_password — cần cho phép lấy public key khi không dùng SSL
    allowPublicKeyRetrieval: true,
    timezone: 'Z',
  };
}

const adapter = new PrismaMariaDb(poolConfigFromUrl(env.DATABASE_URL));
const prisma = new PrismaClient({ adapter });

module.exports = prisma;
