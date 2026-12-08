const prisma = require('../lib/prisma');
const { vnDayRange, toVN, timeToMinutes, todayVN, dayjs } = require('../lib/time');
const { OCCUPYING } = require('./booking.service');

const FORMATS = { day: 'YYYY-MM-DD', month: 'YYYY-MM', year: 'YYYY' };

/** Liệt kê các kỳ (ngày/tháng/năm) trong khoảng để biểu đồ không bị "lủng" */
function periods(from, to, groupBy) {
  const unit = groupBy === 'day' ? 'day' : groupBy === 'month' ? 'month' : 'year';
  const out = [];
  let cur = dayjs(from).startOf(unit);
  const end = dayjs(to);
  while (cur.isBefore(end) || cur.isSame(end, unit)) {
    out.push(cur.format(FORMATS[groupBy]));
    cur = cur.add(1, unit);
  }
  return out;
}

/**
 * Doanh thu thực thu = tổng giao dịch thành công (theo thời điểm thanh toán, giờ VN).
 * Kèm số đơn và giá trị đơn hoàn thành theo kỳ.
 */
async function revenue({ from, to, groupBy = 'day', venueId, courtId }) {
  const { start, end } = vnDayRange(from, to);
  const courtFilter = { ...(courtId ? { courtId } : {}), ...(venueId ? { court: { venueId } } : {}) };
  const [payments, bookings] = await Promise.all([
    prisma.payment.findMany({
      where: { status: 'SUCCESS', paidAt: { gte: start, lt: end }, booking: courtFilter },
      select: { amount: true, method: true, paidAt: true },
    }),
    prisma.booking.findMany({
      where: { startAt: { gte: start, lt: end }, ...courtFilter },
      select: { status: true, total: true, startAt: true, durationMinutes: true },
    }),
  ]);
  const keys = periods(from, to, groupBy);
  const map = Object.fromEntries(keys.map((k) => [k, { period: k, revenue: 0, cash: 0, online: 0, transfer: 0, bookings: 0, completed: 0, cancelled: 0, bookedHours: 0 }]));
  for (const p of payments) {
    const k = toVN(p.paidAt).format(FORMATS[groupBy]);
    if (!map[k]) continue;
    map[k].revenue += p.amount;
    if (p.method === 'CASH') map[k].cash += p.amount;
    else if (p.method === 'VNPAY') map[k].online += p.amount;
    else map[k].transfer += p.amount;
  }
  for (const b of bookings) {
    const k = toVN(b.startAt).format(FORMATS[groupBy]);
    if (!map[k]) continue;
    map[k].bookings += 1;
    if (b.status === 'COMPLETED') map[k].completed += 1;
    if (['CANCELLED', 'REJECTED'].includes(b.status)) map[k].cancelled += 1;
    if (OCCUPYING.includes(b.status)) map[k].bookedHours += b.durationMinutes / 60;
  }
  const rows = keys.map((k) => map[k]);
  const totals = rows.reduce(
    (acc, r) => {
      for (const f of ['revenue', 'cash', 'online', 'transfer', 'bookings', 'completed', 'cancelled', 'bookedHours']) acc[f] += r[f];
      return acc;
    },
    { revenue: 0, cash: 0, online: 0, transfer: 0, bookings: 0, completed: 0, cancelled: 0, bookedHours: 0 }
  );
  return { from, to, groupBy, rows, totals };
}

/** So sánh theo sân: doanh thu, số giờ đặt, tỷ lệ lấp đầy */
async function byCourt({ from, to, venueId }) {
  const { start, end } = vnDayRange(from, to);
  const days = dayjs(to).diff(dayjs(from), 'day') + 1;
  const courts = await prisma.court.findMany({
    where: venueId ? { venueId } : {},
    include: { venue: { select: { id: true, name: true, openTime: true, closeTime: true } } },
    orderBy: [{ venueId: 'asc' }, { name: 'asc' }],
  });
  const courtIds = courts.map((c) => c.id);
  const [payments, bookings, blocks] = await Promise.all([
    prisma.payment.findMany({ where: { status: 'SUCCESS', paidAt: { gte: start, lt: end }, booking: { courtId: { in: courtIds } } }, select: { amount: true, booking: { select: { courtId: true } } } }),
    prisma.booking.findMany({ where: { courtId: { in: courtIds }, status: { in: OCCUPYING }, startAt: { gte: start, lt: end } }, select: { courtId: true, durationMinutes: true } }),
    prisma.courtBlock.findMany({ where: { courtId: { in: courtIds }, startAt: { lt: end }, endAt: { gt: start } }, select: { courtId: true, startAt: true, endAt: true } }),
  ]);
  return courts.map((c) => {
    const openMinutesPerDay = timeToMinutes(c.venue.closeTime) - timeToMinutes(c.venue.openTime);
    const blockedMinutes = blocks
      .filter((b) => b.courtId === c.id)
      .reduce((s, b) => s + Math.max(0, (Math.min(+b.endAt, +end) - Math.max(+b.startAt, +start)) / 60000), 0);
    const capacity = Math.max(0, openMinutesPerDay * days - blockedMinutes);
    const booked = bookings.filter((b) => b.courtId === c.id).reduce((s, b) => s + b.durationMinutes, 0);
    const revenue = payments.filter((p) => p.booking.courtId === c.id).reduce((s, p) => s + p.amount, 0);
    return {
      courtId: c.id,
      courtName: c.name,
      venueName: c.venue.name,
      status: c.status,
      revenue,
      bookings: bookings.filter((b) => b.courtId === c.id).length,
      bookedHours: +(booked / 60).toFixed(1),
      capacityHours: +(capacity / 60).toFixed(1),
      occupancyRate: capacity > 0 ? +((booked / capacity) * 100).toFixed(1) : 0,
    };
  });
}

/** Dữ liệu Dashboard tổng quan (QL01) */
async function dashboard({ from, to, venueId }) {
  const today = todayVN();
  const { start: tStart, end: tEnd } = vnDayRange(today);
  const venueFilter = venueId ? { court: { venueId } } : {};

  const [todayBookings, statusGroups, courtGroups, todayRevenue, rev, courts] = await Promise.all([
    prisma.booking.count({ where: { startAt: { gte: tStart, lt: tEnd }, status: { notIn: ['CANCELLED', 'REJECTED'] }, ...venueFilter } }),
    prisma.booking.groupBy({ by: ['status'], where: { startAt: { gte: vnDayRange(from).start, lt: vnDayRange(to).end }, ...venueFilter }, _count: { _all: true } }),
    prisma.court.groupBy({ by: ['status'], where: venueId ? { venueId } : {}, _count: { _all: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', paidAt: { gte: tStart, lt: tEnd }, booking: venueFilter }, _sum: { amount: true } }),
    revenue({ from, to, groupBy: 'day', venueId }),
    byCourt({ from, to, venueId }),
  ]);
  const statusCounts = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all]));
  const courtCounts = Object.fromEntries(courtGroups.map((g) => [g.status, g._count._all]));
  const pendingNow = await prisma.booking.count({ where: { status: 'PENDING', ...venueFilter } });
  const cap = courts.reduce((s, c) => s + c.capacityHours, 0);
  const booked = courts.reduce((s, c) => s + c.bookedHours, 0);
  return {
    today,
    todayBookings,
    todayRevenue: todayRevenue._sum.amount || 0,
    pendingNow,
    courts: { active: courtCounts.ACTIVE || 0, maintenance: courtCounts.MAINTENANCE || 0, inactive: courtCounts.INACTIVE || 0 },
    statusCounts,
    revenueSeries: rev.rows,
    totals: rev.totals,
    occupancyByCourt: courts,
    occupancyRate: cap > 0 ? +((booked / cap) * 100).toFixed(1) : 0,
  };
}

module.exports = { revenue, byCourt, dashboard };
