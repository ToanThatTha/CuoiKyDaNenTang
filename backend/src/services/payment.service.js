const crypto = require('crypto');
const env = require('../config/env');
const prisma = require('../lib/prisma');
const settings = require('../lib/settings');
const { notify } = require('../lib/notify');
const { txnRef: newTxnRef, receiptNo } = require('../lib/codes');
const { toVN, dayjs } = require('../lib/time');
const { badRequest, notFound, forbidden } = require('../lib/errors');
const { recalcPayment } = require('./booking.service');

// ---------------------------------------------------------------------------
// VNPAY (API v2.1.0) — tạo URL thanh toán, xác minh chữ ký HMAC-SHA512
// Khi chưa cấu hình VNPAY_TMN_CODE/HASH_SECRET, hệ thống dùng cổng giả lập (mock)
// nhưng vẫn đi qua đúng bước ký & xác minh chữ ký như VNPAY thật.
// ---------------------------------------------------------------------------

const hashSecret = () => (env.PAYMENT_MOCK ? env.MOCK_HASH_SECRET : env.VNPAY_HASH_SECRET);

/** Sắp xếp tham số + encode theo đúng cách code mẫu của VNPAY */
function sortObject(obj) {
  const sorted = {};
  const keys = Object.keys(obj).map((k) => encodeURIComponent(k)).sort();
  for (const k of keys) sorted[k] = encodeURIComponent(obj[decodeURIComponent(k)]).replace(/%20/g, '+');
  return sorted;
}

const toQuery = (sorted) => Object.entries(sorted).map(([k, v]) => `${k}=${v}`).join('&');
const hmac512 = (data, secret) => crypto.createHmac('sha512', secret).update(Buffer.from(data, 'utf-8')).digest('hex');

function signParams(params) {
  const sorted = sortObject(params);
  const signData = toQuery(sorted);
  return { query: signData, secureHash: hmac512(signData, hashSecret()) };
}

/** Xác minh chữ ký từ query VNPAY trả về */
function verifyReturn(query) {
  const params = { ...query };
  const secureHash = params.vnp_SecureHash;
  delete params.vnp_SecureHash;
  delete params.vnp_SecureHashType;
  const { secureHash: expected } = signParams(params);
  if (!secureHash) return false;
  const a = Buffer.from(expected.toLowerCase());
  const b = Buffer.from(String(secureHash).toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function clientIp(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1').split(',')[0].trim();
  return ip.replace('::ffff:', '') || '127.0.0.1';
}

/** Khách tạo giao dịch thanh toán online cho đơn (cọc hoặc toàn bộ phần còn lại) */
async function createOnlinePayment({ user, bookingId, purpose, req }) {
  const b = await prisma.booking.findUnique({ where: { id: bookingId }, include: { court: true } });
  if (!b) throw notFound('Không tìm thấy đơn');
  if (b.customerId !== user.id) throw forbidden();
  if (!['PENDING', 'CONFIRMED'].includes(b.status)) throw badRequest('Đơn không ở trạng thái có thể thanh toán', 'NOT_PAYABLE');
  const remaining = b.total - b.paidAmount;
  if (remaining <= 0) throw badRequest('Đơn đã được thanh toán đủ', 'ALREADY_PAID');

  let amount;
  if (purpose === 'DEPOSIT') {
    if (b.deposit <= 0) throw badRequest('Đơn này không yêu cầu đặt cọc');
    if (b.paidAmount >= b.deposit) throw badRequest('Đơn đã được đặt cọc', 'DEPOSIT_PAID');
    amount = b.deposit - b.paidAmount;
  } else {
    amount = remaining;
    purpose = b.paidAmount > 0 ? 'REMAINING' : 'FULL';
  }
  if (amount < 5000) throw badRequest('Số tiền thanh toán online tối thiểu 5.000đ');

  // Hủy các giao dịch online đang chờ cũ của đơn này
  await prisma.payment.updateMany({
    where: { bookingId, method: 'VNPAY', status: 'PENDING' },
    data: { status: 'FAILED', responseCode: 'REPLACED', note: 'Thay thế bởi giao dịch mới' },
  });

  const ref = newTxnRef();
  const createDate = toVN(new Date()).format('YYYYMMDDHHmmss');
  const cfg = await settings.get('booking', b.court.venueId);
  const expireDate = toVN(dayjs().add(cfg.pendingExpireMinutes, 'minute')).format('YYYYMMDDHHmmss');
  const ip = clientIp(req);

  await prisma.payment.create({
    data: {
      bookingId,
      amount,
      method: 'VNPAY',
      purpose,
      status: 'PENDING',
      txnRef: ref,
      rawResponse: { request: { createDate, ip, mock: env.PAYMENT_MOCK } },
    },
  });

  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: env.PAYMENT_MOCK ? 'MOCKTMN' : env.VNPAY_TMN_CODE,
    vnp_Locale: 'vn',
    vnp_CurrCode: 'VND',
    vnp_TxnRef: ref,
    vnp_OrderInfo: `Thanh toan don ${b.code}`,
    vnp_OrderType: 'other',
    vnp_Amount: amount * 100,
    vnp_ReturnUrl: `${env.PUBLIC_BASE_URL}/api/payments/vnpay/return`,
    vnp_IpAddr: ip,
    vnp_CreateDate: createDate,
    vnp_ExpireDate: expireDate,
  };
  const { query, secureHash } = signParams(params);
  const base = env.PAYMENT_MOCK ? `${env.PUBLIC_BASE_URL}/api/payments/mock-gateway` : env.VNPAY_PAY_URL;
  return { txnRef: ref, amount, purpose, mock: env.PAYMENT_MOCK, paymentUrl: `${base}?${query}&vnp_SecureHash=${secureHash}` };
}

/**
 * Xử lý kết quả từ VNPAY (dùng chung cho Return URL và IPN). Idempotent.
 * Trả về { code, message, payment } với code theo chuẩn IPN của VNPAY.
 */
async function processGatewayResult(query, source) {
  if (!verifyReturn(query)) return { code: '97', message: 'Invalid signature' };
  const payment = await prisma.payment.findUnique({ where: { txnRef: String(query.vnp_TxnRef || '') }, include: { booking: { include: { court: true } } } });
  if (!payment) return { code: '01', message: 'Order not found' };
  if (Number(query.vnp_Amount) !== payment.amount * 100) return { code: '04', message: 'Invalid amount', payment };
  if (payment.status === 'SUCCESS') return { code: '02', message: 'Order already confirmed', payment };

  const success = query.vnp_ResponseCode === '00' && query.vnp_TransactionStatus === '00';
  const prevRaw = payment.rawResponse || {};

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Payment WHERE id = ${payment.id} FOR UPDATE`;
    const fresh = await tx.payment.findUnique({ where: { id: payment.id } });
    if (fresh.status === 'SUCCESS') return { already: true, payment: fresh };
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: success ? 'SUCCESS' : 'FAILED',
        verified: true,
        responseCode: String(query.vnp_ResponseCode || ''),
        gatewayTransactionNo: query.vnp_TransactionNo ? String(query.vnp_TransactionNo) : null,
        bankCode: query.vnp_BankCode ? String(query.vnp_BankCode) : null,
        paidAt: success ? new Date() : null,
        receiptNo: success ? receiptNo() : null,
        rawResponse: { ...prevRaw, [source]: query },
      },
    });
    let booking = await recalcPayment(tx, payment.bookingId);
    if (success) {
      const cfg = await settings.get('booking', payment.booking.court.venueId);
      if (cfg.autoConfirmOnlinePaid && booking.status === 'PENDING') {
        booking = await tx.booking.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });
        await tx.bookingLog.create({ data: { bookingId: booking.id, action: 'AUTO_CONFIRM', fromStatus: 'PENDING', toStatus: 'CONFIRMED', reason: 'Đã thanh toán trực tuyến' } });
      }
      await tx.bookingLog.create({ data: { bookingId: booking.id, action: 'PAYMENT', detail: { txnRef: updated.txnRef, amount: updated.amount, method: 'VNPAY' } } });
    }
    return { already: false, payment: updated, booking };
  });

  if (!result.already && payment.booking.customerId) {
    await notify(payment.booking.customerId, {
      type: success ? 'PAYMENT_SUCCESS' : 'PAYMENT_FAILED',
      bookingId: payment.bookingId,
      venueId: payment.booking.court.venueId,
      title: success ? 'Thanh toán thành công' : 'Thanh toán không thành công',
      body: success
        ? `Đã nhận ${payment.amount.toLocaleString('vi-VN')}đ cho đơn ${payment.booking.code}. Mã giao dịch ${result.payment.gatewayTransactionNo || result.payment.txnRef}.`
        : `Giao dịch cho đơn ${payment.booking.code} không thành công (mã ${query.vnp_ResponseCode}). Bạn có thể thử lại.`,
    });
  }
  return { code: result.already ? '02' : '00', message: 'Confirm Success', payment: result.payment, success };
}

/** Truy vấn trạng thái giao dịch trên VNPAY (querydr) — để nhân viên đối soát */
async function queryGateway(paymentId, req) {
  const p = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!p) throw notFound('Không tìm thấy giao dịch');
  if (p.method !== 'VNPAY') throw badRequest('Chỉ truy vấn được giao dịch VNPAY');
  if (env.PAYMENT_MOCK) return { mock: true, status: p.status, message: 'Đang dùng cổng giả lập — trạng thái lấy từ hệ thống' };

  const body = {
    vnp_RequestId: newTxnRef(),
    vnp_Version: '2.1.0',
    vnp_Command: 'querydr',
    vnp_TmnCode: env.VNPAY_TMN_CODE,
    vnp_TxnRef: p.txnRef,
    vnp_OrderInfo: `Truy van GD ${p.txnRef}`,
    vnp_TransactionDate: p.rawResponse?.request?.createDate,
    vnp_CreateDate: toVN(new Date()).format('YYYYMMDDHHmmss'),
    vnp_IpAddr: clientIp(req),
  };
  const data = [body.vnp_RequestId, body.vnp_Version, body.vnp_Command, body.vnp_TmnCode, body.vnp_TxnRef, body.vnp_TransactionDate, body.vnp_CreateDate, body.vnp_IpAddr, body.vnp_OrderInfo].join('|');
  body.vnp_SecureHash = hmac512(data, env.VNPAY_HASH_SECRET);
  const resp = await fetch(env.VNPAY_API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await resp.json();
  return { mock: false, gateway: json, localStatus: p.status };
}

/** Nhân viên ghi nhận thanh toán tại quầy (tiền mặt / chuyển khoản) */
async function recordCounterPayment({ actor, bookingId, amount, method, note }) {
  if (!['CASH', 'BANK_TRANSFER'].includes(method)) throw badRequest('Phương thức không hợp lệ');
  const res = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Booking WHERE id = ${bookingId} FOR UPDATE`;
    const b = await tx.booking.findUnique({ where: { id: bookingId } });
    if (!b) throw notFound('Không tìm thấy đơn');
    if (['CANCELLED', 'REJECTED'].includes(b.status)) throw badRequest('Đơn đã hủy/từ chối, không thể thu tiền');
    const remaining = b.total - b.paidAmount;
    if (amount <= 0 || amount > remaining) throw badRequest(`Số tiền phải từ 1đ đến ${remaining.toLocaleString('vi-VN')}đ (còn lại)`, 'INVALID_AMOUNT');
    const p = await tx.payment.create({
      data: {
        bookingId,
        amount,
        method,
        purpose: amount === remaining ? (b.paidAmount > 0 ? 'REMAINING' : 'FULL') : 'DEPOSIT',
        status: 'SUCCESS',
        txnRef: newTxnRef(),
        receiptNo: receiptNo(),
        collectedById: actor.id,
        paidAt: new Date(),
        note: note || null,
      },
    });
    const booking = await recalcPayment(tx, bookingId);
    await tx.bookingLog.create({ data: { bookingId, action: 'PAYMENT', actorId: actor.id, detail: { amount, method, receiptNo: p.receiptNo } } });
    return { payment: p, booking };
  });
  if (res.booking.customerId) {
    await notify(res.booking.customerId, {
      type: 'PAYMENT_SUCCESS',
      bookingId,
      title: 'Đã ghi nhận thanh toán',
      body: `Quầy đã nhận ${amount.toLocaleString('vi-VN')}đ cho đơn ${res.booking.code}. Biên nhận ${res.payment.receiptNo}.`,
    });
  }
  return res;
}

/** Quản lý hủy phiếu thu tại quầy nhập sai (không áp dụng cho giao dịch online đã xác minh) */
async function voidCounterPayment({ actor, paymentId, reason }) {
  if (!reason?.trim()) throw badRequest('Vui lòng nhập lý do');
  return prisma.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!p) throw notFound('Không tìm thấy giao dịch');
    if (p.method === 'VNPAY') throw forbidden('Không được sửa kết quả giao dịch trực tuyến đã xác minh', 'GATEWAY_IMMUTABLE');
    if (p.status !== 'SUCCESS') throw badRequest('Chỉ hủy được phiếu thu thành công');
    const u = await tx.payment.update({ where: { id: paymentId }, data: { status: 'VOIDED', note: `${p.note ? p.note + ' | ' : ''}Hủy: ${reason}` } });
    await recalcPayment(tx, p.bookingId);
    await tx.bookingLog.create({ data: { bookingId: p.bookingId, action: 'PAYMENT_VOID', actorId: actor.id, reason, detail: { paymentId } } });
    return u;
  });
}

/** Hết hạn giao dịch online chờ quá lâu */
async function expirePendingPayments() {
  const cfg = await settings.get('booking');
  const cutoff = dayjs().subtract(cfg.pendingExpireMinutes + 5, 'minute').toDate();
  const r = await prisma.payment.updateMany({
    where: { method: 'VNPAY', status: 'PENDING', createdAt: { lt: cutoff } },
    data: { status: 'FAILED', responseCode: 'EXPIRED', note: 'Hết thời gian chờ thanh toán' },
  });
  return r.count;
}

module.exports = {
  sortObject,
  signParams,
  verifyReturn,
  hmac512,
  createOnlinePayment,
  processGatewayResult,
  queryGateway,
  recordCounterPayment,
  voidCounterPayment,
  expirePendingPayments,
};
