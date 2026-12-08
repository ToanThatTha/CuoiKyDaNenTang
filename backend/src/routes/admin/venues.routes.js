const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../../lib/prisma');
const { ah, notFound, badRequest, conflict } = require('../../lib/errors');
const { validate } = require('../../middleware/validate');
const { requirePerm, isAdmin, scopedVenueId, assertVenueAccess, assertCourtAccess } = require('../../middleware/auth');
const { forbidden } = require('../../lib/errors');
const upload = require('../../middleware/upload');
const { audit } = require('../../lib/audit');
const { isValidTime, isValidDate, toVN, timeToMinutes, vnDateTime, vnDayRange } = require('../../lib/time');
const svc = require('../../services/booking.service');

const timeStr = z.string().refine(isValidTime, 'Giờ không hợp lệ (HH:mm)');

const venueSchema = z.object({
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().min(5).max(255),
  district: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
  description: z.string().max(5000).optional().nullable(),
  rules: z.string().max(5000).optional().nullable(),
  images: z.array(z.string()).optional(),
  amenities: z.array(z.string().trim().min(1)).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  openTime: timeStr.optional(),
  closeTime: timeStr.optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

/** Đơn tương lai bị ảnh hưởng khi đổi giờ mở cửa */
async function bookingsOutsideHours(venueId, openTime, closeTime) {
  const future = await prisma.booking.findMany({
    where: { court: { venueId }, status: { in: svc.ACTIVE }, startAt: { gt: new Date() } },
    include: { court: { select: { name: true } }, customer: { select: { fullName: true, phone: true } } },
  });
  const o = timeToMinutes(openTime);
  const c = timeToMinutes(closeTime);
  return future
    .filter((b) => {
      const s = timeToMinutes(toVN(b.startAt).format('HH:mm'));
      return s < o || s + b.durationMinutes > c;
    })
    .map(svc.present);
}

// --------------------------- Cơ sở (QL02, QL09) ---------------------------
router.get(
  '/venues',
  ah(async (req, res) => {
    const venueId = scopedVenueId(req);
    const venues = await prisma.venue.findMany({
      where: venueId ? { id: venueId } : {},
      include: {
        courts: { orderBy: { name: 'asc' } },
        members: { where: { role: 'MANAGER' }, select: { id: true, fullName: true, email: true, phone: true, status: true } },
      },
      orderBy: { id: 'asc' },
    });
    res.json(venues.map(({ members, ...v }) => ({ ...v, managers: members })));
  })
);

router.get(
  '/venues/:id',
  ah(async (req, res) => {
    assertVenueAccess(req, Number(req.params.id));
    const v = await prisma.venue.findUnique({ where: { id: Number(req.params.id) }, include: { courts: { orderBy: { name: 'asc' } } } });
    if (!v) throw notFound();
    res.json(v);
  })
);

router.post(
  '/venues',
  requirePerm('courts.manage'),
  validate(venueSchema),
  ah(async (req, res) => {
    if (!isAdmin(req.user)) throw forbidden('Chỉ quản trị hệ thống được tạo cơ sở mới');
    const d = req.valid.body;
    if (d.openTime && d.closeTime && timeToMinutes(d.openTime) >= timeToMinutes(d.closeTime)) throw badRequest('Giờ mở cửa phải trước giờ đóng cửa');
    const v = await prisma.venue.create({ data: d });
    await audit(req, 'VENUE_CREATE', 'Venue', v.id, { name: v.name });
    res.status(201).json(v);
  })
);

// QL03 — Đổi giờ mở cửa: kiểm tra xung đột trước khi lưu (force=true để vẫn lưu và chỉ báo cáo)
router.put(
  '/venues/:id',
  requirePerm('courts.manage'),
  validate(venueSchema.partial().extend({ force: z.boolean().optional() })),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    assertVenueAccess(req, id);
    const { force, ...d } = req.valid.body;
    if (d.status && !isAdmin(req.user)) delete d.status; // chỉ quản trị hệ thống bật/tắt cả cơ sở
    const v = await prisma.venue.findUnique({ where: { id } });
    if (!v) throw notFound();
    const openTime = d.openTime || v.openTime;
    const closeTime = d.closeTime || v.closeTime;
    if (timeToMinutes(openTime) >= timeToMinutes(closeTime)) throw badRequest('Giờ mở cửa phải trước giờ đóng cửa');
    if (openTime !== v.openTime || closeTime !== v.closeTime) {
      const affected = await bookingsOutsideHours(id, openTime, closeTime);
      if (affected.length && !force) throw conflict(`Có ${affected.length} đơn sắp tới nằm ngoài giờ hoạt động mới`, 'SCHEDULE_CONFLICT', { affected });
    }
    const u = await prisma.venue.update({ where: { id }, data: d });
    await audit(req, 'VENUE_UPDATE', 'Venue', id, d);
    res.json(u);
  })
);

router.post(
  '/venues/:id/images',
  requirePerm('courts.manage'),
  upload.array('files', 10),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    assertVenueAccess(req, id);
    const v = await prisma.venue.findUnique({ where: { id } });
    if (!v) throw notFound();
    const urls = (req.files || []).map((f) => `/uploads/${f.filename}`);
    const u = await prisma.venue.update({ where: { id }, data: { images: [...(v.images || []), ...urls] } });
    res.json(u);
  })
);

// Upload ảnh chung (logo cơ sở, ảnh sân) — trả về URL
router.post(
  '/uploads',
  requirePerm('courts.manage', 'settings.manage'),
  upload.single('file'),
  ah(async (req, res) => {
    if (!req.file) throw badRequest('Chưa chọn ảnh');
    res.json({ url: `/uploads/${req.file.filename}` });
  })
);

// --------------------------- Sân (QL02) ---------------------------
const courtSchema = z.object({
  venueId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(100),
  courtType: z.string().trim().max(60).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  images: z.array(z.string()).optional(),
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']).optional(),
});

router.post(
  '/courts',
  requirePerm('courts.manage'),
  validate(courtSchema.extend({ venueId: z.coerce.number().int().positive().optional() })),
  ah(async (req, res) => {
    const data = { ...req.valid.body, venueId: isAdmin(req.user) ? req.valid.body.venueId : req.user.venueId };
    if (!data.venueId) throw badRequest('Cần chọn cơ sở');
    assertVenueAccess(req, data.venueId);
    const c = await prisma.court.create({ data });
    await audit(req, 'COURT_CREATE', 'Court', c.id, { name: c.name });
    res.status(201).json(c);
  })
);

// Cập nhật sân. Chuyển sang MAINTENANCE/INACTIVE khi còn đơn sắp tới → báo xung đột (force để vẫn lưu)
router.put(
  '/courts/:id',
  requirePerm('courts.manage'),
  validate(courtSchema.partial().extend({ force: z.boolean().optional() })),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const { force, venueId: _ignored, ...d } = req.valid.body; // không cho chuyển sân sang cơ sở khác
    const c = await assertCourtAccess(req, id);
    if (d.status && d.status !== 'ACTIVE' && c.status === 'ACTIVE') {
      const affected = await prisma.booking.findMany({ where: { courtId: id, status: { in: svc.ACTIVE }, endAt: { gt: new Date() } }, include: { court: true, customer: { select: { fullName: true, phone: true } } } });
      if (affected.length && !force) throw conflict(`Sân còn ${affected.length} đơn sắp tới — hãy đổi lịch/hủy các đơn này hoặc xác nhận vẫn lưu`, 'SCHEDULE_CONFLICT', { affected: affected.map(svc.present) });
    }
    const u = await prisma.court.update({ where: { id }, data: d });
    await audit(req, 'COURT_UPDATE', 'Court', id, d);
    res.json(u);
  })
);

// Không xóa cứng sân đã có lịch sử — chỉ cho xóa sân chưa từng được đặt
router.delete(
  '/courts/:id',
  requirePerm('courts.manage'),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    await assertCourtAccess(req, id);
    const used = await prisma.booking.count({ where: { courtId: id } });
    if (used > 0) throw conflict('Sân đã có lịch sử đặt/giao dịch — không thể xóa. Hãy chuyển sang "Ngừng hoạt động".', 'HAS_HISTORY');
    await prisma.$transaction([prisma.priceRule.deleteMany({ where: { courtId: id } }), prisma.courtBlock.deleteMany({ where: { courtId: id } }), prisma.court.delete({ where: { id } })]);
    await audit(req, 'COURT_DELETE', 'Court', id);
    res.json({ ok: true });
  })
);

// --------------------------- Khóa sân (QL03) ---------------------------
router.get(
  '/blocks',
  ah(async (req, res) => {
    const where = {};
    if (req.query.courtId) where.courtId = Number(req.query.courtId);
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.court = { venueId };
    if (isValidDate(req.query.from)) where.endAt = { gt: vnDayRange(req.query.from).start };
    else if (req.query.upcoming !== 'false') where.endAt = { gt: new Date() };
    const items = await prisma.courtBlock.findMany({ where, include: { court: { select: { name: true, venue: { select: { name: true } } } }, createdBy: { select: { fullName: true } } }, orderBy: { startAt: 'asc' } });
    res.json(items);
  })
);

/**
 * Khóa sân theo khoảng thời gian. Kiểm tra xung đột với đơn hiện có:
 *  - mặc định: trả 409 + danh sách đơn bị ảnh hưởng
 *  - conflictAction = 'cancel': hủy các đơn bị ảnh hưởng (thông báo khách) rồi khóa
 */
router.post(
  '/blocks',
  requirePerm('courts.manage'),
  validate(
    z.object({
      courtIds: z.array(z.coerce.number().int().positive()).min(1, 'Chọn ít nhất 1 sân'),
      type: z.enum(['MAINTENANCE', 'EVENT', 'OTHER']).default('MAINTENANCE'),
      startDate: z.string().refine(isValidDate, 'Ngày không hợp lệ'),
      startTime: timeStr,
      endDate: z.string().refine(isValidDate, 'Ngày không hợp lệ'),
      endTime: timeStr,
      reason: z.string().trim().min(2, 'Nhập lý do khóa sân').max(255),
      conflictAction: z.enum(['abort', 'cancel']).default('abort'),
    })
  ),
  ah(async (req, res) => {
    const d = req.valid.body;
    for (const cid of d.courtIds) await assertCourtAccess(req, cid);
    const startAt = vnDateTime(d.startDate, d.startTime).toDate();
    const endAt = vnDateTime(d.endDate, d.endTime).toDate();
    if (endAt <= startAt) throw badRequest('Thời gian kết thúc phải sau thời gian bắt đầu');

    const affected = await prisma.booking.findMany({
      where: { courtId: { in: d.courtIds }, status: { in: svc.ACTIVE }, startAt: { lt: endAt }, endAt: { gt: startAt } },
      include: { court: true, customer: { select: { fullName: true, phone: true } } },
    });
    if (affected.length && d.conflictAction === 'abort') {
      throw conflict(`Có ${affected.length} đơn bị ảnh hưởng trong khoảng thời gian khóa`, 'SCHEDULE_CONFLICT', { affected: affected.map(svc.present) });
    }
    for (const b of affected) {
      await svc.transition(b.id, 'cancel', { actor: req.user, reason: `Sân tạm khóa (${d.reason})` });
    }
    const blocks = [];
    for (const courtId of d.courtIds) {
      blocks.push(await prisma.courtBlock.create({ data: { courtId, type: d.type, startAt, endAt, reason: d.reason, createdById: req.user.id } }));
    }
    await audit(req, 'COURT_BLOCK', 'CourtBlock', blocks.map((b) => b.id).join(','), { ...d, cancelledBookings: affected.map((b) => b.code) });
    res.status(201).json({ blocks, cancelledBookings: affected.map((b) => b.code) });
  })
);

router.delete(
  '/blocks/:id',
  requirePerm('courts.manage'),
  ah(async (req, res) => {
    const block = await prisma.courtBlock.findUnique({ where: { id: Number(req.params.id) } });
    if (!block) throw notFound();
    await assertCourtAccess(req, block.courtId);
    const b = await prisma.courtBlock.delete({ where: { id: block.id } });
    await audit(req, 'COURT_UNBLOCK', 'CourtBlock', b.id);
    res.json({ ok: true });
  })
);

module.exports = router;
