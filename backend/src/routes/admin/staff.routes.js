const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const prisma = require('../../lib/prisma');
const settings = require('../../lib/settings');
const { ah, notFound, badRequest, conflict, forbidden } = require('../../lib/errors');
const { validate } = require('../../middleware/validate');
const { requirePerm, isAdmin, scopedVenueId, assertVenueAccess } = require('../../middleware/auth');
const { audit } = require('../../lib/audit');
const { PERMISSIONS, ALL_PERMISSIONS } = require('../../lib/permissions');
const { isValidDate, vnDayRange } = require('../../lib/time');

const staffSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  statusReason: true,
  permissions: true,
  lastLoginAt: true,
  createdAt: true,
  venueId: true,
  venue: { select: { id: true, name: true } },
};
const permArray = z.array(z.enum(ALL_PERMISSIONS));

router.get(
  '/permissions',
  ah(async (req, res) => res.json({ permissions: PERMISSIONS, rolePermissions: await settings.get('rolePermissions', isAdmin(req.user) ? undefined : req.user.venueId) }))
);

// --------------------------- Nhân viên (QL07) ---------------------------
// - Quản trị hệ thống: thấy mọi tài khoản nội bộ, tạo quản lý cho từng cơ sở (mỗi cơ sở 1 quản lý)
// - Quản lý cơ sở: chỉ thấy/tạo/sửa/khóa NHÂN VIÊN của cơ sở mình
const ROLES_INTERNAL = ['STAFF', 'MANAGER', 'ADMIN'];

async function assertSingleManager(venueId, exceptUserId) {
  const other = await prisma.user.findFirst({ where: { role: 'MANAGER', venueId, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) } });
  if (other) throw conflict(`Cơ sở này đã có quản lý: ${other.fullName} (${other.email})`, 'VENUE_HAS_MANAGER');
}

/** Người thao tác có được quản lý tài khoản này không */
function assertCanManage(req, target) {
  if (isAdmin(req.user)) return;
  if (target.role !== 'STAFF' || target.venueId !== req.user.venueId) throw forbidden('Bạn chỉ quản lý được nhân viên của cơ sở mình', 'OTHER_VENUE');
}

router.get(
  '/staff',
  requirePerm('staff.manage'),
  ah(async (req, res) => {
    const q = String(req.query.q || '').trim();
    const venueId = scopedVenueId(req, req.query.venueId);
    const where = { role: { in: isAdmin(req.user) ? ROLES_INTERNAL : ['STAFF', 'MANAGER'] } };
    if (venueId) where.venueId = venueId;
    if (q) where.OR = [{ fullName: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }];
    res.json(await prisma.user.findMany({ where, select: staffSelect, orderBy: [{ venueId: 'asc' }, { createdAt: 'asc' }] }));
  })
);

router.post(
  '/staff',
  requirePerm('staff.manage'),
  validate(
    z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
      phone: z.string().trim().min(9).max(20).optional().nullable(),
      password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự'),
      role: z.enum(['STAFF', 'MANAGER', 'ADMIN']).default('STAFF'),
      venueId: z.coerce.number().int().positive().nullable().optional(),
      permissions: permArray.nullable().optional(), // null = dùng quyền mặc định của vai trò
    })
  ),
  ah(async (req, res) => {
    const d = req.valid.body;
    let role = d.role;
    let venueId = d.venueId ?? null;
    if (!isAdmin(req.user)) {
      // Quản lý chỉ tạo nhân viên cho cơ sở của mình
      role = 'STAFF';
      venueId = req.user.venueId;
    } else if (role === 'ADMIN') {
      venueId = null;
    } else {
      if (!venueId) throw badRequest('Cần chọn cơ sở cho tài khoản quản lý/nhân viên');
      if (!(await prisma.venue.findUnique({ where: { id: venueId } }))) throw notFound('Không tìm thấy cơ sở');
      if (role === 'MANAGER') await assertSingleManager(venueId);
    }
    if (await prisma.user.findUnique({ where: { email: d.email } })) throw conflict('Email đã được sử dụng', 'EMAIL_EXISTS');
    if (d.phone && (await prisma.user.findUnique({ where: { phone: d.phone } }))) throw conflict('Số điện thoại đã được sử dụng', 'PHONE_EXISTS');
    const u = await prisma.user.create({
      data: {
        fullName: d.fullName,
        email: d.email,
        phone: d.phone || null,
        role,
        venueId,
        permissions: role === 'STAFF' ? d.permissions ?? undefined : undefined,
        passwordHash: await bcrypt.hash(d.password, 10),
      },
      select: staffSelect,
    });
    await audit(req, 'STAFF_CREATE', 'User', u.id, { email: u.email, role: u.role, venueId }, venueId);
    res.status(201).json(u);
  })
);

router.put(
  '/staff/:id',
  requirePerm('staff.manage'),
  validate(
    z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().min(9).max(20).nullable().optional(),
      role: z.enum(['STAFF', 'MANAGER', 'ADMIN']).optional(),
      venueId: z.coerce.number().int().positive().nullable().optional(),
      permissions: permArray.nullable().optional(),
      password: z.string().min(6).optional(),
    })
  ),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const cur = await prisma.user.findFirst({ where: { id, role: { in: ROLES_INTERNAL } } });
    if (!cur) throw notFound();
    assertCanManage(req, cur);
    const d = { ...req.valid.body };
    if (!isAdmin(req.user)) {
      delete d.role;
      delete d.venueId;
    } else {
      if (id === req.user.id && d.role && d.role !== cur.role) throw badRequest('Không thể tự đổi vai trò của chính mình');
      const role = d.role ?? cur.role;
      const venueId = role === 'ADMIN' ? null : d.venueId !== undefined ? d.venueId : cur.venueId;
      if (role !== 'ADMIN' && !venueId) throw badRequest('Cần chọn cơ sở cho tài khoản quản lý/nhân viên');
      if (role === 'MANAGER') await assertSingleManager(venueId, id);
      d.venueId = venueId;
    }
    const role = d.role ?? cur.role;
    if (role !== 'STAFF') delete d.permissions;
    if (d.password) {
      d.passwordHash = await bcrypt.hash(d.password, 10);
      delete d.password;
    }
    if (d.permissions === null) d.permissions = require('@prisma/client').Prisma.DbNull;
    const u = await prisma.user.update({ where: { id }, data: d, select: staffSelect });
    await audit(req, 'STAFF_UPDATE', 'User', id, { ...req.valid.body, password: req.valid.body.password ? '***' : undefined }, u.venueId);
    res.json(u);
  })
);

router.patch(
  '/staff/:id/status',
  requirePerm('staff.manage'),
  validate(z.object({ status: z.enum(['ACTIVE', 'LOCKED']), reason: z.string().trim().max(255).optional() })),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) throw badRequest('Không thể tự khóa tài khoản của mình');
    const cur = await prisma.user.findFirst({ where: { id, role: { in: ROLES_INTERNAL } } });
    if (!cur) throw notFound();
    assertCanManage(req, cur);
    const u = await prisma.user.update({ where: { id }, data: { status: req.valid.body.status, statusReason: req.valid.body.reason || null }, select: staffSelect });
    if (req.valid.body.status === 'LOCKED') await prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req, req.valid.body.status === 'LOCKED' ? 'STAFF_LOCK' : 'STAFF_UNLOCK', 'User', id, { reason: req.valid.body.reason }, cur.venueId);
    res.json(u);
  })
);

// QL07 — Lịch sử thao tác quan trọng
router.get(
  '/audit-logs',
  requirePerm('staff.manage'),
  ah(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Number(req.query.pageSize) || 30);
    const where = {};
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.venueId = venueId;
    if (req.query.actorId) where.actorId = Number(req.query.actorId);
    if (req.query.action) where.action = { contains: String(req.query.action) };
    if (req.query.entity) where.entity = String(req.query.entity);
    if (isValidDate(req.query.from) && isValidDate(req.query.to)) {
      const { start, end } = vnDayRange(req.query.from, req.query.to);
      where.createdAt = { gte: start, lt: end };
    }
    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({ where, include: { actor: { select: { fullName: true, role: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.auditLog.count({ where }),
    ]);
    res.json({ items, total, page, pageSize });
  })
);

// --------------------------- Cấu hình hệ thống (QL09) ---------------------------
// Quản trị hệ thống sửa giá trị toàn hệ thống; quản lý cơ sở sửa giá trị riêng của cơ sở mình
// (nhóm "facility" — thông tin thương hiệu chung — chỉ quản trị hệ thống sửa)
const settingVenue = (req) => (isAdmin(req.user) ? null : req.user.venueId);

router.get(
  '/settings',
  requirePerm('settings.manage'),
  ah(async (req, res) => res.json({ ...(await settings.loadAll(settingVenue(req))), scope: isAdmin(req.user) ? 'SYSTEM' : 'VENUE', venue: req.user.venue ?? null }))
);

const settingSchemas = {
  facility: z.object({ name: z.string().trim().min(2), address: z.string().trim().min(3), phone: z.string().trim().min(6), email: z.string().trim().email().optional().or(z.literal('')), logoUrl: z.string().nullable().optional() }).partial(),
  booking: z
    .object({
      slotMinutes: z.coerce.number().int().refine((v) => [15, 30, 60].includes(v), 'Chỉ hỗ trợ 15/30/60 phút'),
      minDurationMinutes: z.coerce.number().int().min(15),
      maxDurationMinutes: z.coerce.number().int().max(24 * 60),
      minAdvanceMinutes: z.coerce.number().int().min(0),
      maxAdvanceDays: z.coerce.number().int().min(1).max(365),
      depositPercent: z.coerce.number().int().min(0).max(100),
      cancelBeforeMinutes: z.coerce.number().int().min(0),
      requireConfirm: z.boolean(),
      autoConfirmOnlinePaid: z.boolean(),
      pendingExpireMinutes: z.coerce.number().int().min(5).max(120),
    })
    .partial(),
  notification: z.object({ reminderMinutesBefore: z.coerce.number().int().min(5).max(1440), notifyBookingCreated: z.boolean(), notifyStatusChanged: z.boolean(), notifyPayment: z.boolean(), notifyReminder: z.boolean() }).partial(),
  guide: z.object({ bookingGuide: z.string().max(5000), paymentGuide: z.string().max(5000), cancellationPolicy: z.string().max(5000), rules: z.string().max(5000) }).partial(),
  rolePermissions: z.object({ STAFF: permArray }),
};

router.put(
  '/settings/:key',
  requirePerm('settings.manage'),
  ah(async (req, res) => {
    const schema = settingSchemas[req.params.key];
    if (!schema) throw notFound('Không có nhóm cấu hình này');
    if (!isAdmin(req.user) && !settings.VENUE_KEYS.includes(req.params.key)) throw forbidden('Chỉ quản trị hệ thống được sửa nhóm cấu hình này');
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ', 'VALIDATION_ERROR', parsed.error.issues);
    const v = await settings.set(req.params.key, parsed.data, settingVenue(req));
    await audit(req, 'SETTINGS_UPDATE', 'Setting', req.params.key, parsed.data);
    res.json(v);
  })
);

// --------------------------- Đánh giá ---------------------------
router.get(
  '/reviews',
  ah(async (req, res) => {
    const where = {};
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.venueId = venueId;
    res.json(await prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { fullName: true } }, venue: { select: { name: true } }, court: { select: { name: true } }, booking: { select: { code: true } } } }));
  })
);

router.patch(
  '/reviews/:id',
  requirePerm('reviews.manage'),
  ah(async (req, res) => {
    const cur = await prisma.review.findUnique({ where: { id: Number(req.params.id) } });
    if (!cur) throw notFound();
    assertVenueAccess(req, cur.venueId);
    const r = await prisma.review.update({ where: { id: cur.id }, data: { hidden: !!req.body?.hidden } });
    await audit(req, r.hidden ? 'REVIEW_HIDE' : 'REVIEW_SHOW', 'Review', r.id);
    res.json(r);
  })
);

module.exports = router;
