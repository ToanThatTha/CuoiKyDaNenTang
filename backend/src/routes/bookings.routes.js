const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../lib/prisma');
const settings = require('../lib/settings');
const { ah, notFound, forbidden, badRequest } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { isValidDate, isValidTime, dayjs, vnDateTime } = require('../lib/time');
const svc = require('../services/booking.service');

const slotSchema = {
  courtId: z.coerce.number().int().positive(),
  date: z.string().refine(isValidDate, 'Ngày không hợp lệ (YYYY-MM-DD)'),
  startTime: z.string().refine(isValidTime, 'Giờ không hợp lệ (HH:mm)'),
  durationMinutes: z.coerce.number().int().positive(),
};

router.use(requireAuth, requireRole('CUSTOMER'));

// KH04/KH05 — Báo giá & kiểm tra lại tình trạng sân trước khi tạo đơn
router.post(
  '/quote',
  validate(z.object({ ...slotSchema, promoCode: z.string().trim().optional() })),
  ah(async (req, res) => {
    const q = await svc.buildQuote({ ...req.valid.body, userId: req.user.id, source: 'APP' });
    res.json({ available: q.available, reason: q.clashReason, ...q.quote });
  })
);

// KH05 — Tạo đơn đặt sân
router.post(
  '/',
  validate(
    z.object({
      ...slotSchema,
      promoCode: z.string().trim().optional(),
      note: z.string().trim().max(500).optional(),
      paymentMethod: z.enum(['CASH', 'VNPAY']).default('CASH'),
    })
  ),
  ah(async (req, res) => {
    const booking = await svc.createBooking({ ...req.valid.body, actor: req.user, customerId: req.user.id, source: 'APP' });
    res.status(201).json(booking);
  })
);

// KH07 — Lịch sử: upcoming | history | all
router.get(
  '/my',
  ah(async (req, res) => {
    const type = req.query.type || 'all';
    const now = new Date();
    const where = { customerId: req.user.id };
    if (type === 'upcoming') Object.assign(where, { endAt: { gt: now }, status: { in: svc.ACTIVE } });
    if (type === 'history') where.OR = [{ endAt: { lte: now } }, { status: { in: ['COMPLETED', 'CANCELLED', 'REJECTED'] } }];
    const items = await prisma.booking.findMany({
      where,
      include: svc.bookingInclude,
      orderBy: { startAt: type === 'upcoming' ? 'asc' : 'desc' },
      take: 100,
    });
    res.json({ items: items.map(svc.present) });
  })
);

async function ownBooking(req) {
  const b = await prisma.booking.findUnique({ where: { id: Number(req.params.id) }, include: { ...svc.bookingInclude, logs: { orderBy: { createdAt: 'asc' } } } });
  if (!b) throw notFound('Không tìm thấy đơn');
  if (b.customerId !== req.user.id) throw forbidden();
  return b;
}

router.get(
  '/my/:id',
  ah(async (req, res) => {
    const b = await ownBooking(req);
    const cfg = await settings.get('booking', b.court.venueId);
    const p = svc.present(b);
    p.canCancel = ['PENDING', 'CONFIRMED'].includes(b.status) && b.paidAmount === 0 && dayjs(b.startAt).diff(dayjs(), 'minute') >= cfg.cancelBeforeMinutes;
    p.canPay = ['PENDING', 'CONFIRMED'].includes(b.status) && b.paidAmount < b.total;
    p.canReview = b.status === 'COMPLETED' && !b.review;
    p.logs = b.logs.map((l) => ({ action: l.action, toStatus: l.toStatus, reason: l.reason, createdAt: l.createdAt }));
    res.json(p);
  })
);

// Khách tự hủy (chưa thanh toán, trước giờ chơi tối thiểu X phút)
router.post(
  '/my/:id/cancel',
  validate(z.object({ reason: z.string().trim().min(3, 'Vui lòng nhập lý do hủy').max(255) })),
  ah(async (req, res) => {
    const b = await ownBooking(req);
    const cfg = await settings.get('booking', b.court.venueId);
    if (!['PENDING', 'CONFIRMED'].includes(b.status)) throw badRequest('Đơn không thể hủy ở trạng thái hiện tại');
    if (b.paidAmount > 0) throw badRequest('Đơn đã thanh toán — vui lòng gửi yêu cầu hủy để quản lý phê duyệt', 'NEED_APPROVAL');
    if (dayjs(b.startAt).diff(dayjs(), 'minute') < cfg.cancelBeforeMinutes) throw badRequest(`Chỉ được tự hủy trước giờ chơi ít nhất ${cfg.cancelBeforeMinutes} phút`, 'TOO_LATE_TO_CANCEL');
    const r = await svc.transition(b.id, 'cancel', { actor: req.user, reason: `Khách hủy: ${req.valid.body.reason}` });
    res.json(r.booking);
  })
);

// Gửi yêu cầu đổi lịch / hủy lịch (nhân viên tiếp nhận, quản lý phê duyệt)
router.post(
  '/my/:id/requests',
  validate(
    z.object({
      type: z.enum(['RESCHEDULE', 'CANCEL']),
      content: z.string().trim().min(3).max(1000),
      requestedDate: z.string().refine(isValidDate).optional(),
      requestedStartTime: z.string().refine(isValidTime).optional(),
      requestedDuration: z.coerce.number().int().positive().optional(),
      requestedCourtId: z.coerce.number().int().positive().optional(),
    })
  ),
  ah(async (req, res) => {
    const b = await ownBooking(req);
    if (!svc.ACTIVE.includes(b.status)) throw badRequest('Đơn không còn hiệu lực');
    const d = req.valid.body;
    const open = await prisma.supportRequest.findFirst({ where: { bookingId: b.id, status: { in: ['OPEN', 'ESCALATED'] } } });
    if (open) throw badRequest('Đơn đã có yêu cầu đang chờ xử lý', 'REQUEST_EXISTS');
    const sr = await prisma.supportRequest.create({
      data: {
        type: d.type,
        bookingId: b.id,
        venueId: b.court.venueId,
        customerId: req.user.id,
        content: d.content,
        requestedStartAt: d.type === 'RESCHEDULE' && d.requestedDate && d.requestedStartTime ? vnDateTime(d.requestedDate, d.requestedStartTime).toDate() : null,
        requestedDuration: d.requestedDuration ?? null,
        requestedCourtId: d.requestedCourtId ?? null,
      },
    });
    await prisma.bookingLog.create({ data: { bookingId: b.id, action: `REQUEST_${d.type}`, actorId: req.user.id, reason: d.content } });
    res.status(201).json(sr);
  })
);

router.get(
  '/my/:id/requests',
  ah(async (req, res) => {
    const b = await ownBooking(req);
    res.json(await prisma.supportRequest.findMany({ where: { bookingId: b.id }, orderBy: { createdAt: 'desc' } }));
  })
);

module.exports = router;
