const cron = require('node-cron');
const prisma = require('../lib/prisma');
const settings = require('../lib/settings');
const { notify } = require('../lib/notify');
const { toVN, dayjs } = require('../lib/time');
const { expirePendingPayments } = require('../services/payment.service');

/** KH08 — Nhắc lịch trước giờ chơi (mỗi cơ sở có thể cấu hình số phút nhắc riêng) */
async function sendReminders() {
  const now = dayjs();
  const venues = await prisma.venue.findMany({ select: { id: true } });
  let sent = 0;
  for (const v of venues) {
    const cfg = await settings.get('notification', v.id);
    const due = await prisma.booking.findMany({
      where: {
        status: 'CONFIRMED',
        reminderSentAt: null,
        customerId: { not: null },
        court: { venueId: v.id },
        startAt: { gt: now.toDate(), lte: now.add(cfg.reminderMinutesBefore, 'minute').toDate() },
      },
      include: { court: { include: { venue: true } } },
    });
    for (const b of due) {
      await notify(b.customerId, {
        type: 'REMINDER',
        bookingId: b.id,
        venueId: v.id,
        title: 'Sắp đến giờ chơi!',
        body: `Đơn ${b.code}: ${b.court.name} — ${b.court.venue.name}, bắt đầu lúc ${toVN(b.startAt).format('HH:mm DD/MM')}.`,
      });
      await prisma.booking.update({ where: { id: b.id }, data: { reminderSentAt: new Date() } });
      sent++;
    }
  }
  return sent;
}

/** Đơn chờ xác nhận đã quá giờ bắt đầu → tự hủy, giải phóng sân */
async function expireStalePending() {
  const stale = await prisma.booking.findMany({ where: { status: 'PENDING', startAt: { lt: new Date() } } });
  for (const b of stale) {
    await prisma.booking.update({ where: { id: b.id }, data: { status: 'CANCELLED', statusReason: 'Quá giờ nhưng chưa được xác nhận' } });
    await prisma.bookingLog.create({ data: { bookingId: b.id, action: 'AUTO_CANCEL', fromStatus: 'PENDING', toStatus: 'CANCELLED', reason: 'Quá giờ nhưng chưa được xác nhận' } });
    if (b.customerId) await notify(b.customerId, { type: 'BOOKING_CANCELLED', bookingId: b.id, title: 'Đơn đặt sân đã bị hủy', body: `Đơn ${b.code} chưa được xác nhận trước giờ chơi nên đã tự động hủy.` });
  }
  return stale.length;
}

function startJobs() {
  cron.schedule('* * * * *', async () => {
    try {
      await sendReminders();
      await expirePendingPayments();
      await expireStalePending();
    } catch (e) {
      console.error('[cron]', e.message);
    }
  });
}

module.exports = { startJobs, sendReminders, expireStalePending };
