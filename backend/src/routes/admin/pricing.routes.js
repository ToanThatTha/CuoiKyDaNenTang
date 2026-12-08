const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../../lib/prisma');
const { ah, notFound, badRequest, conflict, forbidden } = require('../../lib/errors');
const { validate } = require('../../middleware/validate');
const { requirePerm, isAdmin, scopedVenueId, assertVenueAccess, assertCourtAccess } = require('../../middleware/auth');
const { audit } = require('../../lib/audit');
const { isValidTime, isValidDate, timeToMinutes, vnDateTime, todayVN } = require('../../lib/time');
const pricing = require('../../services/pricing.service');
const settings = require('../../lib/settings');

const timeStr = z.string().refine(isValidTime, 'Giờ không hợp lệ (HH:mm)');

// --------------------------- Bảng giá (QL04) ---------------------------
const ruleSchema = z
  .object({
    venueId: z.coerce.number().int().positive().optional(),
    courtId: z.coerce.number().int().positive().nullable().optional(),
    name: z.string().trim().min(2).max(100),
    daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Chọn ít nhất 1 ngày'),
    startTime: timeStr,
    endTime: timeStr,
    pricePerHour: z.coerce.number().int().min(0),
    isPeak: z.boolean().default(false),
    applyOnHoliday: z.boolean().default(false),
    priority: z.coerce.number().int().default(0),
    active: z.boolean().default(true),
  })
  .refine((d) => timeToMinutes(d.startTime) < timeToMinutes(d.endTime), { message: 'Giờ bắt đầu phải trước giờ kết thúc', path: ['endTime'] });

const toRuleData = (d) => ({ ...d, daysOfWeek: [...new Set(d.daysOfWeek)].sort().join(','), courtId: d.courtId ?? null });

/** Quản lý/nhân viên luôn ghi bảng giá cho cơ sở của mình; sân (nếu chọn) phải thuộc cơ sở đó */
async function normalizeRule(req, body) {
  const data = { ...body, venueId: isAdmin(req.user) ? body.venueId : req.user.venueId };
  if (!data.venueId) throw badRequest('Cần chọn cơ sở');
  assertVenueAccess(req, data.venueId);
  if (data.courtId) {
    const court = await assertCourtAccess(req, data.courtId);
    if (court.venueId !== data.venueId) throw badRequest('Sân không thuộc cơ sở này');
  }
  return toRuleData(data);
}

async function loadRule(req, id) {
  const r = await prisma.priceRule.findUnique({ where: { id } });
  if (!r) throw notFound();
  assertVenueAccess(req, r.venueId);
  return r;
}

/**
 * Ngày lễ & khuyến mãi có 2 phạm vi: venueId = null (toàn hệ thống, chỉ quản trị hệ thống sửa)
 * hoặc riêng 1 cơ sở (quản lý cơ sở đó sửa). Quản lý vẫn XEM được mục toàn hệ thống.
 */
function scopeListWhere(req) {
  const venueId = scopedVenueId(req, req.query.venueId);
  if (!venueId) return {};
  return { OR: [{ venueId: null }, { venueId }] };
}
function targetVenue(req, requested) {
  if (isAdmin(req.user)) return requested ?? null;
  return req.user.venueId;
}
function assertEditable(req, item) {
  if (isAdmin(req.user)) return;
  if (item.venueId == null) throw forbidden('Mục áp dụng toàn hệ thống chỉ quản trị hệ thống được sửa', 'SYSTEM_WIDE');
  assertVenueAccess(req, item.venueId);
}

router.get(
  '/price-rules',
  ah(async (req, res) => {
    const where = {};
    const venueId = scopedVenueId(req, req.query.venueId);
    if (venueId) where.venueId = venueId;
    const items = await prisma.priceRule.findMany({ where, include: { court: { select: { name: true } }, venue: { select: { name: true } } }, orderBy: [{ venueId: 'asc' }, { priority: 'desc' }, { startTime: 'asc' }] });
    res.json(items.map((r) => ({ ...r, daysOfWeek: r.daysOfWeek.split(',').map(Number) })));
  })
);

router.post(
  '/price-rules',
  requirePerm('pricing.manage'),
  validate(ruleSchema),
  ah(async (req, res) => {
    const r = await prisma.priceRule.create({ data: await normalizeRule(req, req.valid.body) });
    await audit(req, 'PRICE_RULE_CREATE', 'PriceRule', r.id, req.valid.body);
    res.status(201).json(r);
  })
);

router.put(
  '/price-rules/:id',
  requirePerm('pricing.manage'),
  validate(ruleSchema),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const before = await loadRule(req, id);
    // Đơn đã đặt lưu giá chốt trong priceBreakdown nên không bị ảnh hưởng
    const r = await prisma.priceRule.update({ where: { id }, data: await normalizeRule(req, req.valid.body) });
    await audit(req, 'PRICE_RULE_UPDATE', 'PriceRule', id, { before, after: req.valid.body });
    res.json(r);
  })
);

router.delete(
  '/price-rules/:id',
  requirePerm('pricing.manage'),
  ah(async (req, res) => {
    await loadRule(req, Number(req.params.id));
    await prisma.priceRule.delete({ where: { id: Number(req.params.id) } });
    await audit(req, 'PRICE_RULE_DELETE', 'PriceRule', req.params.id);
    res.json({ ok: true });
  })
);

// Xem trước giá theo từng khung giờ của 1 sân trong 1 ngày
router.get(
  '/price-preview',
  ah(async (req, res) => {
    await assertCourtAccess(req, req.query.courtId);
    const court = await prisma.court.findUnique({ where: { id: Number(req.query.courtId) }, include: { venue: true } });
    const date = isValidDate(req.query.date) ? req.query.date : todayVN();
    const cfg = await settings.get('booking', court.venueId);
    const rules = await pricing.loadRules(court);
    const holiday = await pricing.isHoliday(date, court.venueId);
    const prices = pricing.slotPrices(rules, { date, courtId: court.id, holiday, openMin: timeToMinutes(court.venue.openTime), closeMin: timeToMinutes(court.venue.closeTime), slotMinutes: cfg.slotMinutes });
    res.json({ date, holiday, prices });
  })
);

// --------------------------- Ngày lễ ---------------------------
router.get(
  '/holidays',
  ah(async (req, res) =>
    res.json(await prisma.holiday.findMany({ where: scopeListWhere(req), include: { venue: { select: { name: true } } }, orderBy: { date: 'asc' } }))
  )
);

router.post(
  '/holidays',
  requirePerm('pricing.manage'),
  validate(z.object({ date: z.string().refine(isValidDate, 'Ngày không hợp lệ'), name: z.string().trim().min(2).max(100), venueId: z.coerce.number().int().positive().nullable().optional() })),
  ah(async (req, res) => {
    const venueId = targetVenue(req, req.valid.body.venueId);
    const { date, name } = req.valid.body;
    const existing = await prisma.holiday.findFirst({ where: { date, venueId } });
    const h = existing ? await prisma.holiday.update({ where: { id: existing.id }, data: { name } }) : await prisma.holiday.create({ data: { date, name, venueId } });
    await audit(req, 'HOLIDAY_SAVE', 'Holiday', h.id, { date, name, venueId }, venueId);
    res.status(201).json(h);
  })
);

router.delete(
  '/holidays/:id',
  requirePerm('pricing.manage'),
  ah(async (req, res) => {
    const h = await prisma.holiday.findUnique({ where: { id: Number(req.params.id) } });
    if (!h) throw notFound();
    assertEditable(req, h);
    await prisma.holiday.delete({ where: { id: h.id } });
    res.json({ ok: true });
  })
);

// --------------------------- Khuyến mãi (QL04) ---------------------------
const promoSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/, 'Mã 3–40 ký tự chữ/số'),
    name: z.string().trim().min(2).max(150),
    description: z.string().trim().max(255).optional().nullable(),
    discountType: z.enum(['PERCENT', 'FIXED']),
    discountValue: z.coerce.number().int().positive(),
    maxDiscount: z.coerce.number().int().positive().nullable().optional(),
    minOrderValue: z.coerce.number().int().min(0).default(0),
    startDate: z.string().refine(isValidDate, 'Ngày không hợp lệ'),
    endDate: z.string().refine(isValidDate, 'Ngày không hợp lệ'),
    usageLimit: z.coerce.number().int().positive().nullable().optional(),
    perUserLimit: z.coerce.number().int().positive().nullable().optional(),
    active: z.boolean().default(true),
    venueId: z.coerce.number().int().positive().nullable().optional(), // quản trị hệ thống: null = toàn hệ thống
  })
  .refine((d) => d.discountType !== 'PERCENT' || d.discountValue <= 100, { message: 'Phần trăm giảm tối đa 100', path: ['discountValue'] })
  .refine((d) => d.startDate <= d.endDate, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['endDate'] });

const toPromoData = (d) => ({ ...d, startDate: vnDateTime(d.startDate, '00:00').toDate(), endDate: vnDateTime(d.endDate, '23:59').add(59, 'second').toDate() });

router.get(
  '/promotions',
  ah(async (req, res) =>
    res.json(await prisma.promotion.findMany({ where: scopeListWhere(req), include: { venue: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }))
  )
);

router.post(
  '/promotions',
  requirePerm('promotions.manage'),
  validate(promoSchema),
  ah(async (req, res) => {
    const venueId = targetVenue(req, req.valid.body.venueId);
    if (await prisma.promotion.findFirst({ where: { code: req.valid.body.code, venueId } })) throw conflict('Mã này đã tồn tại trong phạm vi áp dụng', 'DUPLICATE');
    const p = await prisma.promotion.create({ data: toPromoData({ ...req.valid.body, venueId }) });
    await audit(req, 'PROMOTION_CREATE', 'Promotion', p.id, { code: p.code });
    res.status(201).json(p);
  })
);

router.put(
  '/promotions/:id',
  requirePerm('promotions.manage'),
  validate(promoSchema),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const cur = await prisma.promotion.findUnique({ where: { id } });
    if (!cur) throw notFound();
    assertEditable(req, cur);
    const venueId = isAdmin(req.user) ? (req.valid.body.venueId === undefined ? cur.venueId : req.valid.body.venueId) : cur.venueId;
    const dup = await prisma.promotion.findFirst({ where: { code: req.valid.body.code, venueId, id: { not: id } } });
    if (dup) throw conflict('Mã này đã tồn tại trong phạm vi áp dụng', 'DUPLICATE');
    if (req.valid.body.usageLimit != null && req.valid.body.usageLimit < cur.usedCount) throw badRequest(`Số lượt tối đa không được nhỏ hơn số lượt đã dùng (${cur.usedCount})`);
    const p = await prisma.promotion.update({ where: { id }, data: toPromoData({ ...req.valid.body, venueId }) });
    await audit(req, 'PROMOTION_UPDATE', 'Promotion', id, req.valid.body);
    res.json(p);
  })
);

router.delete(
  '/promotions/:id',
  requirePerm('promotions.manage'),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const cur = await prisma.promotion.findUnique({ where: { id } });
    if (!cur) throw notFound();
    assertEditable(req, cur);
    const used = await prisma.booking.count({ where: { promotionId: id } });
    if (used > 0) {
      await prisma.promotion.update({ where: { id }, data: { active: false } });
      return res.json({ ok: true, deactivated: true, message: 'Mã đã được sử dụng nên chỉ ngừng áp dụng' });
    }
    await prisma.promotion.delete({ where: { id } });
    await audit(req, 'PROMOTION_DELETE', 'Promotion', id);
    res.json({ ok: true });
  })
);

module.exports = router;
