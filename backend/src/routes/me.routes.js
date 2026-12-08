const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { ah, badRequest, conflict } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { publicUser, phoneRe, passwordSchema } = require('./auth.routes');

router.use(requireAuth);

router.get('/', ah(async (req, res) => res.json(publicUser(req.user, req.user.role !== 'CUSTOMER' ? req.user.perms : undefined))));

// KH01 — Cập nhật thông tin cá nhân
router.patch(
  '/',
  validate(
    z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().toLowerCase().email('Email không hợp lệ').nullable().optional(),
      phone: z.string().trim().regex(phoneRe, 'Số điện thoại không hợp lệ').nullable().optional(),
    })
  ),
  ah(async (req, res) => {
    const data = { ...req.valid.body };
    if (data.phone) data.phone = data.phone.replace(/^\+84/, '0');
    const nextEmail = data.email !== undefined ? data.email : req.user.email;
    const nextPhone = data.phone !== undefined ? data.phone : req.user.phone;
    if (!nextEmail && !nextPhone) throw badRequest('Cần giữ ít nhất email hoặc số điện thoại');
    if (data.email && (await prisma.user.findFirst({ where: { email: data.email, id: { not: req.user.id } } }))) throw conflict('Email đã được sử dụng', 'EMAIL_EXISTS');
    if (data.phone && (await prisma.user.findFirst({ where: { phone: data.phone, id: { not: req.user.id } } }))) throw conflict('Số điện thoại đã được sử dụng', 'PHONE_EXISTS');
    const u = await prisma.user.update({ where: { id: req.user.id }, data });
    res.json(publicUser(u));
  })
);

router.post(
  '/change-password',
  validate(z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema })),
  ah(async (req, res) => {
    const { currentPassword, newPassword } = req.valid.body;
    if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) throw badRequest('Mật khẩu hiện tại không đúng', 'WRONG_PASSWORD');
    await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10) } });
    res.json({ message: 'Đổi mật khẩu thành công' });
  })
);

router.post(
  '/avatar',
  upload.single('file'),
  ah(async (req, res) => {
    if (!req.file) throw badRequest('Chưa chọn ảnh');
    const u = await prisma.user.update({ where: { id: req.user.id }, data: { avatarUrl: `/uploads/${req.file.filename}` } });
    res.json(publicUser(u));
  })
);

module.exports = router;
