const crypto = require('crypto');
const { toVN } = require('./time');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode(len) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

/** Mã đặt sân: BK + yyMMdd + 4 ký tự, ví dụ BK261020X7QK */
const bookingCode = () => `BK${toVN(new Date()).format('YYMMDD')}${randomCode(4)}`;
/** Mã giao dịch nội bộ gửi sang cổng thanh toán */
const txnRef = () => `${toVN(new Date()).format('YYMMDDHHmmss')}${randomCode(6)}`;
/** Số biên nhận */
const receiptNo = () => `RC${toVN(new Date()).format('YYMMDD')}${randomCode(6)}`;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

module.exports = { randomCode, bookingCode, txnRef, receiptNo, sha256 };
