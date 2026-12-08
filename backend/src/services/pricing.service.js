const prisma = require('../lib/prisma');
const { timeToMinutes, minutesToTime, dayOfWeek } = require('../lib/time');
const { badRequest } = require('../lib/errors');

/** Lấy các quy tắc giá có hiệu lực cho một sân (riêng sân + chung cơ sở) */
async function loadRules(court, db = prisma) {
  return db.priceRule.findMany({
    where: { venueId: court.venueId, active: true, OR: [{ courtId: null }, { courtId: court.id }] },
  });
}

/** Ngày lễ toàn hệ thống (venueId null) hoặc riêng của cơ sở */
async function isHoliday(date, venueId, db = prisma) {
  return !!(await db.holiday.findFirst({ where: { date, OR: [{ venueId: null }, ...(venueId ? [{ venueId }] : [])] } }));
}

/**
 * Chọn quy tắc giá cho một ô thời gian [slotStart, slotEnd) (phút trong ngày).
 * Ưu tiên: ngày lễ → quy tắc applyOnHoliday (chỉ dùng cho ngày lễ); ngày thường → theo thứ; sân cụ thể > chung; priority cao hơn.
 */
function pickRule(rules, { dow, holiday, courtId, slotStart, slotEnd }) {
  const covering = rules.filter((r) => timeToMinutes(r.startTime) <= slotStart && timeToMinutes(r.endTime) >= slotEnd);
  let pool = [];
  if (holiday) pool = covering.filter((r) => r.applyOnHoliday);
  // Quy tắc ngày lễ chỉ áp dụng vào ngày lễ; ngày thường dùng quy tắc theo thứ
  if (!pool.length) pool = covering.filter((r) => !r.applyOnHoliday && r.daysOfWeek.split(',').map((x) => x.trim()).includes(String(dow)));
  if (!pool.length) return null;
  pool.sort((a, b) => {
    const sa = a.courtId === courtId ? 1 : 0;
    const sb = b.courtId === courtId ? 1 : 0;
    if (sa !== sb) return sb - sa;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return b.pricePerHour - a.pricePerHour;
  });
  return pool[0];
}

/** Giá cho từng ô 30' trong ngày — dùng hiển thị lịch trống */
function slotPrices(rules, { date, courtId, holiday, openMin, closeMin, slotMinutes }) {
  const dow = dayOfWeek(date);
  const result = {};
  for (let t = openMin; t + slotMinutes <= closeMin; t += slotMinutes) {
    const rule = pickRule(rules, { dow, holiday, courtId, slotStart: t, slotEnd: t + slotMinutes });
    result[t] = rule ? { pricePerHour: rule.pricePerHour, isPeak: rule.isPeak, ruleName: rule.name } : null;
  }
  return result;
}

/**
 * Tính tiền một lượt đặt. Trả về breakdown theo từng đoạn giá (được lưu cố định vào đơn).
 */
function computePrice(rules, { date, courtId, holiday, startMin, durationMinutes, slotMinutes }) {
  const dow = dayOfWeek(date);
  const segments = [];
  let subtotal = 0;
  for (let t = startMin; t < startMin + durationMinutes; t += slotMinutes) {
    const rule = pickRule(rules, { dow, holiday, courtId, slotStart: t, slotEnd: t + slotMinutes });
    if (!rule) throw badRequest(`Chưa có bảng giá cho khung ${minutesToTime(t)}–${minutesToTime(t + slotMinutes)}`, 'NO_PRICE');
    const amount = Math.round((rule.pricePerHour * slotMinutes) / 60);
    subtotal += amount;
    const last = segments[segments.length - 1];
    if (last && last.ruleId === rule.id && last.to === minutesToTime(t)) {
      last.to = minutesToTime(t + slotMinutes);
      last.minutes += slotMinutes;
      last.amount += amount;
    } else {
      segments.push({
        ruleId: rule.id,
        ruleName: rule.name,
        isPeak: rule.isPeak,
        holiday: holiday && rule.applyOnHoliday,
        from: minutesToTime(t),
        to: minutesToTime(t + slotMinutes),
        minutes: slotMinutes,
        pricePerHour: rule.pricePerHour,
        amount,
      });
    }
  }
  return { subtotal, segments: segments.map(({ ruleId, ...s }) => s) };
}

/** Tính giảm giá từ khuyến mãi (không ghi DB) */
/** Mã giảm giá: ưu tiên mã riêng của cơ sở, sau đó mã toàn hệ thống */
async function evaluatePromotion(code, { subtotal, userId, venueId }, db = prisma) {
  if (!code) return { promotion: null, discount: 0 };
  const promo = await db.promotion.findFirst({
    where: { code: code.trim().toUpperCase(), OR: [{ venueId: null }, ...(venueId ? [{ venueId }] : [])] },
    orderBy: { venueId: 'desc' }, // NULL xếp sau → mã riêng của cơ sở được chọn trước
  });
  const now = new Date();
  if (!promo || !promo.active) throw badRequest('Mã giảm giá không tồn tại hoặc đã ngừng', 'PROMO_INVALID');
  if (now < promo.startDate || now > promo.endDate) throw badRequest('Mã giảm giá chưa đến hạn hoặc đã hết hạn', 'PROMO_EXPIRED');
  if (promo.usageLimit != null && promo.usedCount >= promo.usageLimit) throw badRequest('Mã giảm giá đã hết lượt sử dụng', 'PROMO_EXHAUSTED');
  if (subtotal < promo.minOrderValue) throw badRequest(`Đơn tối thiểu ${promo.minOrderValue.toLocaleString('vi-VN')}đ để dùng mã này`, 'PROMO_MIN_ORDER');
  if (userId && promo.perUserLimit != null) {
    const used = await db.promotionUsage.count({
      where: { promotionId: promo.id, userId, booking: { status: { notIn: ['CANCELLED', 'REJECTED'] } } },
    });
    if (used >= promo.perUserLimit) throw badRequest('Bạn đã dùng hết lượt cho mã giảm giá này', 'PROMO_USER_LIMIT');
  }
  let discount = promo.discountType === 'PERCENT' ? Math.floor((subtotal * promo.discountValue) / 100) : promo.discountValue;
  if (promo.maxDiscount != null) discount = Math.min(discount, promo.maxDiscount);
  discount = Math.min(discount, subtotal);
  return { promotion: promo, discount };
}

module.exports = { loadRules, isHoliday, pickRule, slotPrices, computePrice, evaluatePromotion };
