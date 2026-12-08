const router = require('express').Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const nodemailer = require('nodemailer');
const env = require('../config/env');
const prisma = require('../lib/prisma');
const { ah, badRequest, unauthorized, forbidden, conflict } = require('../lib/errors');
const { sha256 } = require('../lib/codes');
const { validate } = require('../middleware/validate');
const { requireAuth, resolvePermissions, assertHasVenue } = require('../middleware/auth');
const { audit } = require('../lib/audit');
const { dayjs } = require('../lib/time');

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 50 : 500, standardHeaders: true, legacyHeaders: false, message: { message: 'Quá nhiều yêu cầu, vui lòng thử lại sau', code: 'RATE_LIMIT' } });

const phoneRe = /^(0|\+84)\d{9,10}$/;
const passwordSchema = z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự').max(64);

function normalizeIdentifier(s) {
  const v = String(s || '').trim();
  if (v.includes('@')) return { email: v.toLowerCase() };
  return { phone: v.replace(/\s|\./g, '').replace(/^\+84/, '0') };
}

function publicUser(u, perms) {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    role: u.role,
    status: u.status,
    avatarUrl: u.avatarUrl,
    createdAt: u.createdAt,
    venueId: u.venueId ?? null,
    venue: u.venue ? { id: u.venue.id, name: u.venue.name } : null,
    ...(perms ? { permissions: perms } : {}),
  };
}

async function issueTokens(user) {
  const accessToken = jwt.sign({ sub: user.id, role: user.role }, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_EXPIRES });
  const refreshToken = crypto.randomBytes(48).toString('hex');
  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: sha256(refreshToken), expiresAt: dayjs().add(env.REFRESH_TOKEN_DAYS, 'day').toDate() },
  });
  return { accessToken, refreshToken };
}

// KH01 — Đăng ký (chỉ tạo tài khoản khách hàng)
const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(120),
    email: z.string().trim().toLowerCase().email('Email không hợp lệ').optional().or(z.literal('').transform(() => undefined)),
    phone: z.string().trim().regex(phoneRe, 'Số điện thoại không hợp lệ').optional().or(z.literal('').transform(() => undefined)),
    password: passwordSchema,
  })
  .refine((d) => d.email || d.phone, { message: 'Cần nhập email hoặc số điện thoại', path: ['phone'] });

router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  ah(async (req, res) => {
    const { fullName, email, password } = req.valid.body;
    const phone = req.valid.body.phone?.replace(/^\+84/, '0');
    if (email && (await prisma.user.findUnique({ where: { email } }))) throw conflict('Email đã được sử dụng', 'EMAIL_EXISTS');
    if (phone && (await prisma.user.findUnique({ where: { phone } }))) throw conflict('Số điện thoại đã được sử dụng', 'PHONE_EXISTS');
    const user = await prisma.user.create({ data: { fullName, email: email || null, phone: phone || null, passwordHash: await bcrypt.hash(password, 10), role: 'CUSTOMER' } });
    const tokens = await issueTokens(user);
    res.status(201).json({ user: publicUser(user), ...tokens });
  })
);

// Đăng nhập (dùng chung app khách & web admin). Trường "scope": 'customer' | 'admin'
router.post(
  '/login',
  authLimiter,
  validate(z.object({ identifier: z.string().min(3, 'Nhập email hoặc số điện thoại'), password: z.string().min(1, 'Nhập mật khẩu'), scope: z.enum(['customer', 'admin']).default('customer') })),
  ah(async (req, res) => {
    const { identifier, password, scope } = req.valid.body;
    const user = await prisma.user.findFirst({ where: normalizeIdentifier(identifier), include: { venue: { select: { id: true, name: true } } } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw unauthorized('Sai tài khoản hoặc mật khẩu', 'INVALID_CREDENTIALS');
    if (user.status === 'LOCKED') throw forbidden('Tài khoản đã bị khóa' + (user.statusReason ? `: ${user.statusReason}` : ''), 'ACCOUNT_LOCKED');
    if (scope === 'admin' && user.role === 'CUSTOMER') throw forbidden('Tài khoản không có quyền truy cập trang quản trị', 'NOT_STAFF');
    if (scope === 'customer' && user.role !== 'CUSTOMER') throw forbidden('Vui lòng dùng trang quản trị cho tài khoản nhân viên', 'NOT_CUSTOMER');
    assertHasVenue(user);
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const tokens = await issueTokens(user);
    if (user.role !== 'CUSTOMER') await audit({ user, ip: req.ip }, 'LOGIN', 'User', user.id);
    res.json({ user: publicUser(user, user.role !== 'CUSTOMER' ? await resolvePermissions(user) : undefined), ...tokens });
  })
);

// Làm mới access token (xoay vòng refresh token)
router.post(
  '/refresh',
  validate(z.object({ refreshToken: z.string().min(10) })),
  ah(async (req, res) => {
    const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(req.valid.body.refreshToken) }, include: { user: true } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) throw unauthorized('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại', 'REFRESH_INVALID');
    if (row.user.status === 'LOCKED') throw forbidden('Tài khoản đã bị khóa', 'ACCOUNT_LOCKED');
    await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    const tokens = await issueTokens(row.user);
    res.json(tokens);
  })
);

router.post(
  '/logout',
  ah(async (req, res) => {
    const t = req.body?.refreshToken;
    if (t) await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(t), revokedAt: null }, data: { revokedAt: new Date() } });
    res.json({ ok: true });
  })
);

// Quên mật khẩu: gửi OTP 6 số (email nếu cấu hình SMTP; môi trường dev trả OTP trong response để test)
router.post(
  '/forgot-password',
  authLimiter,
  validate(z.object({ identifier: z.string().min(3) })),
  ah(async (req, res) => {
    const user = await prisma.user.findFirst({ where: normalizeIdentifier(req.valid.body.identifier) });
    const response = { message: 'Nếu tài khoản tồn tại, mã OTP đã được gửi. Mã có hiệu lực 10 phút.' };
    if (!user) return res.json(response);
    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await prisma.user.update({ where: { id: user.id }, data: { resetOtpHash: sha256(`${user.id}:${otp}`), resetOtpExpires: dayjs().add(10, 'minute').toDate(), resetOtpAttempts: 0 } });
    let sent = false;
    if (env.SMTP_HOST && user.email) {
      try {
        const transporter = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } });
        await transporter.sendMail({ from: env.SMTP_FROM, to: user.email, subject: 'Mã đặt lại mật khẩu', text: `Mã OTP của bạn là ${otp} (hiệu lực 10 phút).` });
        sent = true;
      } catch (e) {
        console.error('[mail]', e.message);
      }
    }
    if (!sent) console.log(`[DEV] OTP đặt lại mật khẩu cho user #${user.id}: ${otp}`);
    res.json(env.isProd ? response : { ...response, devOtp: sent ? undefined : otp });
  })
);

router.post(
  '/reset-password',
  authLimiter,
  validate(z.object({ identifier: z.string().min(3), otp: z.string().length(6, 'OTP gồm 6 số'), newPassword: passwordSchema })),
  ah(async (req, res) => {
    const { identifier, otp, newPassword } = req.valid.body;
    const user = await prisma.user.findFirst({ where: normalizeIdentifier(identifier) });
    if (!user || !user.resetOtpHash || !user.resetOtpExpires || user.resetOtpExpires < new Date()) throw badRequest('OTP không hợp lệ hoặc đã hết hạn', 'OTP_INVALID');
    if (user.resetOtpAttempts >= 5) throw badRequest('Nhập sai quá nhiều lần, vui lòng yêu cầu mã mới', 'OTP_LOCKED');
    if (sha256(`${user.id}:${otp}`) !== user.resetOtpHash) {
      await prisma.user.update({ where: { id: user.id }, data: { resetOtpAttempts: { increment: 1 } } });
      throw badRequest('OTP không đúng', 'OTP_INVALID');
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10), resetOtpHash: null, resetOtpExpires: null, resetOtpAttempts: 0 } }),
      prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    res.json({ message: 'Đặt lại mật khẩu thành công, vui lòng đăng nhập lại' });
  })
);

// Thông tin người dùng hiện tại (kèm quyền nếu là nhân viên)
router.get(
  '/me',
  requireAuth,
  ah(async (req, res) => res.json(publicUser(req.user, req.user.role !== 'CUSTOMER' ? req.user.perms : undefined)))
);

module.exports = { router, publicUser, phoneRe, passwordSchema };
