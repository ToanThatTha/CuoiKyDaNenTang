const router = require('express').Router();
const { z } = require('zod');
const env = require('../config/env');
const prisma = require('../lib/prisma');
const { ah, notFound, forbidden, badRequest } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { toVN } = require('../lib/time');
const pay = require('../services/payment.service');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(title, body, color = '#16a34a') {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f1f5f9;margin:0;padding:24px;color:#0f172a}
.card{max-width:420px;margin:40px auto;background:#fff;border-radius:16px;padding:28px;box-shadow:0 10px 30px rgba(0,0,0,.08);text-align:center}
h1{color:${color};font-size:22px;margin:8px 0 16px}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #e2e8f0;font-size:15px}
.btn{display:block;padding:14px;border-radius:10px;margin-top:14px;text-decoration:none;font-weight:600;color:#fff}
.ok{background:#16a34a}.fail{background:#dc2626}.muted{color:#64748b;font-size:13px;margin-top:16px}
</style></head><body><div class="card">${body}</div></body></html>`;
}

// ---------------------- Callback từ cổng thanh toán (không cần đăng nhập) ----------------------

// Return URL: trình duyệt/WebView của khách được VNPAY chuyển về đây. Backend XÁC MINH chữ ký trước khi cập nhật.
router.get(
  '/vnpay/return',
  ah(async (req, res) => {
    const r = await pay.processGatewayResult(req.query, 'return');
    const amount = Number(req.query.vnp_Amount || 0) / 100;
    let title;
    let color;
    if (r.code === '97') {
      title = 'Chữ ký không hợp lệ';
      color = '#dc2626';
    } else if (r.code === '01' || r.code === '04') {
      title = 'Giao dịch không hợp lệ';
      color = '#dc2626';
    } else {
      const ok = r.payment?.status === 'SUCCESS';
      title = ok ? 'Thanh toán thành công' : 'Thanh toán không thành công';
      color = ok ? '#16a34a' : '#dc2626';
    }
    res.send(
      page(
        title,
        `<h1>${esc(title)}</h1>
         <div class="row"><span>Mã giao dịch</span><b>${esc(req.query.vnp_TxnRef)}</b></div>
         <div class="row"><span>Số tiền</span><b>${amount.toLocaleString('vi-VN')}đ</b></div>
         <div class="row"><span>Mã phản hồi</span><b>${esc(req.query.vnp_ResponseCode)}</b></div>
         <p class="muted">Bạn có thể quay lại ứng dụng để xem trạng thái đơn.</p>`,
        color
      )
    );
  })
);

// IPN: VNPAY gọi server-to-server (cần URL public, ví dụ qua ngrok). Trả JSON theo chuẩn VNPAY.
router.get(
  '/vnpay/ipn',
  ah(async (req, res) => {
    try {
      const r = await pay.processGatewayResult(req.query, 'ipn');
      res.json({ RspCode: r.code, Message: r.message });
    } catch (e) {
      console.error('[ipn]', e);
      res.json({ RspCode: '99', Message: 'Unknown error' });
    }
  })
);

// Cổng thanh toán GIẢ LẬP — chỉ hoạt động khi chưa cấu hình VNPAY (dùng để demo/kiểm thử)
router.get(
  '/mock-gateway',
  ah(async (req, res) => {
    if (!env.PAYMENT_MOCK) throw notFound();
    if (!pay.verifyReturn(req.query)) return res.status(400).send(page('Sai chữ ký', '<h1>Yêu cầu thanh toán sai chữ ký</h1>', '#dc2626'));
    const base = {
      vnp_TmnCode: req.query.vnp_TmnCode,
      vnp_Amount: req.query.vnp_Amount,
      vnp_BankCode: 'NCB',
      vnp_OrderInfo: req.query.vnp_OrderInfo,
      vnp_PayDate: toVN(new Date()).format('YYYYMMDDHHmmss'),
      vnp_TxnRef: req.query.vnp_TxnRef,
      vnp_TransactionNo: String(Math.floor(10000000 + Math.random() * 89999999)),
      vnp_CardType: 'ATM',
    };
    const mk = (code) => {
      const { query, secureHash } = pay.signParams({ ...base, vnp_ResponseCode: code, vnp_TransactionStatus: code === '00' ? '00' : '02' });
      return `${req.query.vnp_ReturnUrl}?${query}&vnp_SecureHash=${secureHash}`;
    };
    res.send(
      page(
        'Cổng thanh toán thử nghiệm',
        `<h1 style="color:#0369a1">Cổng thanh toán giả lập</h1>
         <div class="row"><span>Đơn hàng</span><b>${esc(req.query.vnp_OrderInfo)}</b></div>
         <div class="row"><span>Số tiền</span><b>${(Number(req.query.vnp_Amount) / 100).toLocaleString('vi-VN')}đ</b></div>
         <a class="btn ok" href="${esc(mk('00'))}">Thanh toán thành công</a>
         <a class="btn fail" href="${esc(mk('24'))}">Hủy giao dịch</a>
         <p class="muted">Trang này thay thế VNPAY khi chưa cấu hình VNPAY_TMN_CODE / VNPAY_HASH_SECRET. Kết quả vẫn được ký HMAC-SHA512 và backend xác minh như VNPAY thật.</p>`,
        '#0369a1'
      )
    );
  })
);

// ---------------------- API cho khách hàng ----------------------
router.use(requireAuth, requireRole('CUSTOMER'));

// KH06 — Tạo URL thanh toán trực tuyến
router.post(
  '/vnpay/create',
  validate(z.object({ bookingId: z.coerce.number().int().positive(), purpose: z.enum(['DEPOSIT', 'FULL']).default('FULL') })),
  ah(async (req, res) => {
    res.json(await pay.createOnlinePayment({ user: req.user, ...req.valid.body, req }));
  })
);

// KH06 — Kiểm tra trạng thái giao dịch
router.get(
  '/:txnRef/status',
  ah(async (req, res) => {
    const p = await prisma.payment.findUnique({ where: { txnRef: req.params.txnRef }, include: { booking: true } });
    if (!p) throw notFound('Không tìm thấy giao dịch');
    if (p.booking.customerId !== req.user.id) throw forbidden();
    res.json({
      txnRef: p.txnRef,
      status: p.status,
      amount: p.amount,
      method: p.method,
      purpose: p.purpose,
      responseCode: p.responseCode,
      gatewayTransactionNo: p.gatewayTransactionNo,
      receiptNo: p.receiptNo,
      paidAt: p.paidAt,
      booking: { id: p.booking.id, code: p.booking.code, status: p.booking.status, paymentStatus: p.booking.paymentStatus, paidAmount: p.booking.paidAmount, total: p.booking.total },
    });
  })
);

// Biên nhận của một giao dịch thành công
router.get(
  '/receipt/:id',
  ah(async (req, res) => {
    const p = await prisma.payment.findUnique({ where: { id: Number(req.params.id) }, include: { booking: { include: { court: { include: { venue: true } } } } } });
    if (!p) throw notFound();
    if (p.booking.customerId !== req.user.id) throw forbidden();
    if (p.status !== 'SUCCESS') throw badRequest('Giao dịch chưa thành công');
    res.json({
      receiptNo: p.receiptNo,
      txnRef: p.txnRef,
      gatewayTransactionNo: p.gatewayTransactionNo,
      method: p.method,
      amount: p.amount,
      paidAt: p.paidAt,
      bookingCode: p.booking.code,
      court: p.booking.court.name,
      venue: p.booking.court.venue.name,
      startAt: p.booking.startAt,
      endAt: p.booking.endAt,
    });
  })
);

module.exports = router;
