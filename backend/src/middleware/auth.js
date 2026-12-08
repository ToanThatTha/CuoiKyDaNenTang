const jwt = require('jsonwebtoken');
const env = require('../config/env');
const prisma = require('../lib/prisma');
const settings = require('../lib/settings');
const { ALL_PERMISSIONS } = require('../lib/permissions');
const { unauthorized, forbidden, notFound } = require('../lib/errors');

/**
 * Mô hình phân quyền theo cơ sở:
 *  - ADMIN   : quản trị toàn hệ thống (tạo cơ sở, cấp tài khoản quản lý), thấy mọi cơ sở
 *  - MANAGER : toàn quyền nhưng CHỈ trong cơ sở của mình (user.venueId)
 *  - STAFF   : quyền theo vai trò/nhiệm vụ, CHỈ trong cơ sở của mình
 */
const isAdmin = (user) => user?.role === 'ADMIN';
const isFullAccess = (user) => user?.role === 'ADMIN' || user?.role === 'MANAGER';

async function resolvePermissions(user) {
  if (isFullAccess(user)) return ALL_PERMISSIONS;
  if (user.role === 'STAFF') {
    if (Array.isArray(user.permissions)) return user.permissions;
    const rp = await settings.get('rolePermissions', user.venueId);
    return rp?.STAFF || [];
  }
  return [];
}

/** Nhân viên/quản lý bắt buộc phải thuộc một cơ sở */
function assertHasVenue(user) {
  if ((user.role === 'STAFF' || user.role === 'MANAGER') && !user.venueId) {
    throw forbidden('Tài khoản chưa được gán cơ sở, vui lòng liên hệ quản trị hệ thống', 'NO_VENUE');
  }
}

async function loadUserFromToken(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch (e) {
    throw unauthorized(e.name === 'TokenExpiredError' ? 'Phiên đăng nhập đã hết hạn' : 'Token không hợp lệ', e.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN');
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub }, include: { venue: { select: { id: true, name: true, status: true } } } });
  if (!user) throw unauthorized('Tài khoản không tồn tại');
  if (user.status === 'LOCKED') throw forbidden('Tài khoản đã bị khóa' + (user.statusReason ? `: ${user.statusReason}` : ''), 'ACCOUNT_LOCKED');
  assertHasVenue(user);
  user.perms = await resolvePermissions(user);
  return user;
}

/** Bắt buộc đăng nhập */
const requireAuth = async (req, res, next) => {
  try {
    const user = await loadUserFromToken(req);
    if (!user) throw unauthorized();
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
};

/** Đăng nhập không bắt buộc (vd: xem sân) */
const optionalAuth = async (req, res, next) => {
  try {
    req.user = (await loadUserFromToken(req)) || null;
  } catch {
    req.user = null;
  }
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};

/** Yêu cầu ít nhất một trong các quyền */
const requirePerm = (...perms) => (req, res, next) => {
  if (!req.user) return next(unauthorized());
  if (isFullAccess(req.user)) return next();
  if (perms.some((p) => req.user.perms.includes(p))) return next();
  next(forbidden());
};

const hasPerm = (user, perm) => isFullAccess(user) || user.perms?.includes(perm);

// ----------------------------- Phạm vi cơ sở -----------------------------

/**
 * venueId dùng để lọc dữ liệu:
 *  - ADMIN: venueId được yêu cầu (undefined = mọi cơ sở)
 *  - MANAGER/STAFF: luôn là cơ sở của mình, bỏ qua giá trị client gửi
 */
function scopedVenueId(req, requested) {
  if (isAdmin(req.user)) return requested ? Number(requested) : undefined;
  return req.user.venueId;
}

function assertVenueAccess(req, venueId) {
  if (isAdmin(req.user)) return;
  if (!venueId || Number(venueId) !== req.user.venueId) throw forbidden('Bạn chỉ được thao tác trên cơ sở của mình', 'OTHER_VENUE');
}

async function assertCourtAccess(req, courtId) {
  const court = await prisma.court.findUnique({ where: { id: Number(courtId) } });
  if (!court) throw notFound('Không tìm thấy sân');
  assertVenueAccess(req, court.venueId);
  return court;
}

async function assertBookingAccess(req, bookingId) {
  const booking = await prisma.booking.findUnique({ where: { id: Number(bookingId) }, include: { court: true } });
  if (!booking) throw notFound('Không tìm thấy đơn');
  assertVenueAccess(req, booking.court.venueId);
  return booking;
}

module.exports = {
  requireAuth,
  optionalAuth,
  requireRole,
  requirePerm,
  hasPerm,
  resolvePermissions,
  assertHasVenue,
  isAdmin,
  isFullAccess,
  scopedVenueId,
  assertVenueAccess,
  assertCourtAccess,
  assertBookingAccess,
};
