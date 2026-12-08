const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../../lib/prisma');
const { ah, notFound, badRequest, forbidden } = require('../../lib/errors');
const { validate } = require('../../middleware/validate');
const { requirePerm, hasPerm, isAdmin, scopedVenueId, assertVenueAccess, assertBookingAccess } = require('../../middleware/auth');
const { audit } = require('../../lib/audit');
const { notify } = require('../../lib/notify');
const { isValidDate, isValidTime, vnDateTime, toVN } = require('../../lib/time');
const svc = require('../../services/booking.service');

const paging = (q) => {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(q.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
};

const customerSelect = { id: true, fullName: true, email: true, phone: true, status: true, statusReason: true, avatarUrl: true, createdAt: true, lastLoginAt: true };

// NV04/QL08 — Tra cứu khách hàng
// - Quản trị hệ thống: mọi khách hàng
// - Quản lý/nhân viên: mặc định chỉ khách đã từng đặt tại cơ sở mình; khi tìm theo tên/SĐT/email
//   (>= 3 ký tự) thì tra cứu được mọi khách để đặt hộ tại quầy
router.get(
  '/customers',
  requirePerm('customers.view'),
  ah(async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const venueId = scopedVenueId(req, req.query.venueId);
    const where = { role: 'CUSTOMER' };
    const q = String(req.query.q || '').trim();
    if (q) where.OR = [{ fullName: { contains: q } }, { phone: { contains: q } }, { email: { contains: q } }];
    if (venueId && q.length < 3) where.bookings = { some: { court: { venueId } } };
    if (req.query.status) {
      if (venueId) {
        where.venueStatuses = req.query.status === 'ACTIVE' ? { none: { venueId } } : { some: { venueId, status: req.query.status } };
      } else {
        where.status = req.query.status;
      }
    }
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          ...customerSelect,
          _count: { select: { bookings: venueId ? { where: { court: { venueId } } } : true } },
          venueStatuses: venueId ? { where: { venueId } } : false,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.user.count({ where }),
    ]);
    res.json({
      items: items.map(({ venueStatuses, ...u }) => ({ ...u, venueStatus: venueStatuses?.[0] ?? null })),
      total,
      page,
      pageSize,
    });
  })
);

// Chi tiết khách: lịch sử đặt sân, thanh toán, yêu cầu/vi phạm (chỉ phần thuộc cơ sở của người xem)
router.get(
  '/customers/:id',
  requirePerm('customers.view'),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const venueId = scopedVenueId(req, req.query.venueId);
    const user = await prisma.user.findFirst({ where: { id, role: 'CUSTOMER' }, select: customerSelect });
    if (!user) throw notFound('Không tìm thấy khách hàng');
    const bookingWhere = { customerId: id, ...(venueId ? { court: { venueId } } : {}) };
    const [bookings, payments, requests, stats, venueStatus] = await Promise.all([
      prisma.booking.findMany({ where: bookingWhere, include: { court: { include: { venue: { select: { name: true } } } } }, orderBy: { startAt: 'desc' }, take: 100 }),
      prisma.payment.findMany({ where: { booking: bookingWhere }, include: { booking: { select: { code: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.supportRequest.findMany({
        where: { customerId: id, ...(venueId ? { venueId } : {}) },
        orderBy: { createdAt: 'desc' },
        include: { booking: { select: { code: true } }, handledBy: { select: { fullName: true } } },
      }),
      prisma.booking.groupBy({ by: ['status'], where: bookingWhere, _count: { _all: true } }),
      venueId ? prisma.customerVenueStatus.findUnique({ where: { userId_venueId: { userId: id, venueId } } }) : null,
    ]);
    const paid = payments.filter((p) => p.status === 'SUCCESS').reduce((s, p) => s + p.amount, 0);
    res.json({
      ...user,
      venueStatus,
      bookings: bookings.map(svc.present),
      payments: payments.map(({ rawResponse, ...p }) => p),
      requests,
      stats: { byStatus: Object.fromEntries(stats.map((s) => [s.status, s._count._all])), totalPaid: paid },
    });
  })
);

// QL08 — Khóa / hạn chế / mở khóa tài khoản theo chính sách
//  - Quản lý cơ sở: chỉ khóa/hạn chế khách TẠI CƠ SỞ CỦA MÌNH (khách vẫn đặt được ở cơ sở khác)
//  - Quản trị hệ thống: khóa/hạn chế tài khoản trên toàn hệ thống
router.patch(
  '/customers/:id/status',
  requirePerm('customers.manage'),
  validate(z.object({ status: z.enum(['ACTIVE', 'RESTRICTED', 'LOCKED']), reason: z.string().trim().max(255).optional() })),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const { status, reason } = req.valid.body;
    if (status !== 'ACTIVE' && !reason) throw badRequest('Vui lòng nhập lý do', 'REASON_REQUIRED');
    const u = await prisma.user.findFirst({ where: { id, role: 'CUSTOMER' } });
    if (!u) throw notFound();

    if (!isAdmin(req.user)) {
      const venueId = req.user.venueId;
      const key = { userId_venueId: { userId: id, venueId } };
      const before = await prisma.customerVenueStatus.findUnique({ where: key });
      let venueStatus = null;
      if (status === 'ACTIVE') {
        if (before) await prisma.customerVenueStatus.delete({ where: key });
      } else {
        venueStatus = await prisma.customerVenueStatus.upsert({
          where: key,
          create: { userId: id, venueId, status, reason, updatedById: req.user.id },
          update: { status, reason, updatedById: req.user.id },
        });
      }
      await audit(req, 'CUSTOMER_VENUE_STATUS', 'User', id, { from: before?.status ?? 'ACTIVE', to: status, reason });
      const venueName = req.user.venue?.name || 'cơ sở';
      await notify(id, {
        type: 'ACCOUNT',
        venueId,
        title: `Cập nhật trạng thái tại ${venueName}`,
        body: status === 'ACTIVE' ? `Bạn đã có thể đặt sân bình thường tại ${venueName}.` : `Tài khoản bị ${status === 'LOCKED' ? 'khóa đặt sân' : 'hạn chế'} tại ${venueName}: ${reason}`,
      });
      const fresh = await prisma.user.findUnique({ where: { id }, select: customerSelect });
      return res.json({ ...fresh, venueStatus });
    }

    const updated = await prisma.user.update({ where: { id }, data: { status, statusReason: status === 'ACTIVE' ? null : reason }, select: customerSelect });
    if (status === 'LOCKED') await prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req, 'CUSTOMER_STATUS', 'User', id, { from: u.status, to: status, reason });
    await notify(id, { type: 'ACCOUNT', title: 'Cập nhật trạng thái tài khoản', body: status === 'ACTIVE' ? 'Tài khoản của bạn đã được mở lại đầy đủ.' : `Tài khoản bị ${status === 'LOCKED' ? 'khóa' : 'hạn chế'}: ${reason}` });
    res.json(updated);
  })
);

// ----------------------- Yêu cầu hỗ trợ / vi phạm -----------------------

router.get(
  '/support-requests',
  requirePerm('support.handle', 'support.approve'),
  ah(async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const where = {};
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.venueId = venueId;
    if (req.query.status) where.status = { in: String(req.query.status).split(',') };
    if (req.query.type) where.type = req.query.type;
    const [items, total] = await Promise.all([
      prisma.supportRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          booking: { include: { court: { select: { name: true } } } },
          customer: { select: { id: true, fullName: true, phone: true } },
          handledBy: { select: { fullName: true } },
        },
      }),
      prisma.supportRequest.count({ where }),
    ]);
    res.json({ items: items.map((r) => ({ ...r, booking: r.booking ? svc.present(r.booking) : null })), total, page, pageSize });
  })
);

// NV04 — Nhân viên ghi nhận yêu cầu đổi/hủy lịch hoặc vi phạm (QL08)
router.post(
  '/support-requests',
  requirePerm('support.handle'),
  validate(
    z.object({
      type: z.enum(['RESCHEDULE', 'CANCEL', 'VIOLATION', 'OTHER']),
      bookingId: z.coerce.number().int().positive().optional(),
      customerId: z.coerce.number().int().positive().optional(),
      content: z.string().trim().min(3).max(1000),
      requestedDate: z.string().refine(isValidDate).optional(),
      requestedStartTime: z.string().refine(isValidTime).optional(),
      requestedDuration: z.coerce.number().int().positive().optional(),
      requestedCourtId: z.coerce.number().int().positive().optional(),
      escalate: z.boolean().optional(),
      venueId: z.coerce.number().int().positive().optional(), // chỉ quản trị hệ thống dùng khi không có đơn
    })
  ),
  ah(async (req, res) => {
    const d = req.valid.body;
    let customerId = d.customerId;
    let venueId = isAdmin(req.user) ? d.venueId : req.user.venueId;
    if (d.bookingId) {
      const b = await assertBookingAccess(req, d.bookingId);
      customerId = customerId || b.customerId || undefined;
      venueId = b.court.venueId;
    }
    if (!venueId) throw badRequest('Cần chọn đơn hoặc cơ sở');
    if (['RESCHEDULE', 'CANCEL'].includes(d.type) && !d.bookingId) throw badRequest('Cần chọn đơn đặt sân');
    const sr = await prisma.supportRequest.create({
      data: {
        type: d.type,
        status: d.escalate ? 'ESCALATED' : 'OPEN',
        bookingId: d.bookingId ?? null,
        venueId,
        customerId: customerId ?? null,
        content: d.content,
        requestedStartAt: d.requestedDate && d.requestedStartTime ? vnDateTime(d.requestedDate, d.requestedStartTime).toDate() : null,
        requestedDuration: d.requestedDuration ?? null,
        requestedCourtId: d.requestedCourtId ?? null,
        handledById: req.user.id,
      },
    });
    await audit(req, 'SUPPORT_CREATE', 'SupportRequest', sr.id, { type: d.type });
    res.status(201).json(sr);
  })
);

async function loadRequest(req, id) {
  const r = await prisma.supportRequest.findUnique({ where: { id }, include: { booking: true } });
  if (!r) throw notFound('Không tìm thấy yêu cầu');
  assertVenueAccess(req, r.venueId);
  return r;
}

// NV04 — Chuyển quản lý phê duyệt
router.post(
  '/support-requests/:id/escalate',
  requirePerm('support.handle'),
  ah(async (req, res) => {
    const r = await loadRequest(req, Number(req.params.id));
    if (r.status !== 'OPEN') throw badRequest('Chỉ chuyển được yêu cầu đang mở');
    const u = await prisma.supportRequest.update({ where: { id: r.id }, data: { status: 'ESCALATED', handledById: req.user.id, resolutionNote: req.body?.note || r.resolutionNote } });
    await audit(req, 'SUPPORT_ESCALATE', 'SupportRequest', r.id);
    res.json(u);
  })
);

// Đóng yêu cầu không cần phê duyệt (VD: đã tư vấn, ghi nhận vi phạm)
router.post(
  '/support-requests/:id/resolve',
  requirePerm('support.handle', 'support.approve'),
  ah(async (req, res) => {
    const r = await loadRequest(req, Number(req.params.id));
    if (!['OPEN', 'ESCALATED'].includes(r.status)) throw badRequest('Yêu cầu đã được xử lý');
    if (['RESCHEDULE', 'CANCEL'].includes(r.type) && r.booking && svc.ACTIVE.includes(r.booking.status) && !hasPerm(req.user, 'support.approve')) {
      throw forbidden('Yêu cầu đổi/hủy lịch cần quản lý phê duyệt — hãy chuyển quản lý');
    }
    const u = await prisma.supportRequest.update({ where: { id: r.id }, data: { status: 'RESOLVED', handledById: req.user.id, resolutionNote: req.body?.note || null } });
    await audit(req, 'SUPPORT_RESOLVE', 'SupportRequest', r.id, { note: req.body?.note });
    res.json(u);
  })
);

// Quản lý phê duyệt: thực hiện hủy / đổi lịch tương ứng
router.post(
  '/support-requests/:id/approve',
  requirePerm('support.approve'),
  ah(async (req, res) => {
    const r = await loadRequest(req, Number(req.params.id));
    if (!['OPEN', 'ESCALATED'].includes(r.status)) throw badRequest('Yêu cầu đã được xử lý');
    const note = String(req.body?.note || '').trim() || 'Đã phê duyệt';
    let booking = null;
    if (r.type === 'CANCEL' && r.booking) {
      booking = (await svc.transition(r.booking.id, 'cancel', { actor: req.user, reason: `Phê duyệt yêu cầu hủy: ${r.content}` })).booking;
    } else if (r.type === 'RESCHEDULE' && r.booking) {
      const startAt = req.body?.date && req.body?.startTime ? null : r.requestedStartAt;
      const date = req.body?.date || (startAt && toVN(startAt).format('YYYY-MM-DD'));
      const startTime = req.body?.startTime || (startAt && toVN(startAt).format('HH:mm'));
      if (!date || !startTime) throw badRequest('Cần chọn ngày/giờ mới để đổi lịch');
      booking = await svc.reschedule(r.booking.id, {
        actor: req.user,
        courtId: Number(req.body?.courtId) || r.requestedCourtId || r.booking.courtId,
        date,
        startTime,
        durationMinutes: Number(req.body?.durationMinutes) || r.requestedDuration || r.booking.durationMinutes,
        reason: `Phê duyệt yêu cầu đổi lịch: ${r.content}`,
      });
    }
    const u = await prisma.supportRequest.update({ where: { id: r.id }, data: { status: 'APPROVED', handledById: req.user.id, resolutionNote: note } });
    await audit(req, 'SUPPORT_APPROVE', 'SupportRequest', r.id, { note });
    res.json({ request: u, booking });
  })
);

router.post(
  '/support-requests/:id/reject',
  requirePerm('support.approve'),
  ah(async (req, res) => {
    const r = await loadRequest(req, Number(req.params.id));
    if (!['OPEN', 'ESCALATED'].includes(r.status)) throw badRequest('Yêu cầu đã được xử lý');
    const note = String(req.body?.note || '').trim();
    if (!note) throw badRequest('Vui lòng nhập lý do từ chối');
    const u = await prisma.supportRequest.update({ where: { id: r.id }, data: { status: 'REJECTED', handledById: req.user.id, resolutionNote: note } });
    if (r.customerId) {
      await notify(r.customerId, { type: 'REQUEST_REJECTED', bookingId: r.bookingId, title: 'Yêu cầu của bạn không được chấp nhận', body: `${r.booking ? `Đơn ${r.booking.code}: ` : ''}${note}` });
    }
    await audit(req, 'SUPPORT_REJECT', 'SupportRequest', r.id, { note });
    res.json(u);
  })
);

module.exports = router;
