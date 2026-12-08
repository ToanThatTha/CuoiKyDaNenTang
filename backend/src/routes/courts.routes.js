const router = require('express').Router();
const { ah, badRequest } = require('../lib/errors');
const { isValidDate } = require('../lib/time');
const svc = require('../services/booking.service');

// KH04 — Lịch trống của 1 sân theo ngày
router.get(
  '/:courtId/availability',
  ah(async (req, res) => {
    if (!isValidDate(req.query.date)) throw badRequest('Ngày không hợp lệ (YYYY-MM-DD)');
    res.json(await svc.courtAvailability(Number(req.params.courtId), req.query.date));
  })
);

module.exports = router;
