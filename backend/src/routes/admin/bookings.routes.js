const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../../lib/prisma');
const { ah, notFound, badRequest } = require('../../lib/errors');
const { validate } = require('../../middleware/validate');
const { requirePerm, scopedVenueId, assertCourtAccess, assertBookingAccess } = require('../../middleware/auth');
const { audit } = require('../../lib/audit');
const { isValidDate, isValidTime, vnDayRange, todayVN, dayjs } = require('../../lib/time');
const svc = require('../../services/booking.service');
const pay = require('../../services/payment.service');

async function assertPaymentAccess(req, paymentId) {
  const p = await prisma.payment.findUnique({ where: { id: Number(paymentId) } });
  if (!p) throw notFound('Không tìm thấy giao dịch');
  await assertBookingAccess(req, p.bookingId);
}

const paging = (q) => {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(q.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
};

// NV01 — Lịch sân theo ngày / tuần, theo cơ sở hoặc từng sân
router.get(
  '/schedule',
  requirePerm('schedule.view'),
  ah(async (req, res) => {
    const date = isValidDate(req.query.date) ? req.query.date : todayVN();
    const days = req.query.view === 'week' ? 7 : 1;
    const from = req.query.view === 'week' ? dayjs(date).day() === 0 ? dayjs(date).subtract(6, 'day') : dayjs(date).day(1) : dayjs(date);
    const fromStr = from.format('YYYY-MM-DD');
    const toStr = from.add(days - 1, 'day').format('YYYY-MM-DD');
    const { start, end } = vnDayRange(fromStr, toStr);

    const courtWhere = { status: { not: 'INACTIVE' } };
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) courtWhere.venueId = venueId;
    if (req.query.courtId) courtWhere.id = Number(req.query.courtId);
    const courts = await prisma.court.findMany({ where: courtWhere, include: { venue: { select: { id: true, name: true, openTime: true, closeTime: true } } }, orderBy: [{ venueId: 'asc' }, { name: 'asc' }] });
    const ids = courts.map((c) => c.id);

    const statusFilter = req.query.status ? String(req.query.status).split(',') : svc.OCCUPYING;
    const [bookings, blocks] = await Promise.all([
      prisma.booking.findMany({
        where: { courtId: { in: ids }, status: { in: statusFilter }, startAt: { lt: end }, endAt: { gt: start } },
        include: { customer: { select: { id: true, fullName: true, phone: true } } },
        orderBy: { startAt: 'asc' },
      }),
      prisma.courtBlock.findMany({ where: { courtId: { in: ids }, startAt: { lt: end }, endAt: { gt: start } }, orderBy: { startAt: 'asc' } }),
    ]);
    res.json({
      from: fromStr,
      to: toStr,
      courts: courts.map((c) => ({ id: c.id, name: c.name, status: c.status, venueId: c.venueId, venueName: c.venue.name, openTime: c.venue.openTime, closeTime: c.venue.closeTime })),
      bookings: bookings.map((b) => {
        const p = svc.present(b);
        return { id: p.id, code: p.code, courtId: p.courtId, date: p.date, startTime: p.startTime, endTime: p.endTime, status: p.status, statusLabel: p.statusLabel, paymentStatus: p.paymentStatus, customerName: p.customerName, customerPhone: p.customerPhone, total: p.total };
      }),
      blocks,
    });
  })
);

// NV01/KH04 — Lịch trống chi tiết 1 sân (bản admin, có thông tin khách)
router.get(
  '/courts/:courtId/availability',
  requirePerm('schedule.view', 'bookings.create'),
  ah(async (req, res) => {
    if (!isValidDate(req.query.date)) throw badRequest('Ngày không hợp lệ');
    await assertCourtAccess(req, req.params.courtId);
    res.json(await svc.courtAvailability(Number(req.params.courtId), req.query.date, { forAdmin: true }));
  })
);

// NV02 — Tra cứu đơn theo mã, tên, SĐT; lọc theo trạng thái, ngày, sân
router.get(
  '/bookings',
  requirePerm('bookings.view'),
  ah(async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const where = {};
    const q = String(req.query.q || '').trim();
    if (q) {
      where.OR = [{ code: { contains: q } }, { guestName: { contains: q } }, { guestPhone: { contains: q } }, { customer: { fullName: { contains: q } } }, { customer: { phone: { contains: q } } }, { customer: { email: { contains: q } } }];
    }
    if (req.query.status) where.status = { in: String(req.query.status).split(',') };
    if (req.query.paymentStatus) where.paymentStatus = { in: String(req.query.paymentStatus).split(',') };
    if (req.query.courtId) where.courtId = Number(req.query.courtId);
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.court = { venueId };
    if (req.query.customerId) where.customerId = Number(req.query.customerId);
    if (isValidDate(req.query.from) || isValidDate(req.query.to)) {
      const from = isValidDate(req.query.from) ? req.query.from : req.query.to;
      const to = isValidDate(req.query.to) ? req.query.to : req.query.from;
      const { start, end } = vnDayRange(from, to);
      where.startAt = { gte: start, lt: end };
    }
    const sortField = ['startAt', 'createdAt', 'total'].includes(req.query.sort) ? req.query.sort : 'createdAt';
    const [items, total] = await Promise.all([
      prisma.booking.findMany({ where, include: svc.bookingInclude, orderBy: { [sortField]: req.query.order === 'asc' ? 'asc' : 'desc' }, skip, take }),
      prisma.booking.count({ where }),
    ]);
    res.json({ items: items.map(svc.present), total, page, pageSize });
  })
);

router.get(
  '/bookings/:id',
  requirePerm('bookings.view'),
  ah(async (req, res) => {
    await assertBookingAccess(req, req.params.id);
    const b = await prisma.booking.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        ...svc.bookingInclude,
        payments: { orderBy: { createdAt: 'desc' }, include: { collectedBy: { select: { fullName: true } } } },
        logs: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { fullName: true, role: true } } } },
        supportRequests: { orderBy: { createdAt: 'desc' } },
        createdBy: { select: { fullName: true, role: true } },
      },
    });
    if (!b) throw notFound('Không tìm thấy đơn');
    res.json(svc.present(b));
  })
);

// NV02 — Tạo đơn đặt hộ khách tại quầy (khách có tài khoản hoặc khách vãng lai)
router.post(
  '/bookings',
  requirePerm('bookings.create'),
  validate(
    z
      .object({
        courtId: z.coerce.number().int().positive(),
        date: z.string().refine(isValidDate, 'Ngày không hợp lệ'),
        startTime: z.string().refine(isValidTime, 'Giờ không hợp lệ'),
        durationMinutes: z.coerce.number().int().positive(),
        customerId: z.coerce.number().int().positive().optional(),
        guestName: z.string().trim().min(2).max(120).optional(),
        guestPhone: z.string().trim().min(8).max(20).optional(),
        note: z.string().trim().max(500).optional(),
        promoCode: z.string().trim().optional(),
      })
      .refine((d) => d.customerId || (d.guestName && d.guestPhone), { message: 'Chọn khách hàng hoặc nhập tên + SĐT khách vãng lai', path: ['guestName'] })
  ),
  ah(async (req, res) => {
    await assertCourtAccess(req, req.valid.body.courtId);
    const b = await svc.createBooking({ ...req.valid.body, actor: req.user, paymentMethod: 'CASH', source: 'COUNTER' });
    await audit(req, 'BOOKING_CREATE_COUNTER', 'Booking', b.id, { code: b.code });
    res.status(201).json(b);
  })
);

// Báo giá cho đơn tại quầy
router.post(
  '/bookings/quote',
  requirePerm('bookings.create', 'bookings.manage'),
  ah(async (req, res) => {
    const { courtId, date, startTime, durationMinutes, promoCode, customerId } = req.body || {};
    if (!isValidDate(date) || !isValidTime(startTime)) throw badRequest('Ngày/giờ không hợp lệ');
    await assertCourtAccess(req, courtId);
    const q = await svc.buildQuote({ courtId: Number(courtId), date, startTime, durationMinutes: Number(durationMinutes), promoCode, userId: customerId ? Number(customerId) : undefined, source: 'COUNTER' });
    res.json({ available: q.available, reason: q.clashReason, ...q.quote });
  })
);

// NV02 — Chuyển trạng thái: confirm | reject | check-in | start | complete | cancel
const ACTIONS = { confirm: 'confirm', reject: 'reject', 'check-in': 'checkIn', start: 'start', complete: 'complete', cancel: 'cancel' };
router.post(
  '/bookings/:id/:action(confirm|reject|check-in|start|complete|cancel)',
  requirePerm('bookings.manage'),
  ah(async (req, res) => {
    const action = ACTIONS[req.params.action];
    await assertBookingAccess(req, req.params.id);
    const reason = req.body?.reason;
    const r = await svc.transition(Number(req.params.id), action, { actor: req.user, reason });
    await audit(req, `BOOKING_${action.toUpperCase()}`, 'Booking', req.params.id, { reason, code: r.booking.code });
    res.json(r.booking);
  })
);

// NV02/QL03 — Điều chỉnh (đổi lịch) đơn
router.post(
  '/bookings/:id/reschedule',
  requirePerm('bookings.manage'),
  validate(
    z.object({
      courtId: z.coerce.number().int().positive().optional(),
      date: z.string().refine(isValidDate, 'Ngày không hợp lệ'),
      startTime: z.string().refine(isValidTime, 'Giờ không hợp lệ'),
      durationMinutes: z.coerce.number().int().positive(),
      reason: z.string().trim().min(3, 'Vui lòng nhập lý do'),
      keepPrice: z.boolean().optional(),
    })
  ),
  ah(async (req, res) => {
    await assertBookingAccess(req, req.params.id);
    if (req.valid.body.courtId) await assertCourtAccess(req, req.valid.body.courtId);
    const b = await svc.reschedule(Number(req.params.id), { ...req.valid.body, actor: req.user });
    await audit(req, 'BOOKING_RESCHEDULE', 'Booking', b.id, req.valid.body);
    res.json(b);
  })
);

// Ghi nhận đã hoàn tiền (quản lý) cho đơn hủy/từ chối đã thanh toán
router.post(
  '/bookings/:id/refund',
  requirePerm('payments.manage'),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    await assertBookingAccess(req, id);
    const note = String(req.body?.note || '').trim();
    if (!note) throw badRequest('Vui lòng nhập ghi chú hoàn tiền');
    const b = await prisma.booking.findUnique({ where: { id } });
    if (!b) throw notFound();
    if (!['CANCELLED', 'REJECTED'].includes(b.status) || b.paidAmount <= 0) throw badRequest('Chỉ hoàn tiền cho đơn đã hủy/từ chối và đã thanh toán');
    const u = await prisma.booking.update({ where: { id }, data: { paymentStatus: 'REFUNDED' } });
    await prisma.bookingLog.create({ data: { bookingId: id, action: 'REFUND', actorId: req.user.id, reason: note, detail: { amount: b.paidAmount } } });
    await audit(req, 'BOOKING_REFUND', 'Booking', id, { amount: b.paidAmount, note });
    res.json(u);
  })
);

// ---------------------------- Thanh toán ----------------------------

// NV03/QL05 — Danh sách giao dịch, đối chiếu với đơn
router.get(
  '/payments',
  requirePerm('payments.view'),
  ah(async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const where = {};
    if (req.query.status) where.status = { in: String(req.query.status).split(',') };
    if (req.query.method) where.method = { in: String(req.query.method).split(',') };
    if (req.query.bookingId) where.bookingId = Number(req.query.bookingId);
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.booking = { court: { venueId } };
    const q = String(req.query.q || '').trim();
    if (q) where.OR = [{ txnRef: { contains: q } }, { receiptNo: { contains: q } }, { gatewayTransactionNo: { contains: q } }, { booking: { code: { contains: q } } }];
    if (isValidDate(req.query.from) && isValidDate(req.query.to)) {
      const { start, end } = vnDayRange(req.query.from, req.query.to);
      where.createdAt = { gte: start, lt: end };
    }
    const [items, total, sum] = await Promise.all([
      prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          booking: { select: { id: true, code: true, total: true, paidAmount: true, deposit: true, paymentStatus: true, status: true, guestName: true, customer: { select: { fullName: true, phone: true } } } },
          collectedBy: { select: { fullName: true } },
        },
      }),
      prisma.payment.count({ where }),
      prisma.payment.aggregate({ where: { ...where, status: 'SUCCESS' }, _sum: { amount: true } }),
    ]);
    res.json({ items: items.map(({ rawResponse, ...p }) => p), total, page, pageSize, successAmount: sum._sum.amount || 0 });
  })
);

router.get(
  '/payments/:id',
  requirePerm('payments.view'),
  ah(async (req, res) => {
    const p = await prisma.payment.findUnique({ where: { id: Number(req.params.id) }, include: { booking: true, collectedBy: { select: { fullName: true } } } });
    if (!p) throw notFound();
    await assertBookingAccess(req, p.bookingId);
    res.json(p);
  })
);

// NV03 — Ghi nhận thanh toán tại quầy
router.post(
  '/bookings/:id/payments',
  requirePerm('payments.collect'),
  validate(z.object({ amount: z.coerce.number().int().positive('Số tiền phải > 0'), method: z.enum(['CASH', 'BANK_TRANSFER']).default('CASH'), note: z.string().trim().max(255).optional() })),
  ah(async (req, res) => {
    await assertBookingAccess(req, req.params.id);
    const r = await pay.recordCounterPayment({ actor: req.user, bookingId: Number(req.params.id), ...req.valid.body });
    await audit(req, 'PAYMENT_COLLECT', 'Payment', r.payment.id, { bookingId: r.booking.id, amount: r.payment.amount, method: r.payment.method });
    res.status(201).json(r);
  })
);

// NV03 — Kiểm tra trạng thái giao dịch trực tuyến trên cổng (querydr)
router.post(
  '/payments/:id/query',
  requirePerm('payments.view'),
  ah(async (req, res) => {
    await assertPaymentAccess(req, req.params.id);
    res.json(await pay.queryGateway(Number(req.params.id), req));
  })
);

// Hủy phiếu thu tại quầy nhập sai (không áp dụng giao dịch online đã xác minh)
router.post(
  '/payments/:id/void',
  requirePerm('payments.manage'),
  ah(async (req, res) => {
    await assertPaymentAccess(req, req.params.id);
    const p = await pay.voidCounterPayment({ actor: req.user, paymentId: Number(req.params.id), reason: req.body?.reason });
    await audit(req, 'PAYMENT_VOID', 'Payment', p.id, { reason: req.body?.reason });
    res.json(p);
  })
);

module.exports = router;
