const prisma = require('../lib/prisma');
const settings = require('../lib/settings');
const { notify } = require('../lib/notify');
const { bookingCode } = require('../lib/codes');
const { vnDateTime, toVN, timeToMinutes, minutesToTime, vnDayRange, dayjs } = require('../lib/time');
const { badRequest, conflict, notFound, forbidden } = require('../lib/errors');
const pricing = require('./pricing.service');

/** Các trạng thái đơn đang chiếm sân */
const OCCUPYING = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_USE', 'COMPLETED'];
const ACTIVE = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_USE'];

const STATUS_LABEL = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Khách đã đến',
  IN_USE: 'Đang sử dụng',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Bị từ chối',
};

const bookingInclude = {
  court: { include: { venue: { select: { id: true, name: true, address: true, phone: true, latitude: true, longitude: true } } } },
  customer: { select: { id: true, fullName: true, phone: true, email: true, status: true } },
  payments: { orderBy: { createdAt: 'desc' } },
  promotion: { select: { id: true, code: true, name: true } },
  review: true,
};

/** Chuẩn hóa đơn để trả về client (thêm giờ VN dễ đọc) */
function present(b) {
  if (!b) return b;
  const s = toVN(b.startAt);
  const e = toVN(b.endAt);
  return {
    ...b,
    date: s.format('YYYY-MM-DD'),
    startTime: s.format('HH:mm'),
    endTime: e.format('HH:mm') === '00:00' ? '24:00' : e.format('HH:mm'),
    statusLabel: STATUS_LABEL[b.status],
    remaining: Math.max(0, b.total - b.paidAmount),
    customerName: b.customer?.fullName ?? b.guestName ?? null,
    customerPhone: b.customer?.phone ?? b.guestPhone ?? null,
  };
}

async function getCourtWithVenue(courtId, db = prisma) {
  const court = await db.court.findUnique({ where: { id: courtId }, include: { venue: true } });
  if (!court) throw notFound('Không tìm thấy sân');
  return court;
}

/**
 * Lịch trống của 1 sân trong 1 ngày, chia ô theo slotMinutes.
 * status: AVAILABLE | BOOKED | BLOCKED | PAST | CLOSED
 */
async function courtAvailability(courtId, date, { forAdmin = false } = {}) {
  const court = await getCourtWithVenue(courtId);
  const cfg = await settings.get('booking', court.venueId);
  const slot = cfg.slotMinutes;
  const openMin = timeToMinutes(court.venue.openTime);
  const closeMin = timeToMinutes(court.venue.closeTime);
  const { start, end } = vnDayRange(date);

  const [bookings, blocks, rules, holiday] = await Promise.all([
    prisma.booking.findMany({
      where: { courtId, status: { in: OCCUPYING }, startAt: { lt: end }, endAt: { gt: start } },
      include: forAdmin ? { customer: { select: { fullName: true, phone: true } } } : undefined,
    }),
    prisma.courtBlock.findMany({ where: { courtId, startAt: { lt: end }, endAt: { gt: start } } }),
    pricing.loadRules(court),
    pricing.isHoliday(date, court.venueId),
  ]);
  const prices = pricing.slotPrices(rules, { date, courtId, holiday, openMin, closeMin, slotMinutes: slot });
  const earliest = dayjs().add(forAdmin ? 0 : cfg.minAdvanceMinutes, 'minute');
  const courtClosed = court.status !== 'ACTIVE' || court.venue.status !== 'ACTIVE';

  const slots = [];
  for (let t = openMin; t + slot <= closeMin; t += slot) {
    const sAt = vnDateTime(date, minutesToTime(t));
    const eAt = sAt.add(slot, 'minute');
    const item = { start: minutesToTime(t), end: minutesToTime(t + slot), status: 'AVAILABLE', price: prices[t] };
    const bk = bookings.find((b) => b.startAt < eAt.toDate() && b.endAt > sAt.toDate());
    const bl = blocks.find((b) => b.startAt < eAt.toDate() && b.endAt > sAt.toDate());
    if (courtClosed) {
      item.status = 'BLOCKED';
      item.reason = court.status === 'MAINTENANCE' ? 'Sân đang bảo trì' : 'Sân ngừng hoạt động';
    } else if (bl) {
      item.status = 'BLOCKED';
      item.reason = bl.reason || (bl.type === 'EVENT' ? 'Sự kiện' : 'Bảo trì');
      if (forAdmin) item.blockId = bl.id;
    } else if (bk) {
      item.status = 'BOOKED';
      if (forAdmin) {
        item.booking = { id: bk.id, code: bk.code, status: bk.status, customerName: bk.customer?.fullName ?? bk.guestName, customerPhone: bk.customer?.phone ?? bk.guestPhone };
      }
    } else if (sAt.isBefore(earliest)) {
      item.status = 'PAST';
    } else if (!prices[t]) {
      item.status = 'CLOSED';
      item.reason = 'Chưa có bảng giá';
    }
    slots.push(item);
  }
  return {
    court: { id: court.id, name: court.name, status: court.status, courtType: court.courtType },
    venue: { id: court.venue.id, name: court.venue.name, openTime: court.venue.openTime, closeTime: court.venue.closeTime },
    date,
    holiday,
    slotMinutes: slot,
    slots,
  };
}

/**
 * Kiểm tra đầu vào + tính giá một yêu cầu đặt sân (không ghi DB).
 * source: 'APP' (khách) | 'COUNTER' (nhân viên tại quầy)
 */
async function buildQuote({ courtId, date, startTime, durationMinutes, promoCode, userId, source = 'APP' }) {
  const court = await getCourtWithVenue(courtId);
  const cfg = await settings.get('booking', court.venueId);
  if (court.venue.status !== 'ACTIVE') throw badRequest('Cơ sở đang ngừng hoạt động', 'VENUE_INACTIVE');
  if (court.status !== 'ACTIVE') throw badRequest(court.status === 'MAINTENANCE' ? 'Sân đang bảo trì' : 'Sân đang ngừng hoạt động', 'COURT_UNAVAILABLE');

  const slot = cfg.slotMinutes;
  const startMin = timeToMinutes(startTime);
  if (startMin % slot !== 0) throw badRequest(`Giờ bắt đầu phải chia hết cho ${slot} phút`, 'INVALID_START');
  if (durationMinutes % slot !== 0) throw badRequest(`Thời lượng phải là bội số của ${slot} phút`, 'INVALID_DURATION');
  if (durationMinutes < cfg.minDurationMinutes || durationMinutes > cfg.maxDurationMinutes) {
    throw badRequest(`Thời lượng từ ${cfg.minDurationMinutes} đến ${cfg.maxDurationMinutes} phút`, 'INVALID_DURATION');
  }
  const openMin = timeToMinutes(court.venue.openTime);
  const closeMin = timeToMinutes(court.venue.closeTime);
  if (startMin < openMin || startMin + durationMinutes > closeMin) {
    throw badRequest(`Ngoài giờ hoạt động (${court.venue.openTime}–${court.venue.closeTime})`, 'OUTSIDE_OPENING_HOURS');
  }

  const startAt = vnDateTime(date, startTime);
  const endAt = startAt.add(durationMinutes, 'minute');
  const now = dayjs();
  if (source === 'APP') {
    if (startAt.isBefore(now.add(cfg.minAdvanceMinutes, 'minute'))) throw badRequest(`Cần đặt trước ít nhất ${cfg.minAdvanceMinutes} phút`, 'TOO_LATE');
    if (startAt.isAfter(now.add(cfg.maxAdvanceDays, 'day'))) throw badRequest(`Chỉ được đặt trước tối đa ${cfg.maxAdvanceDays} ngày`, 'TOO_EARLY');
  } else if (endAt.isBefore(now)) {
    throw badRequest('Không thể đặt cho khung giờ đã qua', 'IN_PAST');
  }

  const [rules, holiday] = await Promise.all([pricing.loadRules(court), pricing.isHoliday(date, court.venueId)]);
  const { subtotal, segments } = pricing.computePrice(rules, { date, courtId, holiday, startMin, durationMinutes, slotMinutes: slot });
  const { promotion, discount } = await pricing.evaluatePromotion(promoCode, { subtotal, userId, venueId: court.venueId });
  const total = subtotal - discount;
  const deposit = cfg.depositPercent > 0 ? Math.ceil((total * cfg.depositPercent) / 100 / 1000) * 1000 : 0;

  // Kiểm tra trước (không khóa) để báo sớm cho người dùng; kiểm tra lại có khóa khi tạo đơn
  const clash = await findClash(prisma, courtId, startAt.toDate(), endAt.toDate());

  return {
    court,
    startAt: startAt.toDate(),
    endAt: endAt.toDate(),
    available: !clash,
    clashReason: clash?.reason,
    quote: {
      courtId,
      courtName: court.name,
      venueName: court.venue.name,
      date,
      startTime,
      endTime: minutesToTime(startMin + durationMinutes),
      durationMinutes,
      holiday,
      segments,
      subtotal,
      discount,
      total,
      deposit: Math.min(deposit, total),
      depositPercent: cfg.depositPercent,
      promotion: promotion ? { id: promotion.id, code: promotion.code, name: promotion.name } : null,
    },
    promotion,
  };
}

/** Tìm xung đột (đơn khác hoặc khóa sân) trong khoảng thời gian */
async function findClash(db, courtId, startAt, endAt, excludeBookingId) {
  const bk = await db.booking.findFirst({
    where: {
      courtId,
      status: { in: OCCUPYING },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
    select: { id: true, code: true },
  });
  if (bk) return { reason: 'Khung giờ đã có người đặt', bookingId: bk.id };
  const bl = await db.courtBlock.findFirst({ where: { courtId, startAt: { lt: endAt }, endAt: { gt: startAt } } });
  if (bl) return { reason: `Sân bị khóa: ${bl.reason || bl.type}`, blockId: bl.id };
  return null;
}

/** Khóa hàng Court (SELECT ... FOR UPDATE) để tuần tự hóa mọi thao tác đặt trên cùng sân */
async function lockCourt(tx, courtId) {
  await tx.$queryRaw`SELECT id FROM Court WHERE id = ${courtId} FOR UPDATE`;
}

/**
 * Tạo đơn đặt sân an toàn, chống đặt trùng:
 *  1) mở transaction, khóa hàng Court bằng SELECT ... FOR UPDATE
 *  2) kiểm tra lại xung đột với đơn/khóa sân khác
 *  3) khóa & kiểm tra lại lượt dùng khuyến mãi
 *  4) ghi đơn + giá chốt + log
 * Hai request đồng thời cho cùng sân sẽ bị xếp hàng ở bước 1, request sau thấy xung đột và bị từ chối (409).
 */
async function createBooking({ actor, customerId, guestName, guestPhone, courtId, date, startTime, durationMinutes, note, promoCode, paymentMethod = 'CASH', source }) {
  const courtInfo = await getCourtWithVenue(courtId);
  const venueId = courtInfo.venueId;
  const cfg = await settings.get('booking', venueId);

  if (customerId) {
    const customer = await prisma.user.findUnique({ where: { id: customerId } });
    if (!customer || customer.role !== 'CUSTOMER') throw badRequest('Khách hàng không hợp lệ');
    if (customer.status === 'LOCKED') throw forbidden('Tài khoản khách đang bị khóa', 'ACCOUNT_LOCKED');
    if (customer.status === 'RESTRICTED') {
      const activeCount = await prisma.booking.count({ where: { customerId, status: { in: ACTIVE } } });
      if (activeCount >= 1) throw forbidden('Tài khoản đang bị hạn chế: chỉ được giữ tối đa 1 đơn chưa hoàn thành', 'ACCOUNT_RESTRICTED');
    }
    // Khóa / hạn chế riêng tại cơ sở này (do quản lý cơ sở quyết định)
    const vs = await prisma.customerVenueStatus.findUnique({ where: { userId_venueId: { userId: customerId, venueId } } });
    if (vs?.status === 'LOCKED') {
      throw forbidden(`Tài khoản không được đặt sân tại ${courtInfo.venue.name}${vs.reason ? `: ${vs.reason}` : ''}`, 'VENUE_LOCKED');
    }
    if (vs?.status === 'RESTRICTED') {
      const activeAtVenue = await prisma.booking.count({ where: { customerId, status: { in: ACTIVE }, court: { venueId } } });
      if (activeAtVenue >= 1) throw forbidden(`Tài khoản đang bị hạn chế tại ${courtInfo.venue.name}: chỉ được giữ tối đa 1 đơn chưa hoàn thành`, 'VENUE_RESTRICTED');
    }
  }

  const q = await buildQuote({ courtId, date, startTime, durationMinutes, promoCode, userId: customerId, source });
  if (!q.available) throw conflict(q.clashReason || 'Khung giờ không còn trống', 'SLOT_TAKEN');

  const initialStatus = source === 'COUNTER' || !cfg.requireConfirm ? 'CONFIRMED' : 'PENDING';

  const booking = await prisma.$transaction(
    async (tx) => {
      await lockCourt(tx, courtId);
      const clash = await findClash(tx, courtId, q.startAt, q.endAt);
      if (clash) throw conflict(clash.reason, 'SLOT_TAKEN');

      if (q.promotion) {
        await tx.$queryRaw`SELECT id FROM Promotion WHERE id = ${q.promotion.id} FOR UPDATE`;
        const fresh = await tx.promotion.findUnique({ where: { id: q.promotion.id } });
        if (fresh.usageLimit != null && fresh.usedCount >= fresh.usageLimit) throw badRequest('Mã giảm giá đã hết lượt sử dụng', 'PROMO_EXHAUSTED');
      }

      let code = bookingCode();
      while (await tx.booking.findUnique({ where: { code } })) code = bookingCode();

      const created = await tx.booking.create({
        data: {
          code,
          customerId: customerId || null,
          guestName: customerId ? null : guestName,
          guestPhone: customerId ? null : guestPhone,
          courtId,
          startAt: q.startAt,
          endAt: q.endAt,
          durationMinutes,
          priceBreakdown: { segments: q.quote.segments, holiday: q.quote.holiday, depositPercent: q.quote.depositPercent },
          subtotal: q.quote.subtotal,
          discount: q.quote.discount,
          total: q.quote.total,
          deposit: q.quote.deposit,
          promotionId: q.promotion?.id ?? null,
          paymentMethod,
          status: initialStatus,
          note: note || null,
          createdById: actor?.id ?? null,
        },
      });
      if (q.promotion) {
        await tx.promotionUsage.create({ data: { promotionId: q.promotion.id, userId: customerId || null, bookingId: created.id } });
        await tx.promotion.update({ where: { id: q.promotion.id }, data: { usedCount: { increment: 1 } } });
      }
      await tx.bookingLog.create({
        data: { bookingId: created.id, action: 'CREATE', toStatus: initialStatus, actorId: actor?.id ?? null, detail: { source, total: created.total } },
      });
      return created;
    },
    { timeout: 15000 }
  );

  const full = present(await prisma.booking.findUnique({ where: { id: booking.id }, include: bookingInclude }));
  if (customerId) {
    await notify(customerId, {
      type: 'BOOKING_CREATED',
      bookingId: booking.id,
      venueId: full.court.venueId,
      title: initialStatus === 'PENDING' ? 'Đặt sân thành công — chờ xác nhận' : 'Đặt sân thành công',
      body: `Mã ${full.code}: ${full.court.name} (${full.court.venue.name}), ${full.startTime}–${full.endTime} ngày ${toVN(full.startAt).format('DD/MM/YYYY')}.`,
    });
  }
  return full;
}

// ----------------------- Chuyển trạng thái -----------------------

const TRANSITIONS = {
  confirm: { from: ['PENDING'], to: 'CONFIRMED' },
  reject: { from: ['PENDING'], to: 'REJECTED', reasonRequired: true },
  checkIn: { from: ['CONFIRMED'], to: 'CHECKED_IN' },
  start: { from: ['CONFIRMED', 'CHECKED_IN'], to: 'IN_USE' },
  complete: { from: ['CHECKED_IN', 'IN_USE'], to: 'COMPLETED' },
  cancel: { from: ['PENDING', 'CONFIRMED', 'CHECKED_IN'], to: 'CANCELLED', reasonRequired: true },
};

const NOTIFY_ON = {
  CONFIRMED: { type: 'BOOKING_CONFIRMED', title: 'Đơn đặt sân đã được xác nhận' },
  REJECTED: { type: 'BOOKING_REJECTED', title: 'Đơn đặt sân bị từ chối' },
  CANCELLED: { type: 'BOOKING_CANCELLED', title: 'Đơn đặt sân đã bị hủy' },
  COMPLETED: { type: 'BOOKING_COMPLETED', title: 'Cảm ơn bạn đã chơi! Hãy đánh giá sân nhé' },
};

async function transition(bookingId, action, { actor, reason }) {
  const t = TRANSITIONS[action];
  if (!t) throw badRequest('Thao tác không hợp lệ');
  if (t.reasonRequired && !reason?.trim()) throw badRequest('Vui lòng nhập lý do', 'REASON_REQUIRED');

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Booking WHERE id = ${bookingId} FOR UPDATE`;
    const b = await tx.booking.findUnique({ where: { id: bookingId } });
    if (!b) throw notFound('Không tìm thấy đơn');
    if (!t.from.includes(b.status)) {
      throw badRequest(`Không thể chuyển từ "${STATUS_LABEL[b.status]}" sang "${STATUS_LABEL[t.to]}"`, 'INVALID_TRANSITION');
    }
    const u = await tx.booking.update({ where: { id: b.id }, data: { status: t.to, statusReason: reason || b.statusReason } });
    await tx.bookingLog.create({ data: { bookingId: b.id, action: action.toUpperCase(), fromStatus: b.status, toStatus: t.to, reason, actorId: actor?.id ?? null } });
    return u;
  });

  const full = present(await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude }));
  const n = NOTIFY_ON[t.to];
  if (n && full.customerId) {
    await notify(full.customerId, {
      type: n.type,
      bookingId,
      venueId: full.court.venueId,
      title: n.title,
      body: `Mã ${full.code} — ${full.court.name}, ${full.startTime}–${full.endTime} ${toVN(full.startAt).format('DD/MM/YYYY')}.${reason ? ` Lý do: ${reason}` : ''}${t.to === 'CANCELLED' && full.paidAmount > 0 ? ' Khoản đã thanh toán sẽ được quán liên hệ hoàn trả.' : ''}`,
    });
  }
  return { booking: full, previous: updated };
}

/** Đổi lịch đơn (sân/ngày/giờ/thời lượng) — kiểm tra xung đột trong transaction, tính lại giá */
async function reschedule(bookingId, { actor, courtId, date, startTime, durationMinutes, reason, keepPrice = false }) {
  if (!reason?.trim()) throw badRequest('Vui lòng nhập lý do điều chỉnh', 'REASON_REQUIRED');
  const current = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!current) throw notFound('Không tìm thấy đơn');
  if (!['PENDING', 'CONFIRMED'].includes(current.status)) throw badRequest('Chỉ đổi lịch được đơn đang chờ hoặc đã xác nhận', 'INVALID_TRANSITION');

  const targetCourt = courtId || current.courtId;
  if (targetCourt !== current.courtId) {
    const [from, to] = await Promise.all([prisma.court.findUnique({ where: { id: current.courtId } }), prisma.court.findUnique({ where: { id: targetCourt } })]);
    if (!to) throw notFound('Không tìm thấy sân');
    if (from.venueId !== to.venueId) throw badRequest('Chỉ được đổi sang sân trong cùng cơ sở', 'OTHER_VENUE');
  }
  const q = await buildQuote({ courtId: targetCourt, date, startTime, durationMinutes, userId: current.customerId, source: 'COUNTER' });

  const before = present(await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude }));

  await prisma.$transaction(async (tx) => {
    // khóa theo thứ tự id để tránh deadlock khi đổi sang sân khác
    const ids = [...new Set([current.courtId, targetCourt])].sort((a, b) => a - b);
    for (const id of ids) await lockCourt(tx, id);
    const clash = await findClash(tx, targetCourt, q.startAt, q.endAt, bookingId);
    if (clash) throw conflict(clash.reason, 'SLOT_TAKEN');

    const data = { courtId: targetCourt, startAt: q.startAt, endAt: q.endAt, durationMinutes, statusReason: reason, reminderSentAt: null };
    if (!keepPrice) {
      const total = Math.max(0, q.quote.subtotal - current.discount);
      Object.assign(data, {
        subtotal: q.quote.subtotal,
        total,
        deposit: Math.min(current.deposit, total),
        priceBreakdown: { segments: q.quote.segments, holiday: q.quote.holiday, depositPercent: q.quote.depositPercent },
      });
    }
    const u = await tx.booking.update({ where: { id: bookingId }, data });
    await tx.bookingLog.create({
      data: {
        bookingId,
        action: 'RESCHEDULE',
        fromStatus: current.status,
        toStatus: current.status,
        reason,
        actorId: actor?.id ?? null,
        detail: { from: { courtId: current.courtId, startAt: current.startAt, endAt: current.endAt, total: current.total }, to: { courtId: targetCourt, startAt: q.startAt, endAt: q.endAt, total: u.total } },
      },
    });
    await recalcPayment(tx, bookingId);
  });

  const full = present(await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude }));
  if (full.customerId) {
    await notify(full.customerId, {
      type: 'BOOKING_CHANGED',
      bookingId,
      venueId: full.court.venueId,
      title: 'Lịch đặt sân đã được thay đổi',
      body: `Mã ${full.code}: từ ${before.court.name} ${before.startTime}–${before.endTime} ${toVN(before.startAt).format('DD/MM')} → ${full.court.name} ${full.startTime}–${full.endTime} ${toVN(full.startAt).format('DD/MM/YYYY')}. Lý do: ${reason}`,
    });
  }
  return full;
}

/** Tính lại số tiền đã trả và trạng thái thanh toán từ các giao dịch thành công */
async function recalcPayment(tx, bookingId) {
  const b = await tx.booking.findUnique({ where: { id: bookingId } });
  const agg = await tx.payment.aggregate({ where: { bookingId, status: 'SUCCESS' }, _sum: { amount: true } });
  const paid = agg._sum.amount || 0;
  let paymentStatus = b.paymentStatus === 'REFUNDED' ? 'REFUNDED' : paid <= 0 ? 'UNPAID' : paid >= b.total ? 'PAID' : 'DEPOSIT_PAID';
  return tx.booking.update({ where: { id: bookingId }, data: { paidAmount: paid, paymentStatus } });
}

module.exports = {
  OCCUPYING,
  ACTIVE,
  STATUS_LABEL,
  bookingInclude,
  present,
  courtAvailability,
  buildQuote,
  findClash,
  createBooking,
  transition,
  reschedule,
  recalcPayment,
};
