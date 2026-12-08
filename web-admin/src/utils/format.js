import dayjs from 'dayjs';

export const money = (v) => `${Number(v || 0).toLocaleString('vi-VN')}đ`;
export const dt = (v) => (v ? dayjs(v).format('DD/MM/YYYY HH:mm') : '');
export const d = (v) => (v ? dayjs(v).format('DD/MM/YYYY') : '');

export const BOOKING_STATUS = {
  PENDING: { label: 'Chờ xác nhận', color: 'gold' },
  CONFIRMED: { label: 'Đã xác nhận', color: 'blue' },
  CHECKED_IN: { label: 'Khách đã đến', color: 'cyan' },
  IN_USE: { label: 'Đang sử dụng', color: 'purple' },
  COMPLETED: { label: 'Hoàn thành', color: 'green' },
  CANCELLED: { label: 'Đã hủy', color: 'default' },
  REJECTED: { label: 'Bị từ chối', color: 'red' },
};
export const PAYMENT_STATUS = {
  UNPAID: { label: 'Chưa thanh toán', color: 'default' },
  DEPOSIT_PAID: { label: 'Đã cọc', color: 'orange' },
  PAID: { label: 'Đã thanh toán', color: 'green' },
  REFUNDED: { label: 'Đã hoàn tiền', color: 'purple' },
};
export const TXN_STATUS = {
  PENDING: { label: 'Chờ xử lý', color: 'gold' },
  SUCCESS: { label: 'Thành công', color: 'green' },
  FAILED: { label: 'Thất bại', color: 'red' },
  VOIDED: { label: 'Đã hủy phiếu', color: 'default' },
};
export const METHOD = { CASH: 'Tiền mặt', VNPAY: 'VNPAY', BANK_TRANSFER: 'Chuyển khoản' };
export const COURT_STATUS = {
  ACTIVE: { label: 'Hoạt động', color: 'green' },
  MAINTENANCE: { label: 'Bảo trì', color: 'orange' },
  INACTIVE: { label: 'Ngừng hoạt động', color: 'default' },
};
export const USER_STATUS = {
  ACTIVE: { label: 'Hoạt động', color: 'green' },
  RESTRICTED: { label: 'Bị hạn chế', color: 'orange' },
  LOCKED: { label: 'Bị khóa', color: 'red' },
};
export const SUPPORT_TYPE = { RESCHEDULE: 'Đổi lịch', CANCEL: 'Hủy lịch', VIOLATION: 'Vi phạm', OTHER: 'Khác' };
export const SUPPORT_STATUS = {
  OPEN: { label: 'Mới', color: 'blue' },
  ESCALATED: { label: 'Chờ quản lý duyệt', color: 'gold' },
  APPROVED: { label: 'Đã duyệt', color: 'green' },
  REJECTED: { label: 'Từ chối', color: 'red' },
  RESOLVED: { label: 'Đã xử lý', color: 'default' },
};
export const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export const durationOptions = (min = 60, max = 240, step = 30) => {
  const out = [];
  for (let m = min; m <= max; m += step) out.push({ value: m, label: m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m / 60} giờ` });
  return out;
};

export const timeOptions = (open = '05:00', close = '23:00', step = 30) => {
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const out = [];
  for (let m = toMin(open); m < toMin(close); m += step) {
    const s = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    out.push({ value: s, label: s });
  }
  return out;
};
