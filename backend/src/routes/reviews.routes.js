const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { ah, notFound, forbidden, badRequest, conflict } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('CUSTOMER'));

// KH09 — Đánh giá: chỉ cho đơn đã hoàn thành, mỗi đơn 1 lần
router.post(
  '/',
  validate(z.object({ bookingId: z.coerce.number().int().positive(), rating: z.coerce.number().int().min(1, 'Điểm từ 1–5').max(5, 'Điểm từ 1–5'), comment: z.string().trim().max(1000).optional() })),
  ah(async (req, res) => {
    const { bookingId, rating, comment } = req.valid.body;
    const b = await prisma.booking.findUnique({ where: { id: bookingId }, include: { court: true, review: true } });
    if (!b) throw notFound('Không tìm thấy đơn');
    if (b.customerId !== req.user.id) throw forbidden();
    if (b.status !== 'COMPLETED') throw badRequest('Chỉ được đánh giá đơn đã hoàn thành', 'NOT_COMPLETED');
    if (b.review) throw conflict('Đơn này đã được đánh giá', 'ALREADY_REVIEWED');
    const r = await prisma.review.create({ data: { bookingId, userId: req.user.id, venueId: b.court.venueId, courtId: b.courtId, rating, comment: comment || null } });
    res.status(201).json(r);
  })
);

router.get('/my', ah(async (req, res) => res.json(await prisma.review.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, include: { venue: { select: { name: true } }, court: { select: { name: true } } } }))));

module.exports = router;
