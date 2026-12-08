const router = require('express').Router();
const settings = require('../lib/settings');
const { ah } = require('../lib/errors');
const { requireAuth } = require('../middleware/auth');
const pricing = require('../services/pricing.service');
const env = require('../config/env');

// Cấu hình công khai cho app: thông tin cơ sở, quy tắc đặt, hướng dẫn
router.get(
  '/settings/public',
  ah(async (req, res) => {
    const all = await settings.loadAll();
    res.json({ facility: all.facility, booking: all.booking, guide: all.guide, paymentMock: env.PAYMENT_MOCK });
  })
);

// Kiểm tra mã giảm giá
router.get(
  '/promotions/validate',
  requireAuth,
  ah(async (req, res) => {
    const subtotal = Number(req.query.amount) || 0;
    const { promotion, discount } = await pricing.evaluatePromotion(String(req.query.code || ''), { subtotal, userId: req.user.id, venueId: req.query.venueId ? Number(req.query.venueId) : undefined });
    res.json({ valid: !!promotion, code: promotion?.code, name: promotion?.name, discount });
  })
);

module.exports = router;
