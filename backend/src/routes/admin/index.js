const router = require('express').Router();
const { requireAuth, requireRole } = require('../../middleware/auth');

// Mọi API quản trị yêu cầu đăng nhập bằng tài khoản nhân viên hoặc quản lý; từng API kiểm tra quyền chi tiết
router.use(requireAuth, requireRole('STAFF', 'MANAGER', 'ADMIN'));
router.use(require('./reports.routes'));
router.use(require('./bookings.routes'));
router.use(require('./customers.routes'));
router.use(require('./venues.routes'));
router.use(require('./pricing.routes'));
router.use(require('./staff.routes'));

module.exports = router;
