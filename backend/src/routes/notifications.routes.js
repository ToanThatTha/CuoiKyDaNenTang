const router = require('express').Router();
const prisma = require('../lib/prisma');
const { ah } = require('../lib/errors');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

// KH08 — Danh sách thông báo
router.get(
  '/',
  ah(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 30);
    const where = { userId: req.user.id };
    const [items, total, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { ...where, isRead: false } }),
    ]);
    res.json({ items, total, unread, page, pageSize });
  })
);

router.get('/unread-count', ah(async (req, res) => res.json({ unread: await prisma.notification.count({ where: { userId: req.user.id, isRead: false } }) })));

router.patch(
  '/:id/read',
  ah(async (req, res) => {
    await prisma.notification.updateMany({ where: { id: Number(req.params.id), userId: req.user.id }, data: { isRead: true } });
    res.json({ ok: true });
  })
);

router.post(
  '/read-all',
  ah(async (req, res) => {
    await prisma.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true } });
    res.json({ ok: true });
  })
);

module.exports = router;
