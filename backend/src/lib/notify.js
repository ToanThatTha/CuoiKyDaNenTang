const prisma = require('./prisma');
const settings = require('./settings');

/**
 * Tạo thông báo trong ứng dụng (lưu DB, app Flutter tải về).
 * Điểm mở rộng: nếu tích hợp Firebase Cloud Messaging, gửi push tại pushHook.
 */
let pushHook = null;
const setPushHook = (fn) => (pushHook = fn);

const TYPE_TO_SETTING = {
  BOOKING_CREATED: 'notifyBookingCreated',
  BOOKING_CONFIRMED: 'notifyStatusChanged',
  BOOKING_REJECTED: 'notifyStatusChanged',
  BOOKING_CANCELLED: 'notifyStatusChanged',
  BOOKING_CHANGED: 'notifyStatusChanged',
  BOOKING_COMPLETED: 'notifyStatusChanged',
  PAYMENT_SUCCESS: 'notifyPayment',
  PAYMENT_FAILED: 'notifyPayment',
  REMINDER: 'notifyReminder',
};

/** venueId: dùng cấu hình thông báo riêng của cơ sở (nếu có) */
async function notify(userId, { type, title, body, bookingId, venueId }) {
  if (!userId) return null;
  try {
    const cfg = await settings.get('notification', venueId);
    const key = TYPE_TO_SETTING[type];
    if (key && cfg[key] === false) return null;
    const n = await prisma.notification.create({ data: { userId, type, title, body, bookingId: bookingId ?? null } });
    if (pushHook) pushHook(userId, n).catch((e) => console.error('[push]', e.message));
    return n;
  } catch (e) {
    console.error('[notify] failed', e.message);
    return null;
  }
}

module.exports = { notify, setPushHook };
