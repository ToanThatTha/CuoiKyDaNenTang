const prisma = require('./prisma');
const { DEFAULT_STAFF_PERMISSIONS } = require('./permissions');

const DEFAULTS = {
  facility: {
    name: 'Hệ thống sân cầu lông ShuttleUp',
    address: '470 Trần Đại Nghĩa, Ngũ Hành Sơn, Đà Nẵng',
    phone: '0236 000 0000',
    email: 'lienhe@shuttleup.local',
    logoUrl: null,
  },
  booking: {
    slotMinutes: 30, // bước chia khung giờ
    minDurationMinutes: 60,
    maxDurationMinutes: 240,
    minAdvanceMinutes: 30, // đặt trước tối thiểu
    maxAdvanceDays: 14, // đặt trước tối đa
    depositPercent: 30, // % tiền cọc (0 = không cọc)
    cancelBeforeMinutes: 120, // khách tự hủy trước giờ chơi tối thiểu
    requireConfirm: true, // đơn từ app cần nhân viên xác nhận
    autoConfirmOnlinePaid: true, // tự xác nhận khi đã thanh toán online thành công
    pendingExpireMinutes: 20, // giao dịch online chờ quá lâu → thất bại
  },
  notification: {
    reminderMinutesBefore: 60,
    notifyBookingCreated: true,
    notifyStatusChanged: true,
    notifyPayment: true,
    notifyReminder: true,
  },
  guide: {
    bookingGuide: '1. Chọn cơ sở và sân\n2. Chọn ngày, giờ bắt đầu và thời lượng\n3. Kiểm tra giá, nhập mã giảm giá (nếu có)\n4. Xác nhận đặt sân và thanh toán',
    paymentGuide: 'Bạn có thể thanh toán tiền mặt tại quầy hoặc thanh toán trực tuyến qua VNPAY (đặt cọc hoặc toàn bộ).',
    cancellationPolicy: 'Bạn được tự hủy đơn chưa thanh toán trước giờ chơi tối thiểu 2 tiếng. Đơn đã thanh toán cần gửi yêu cầu hủy để quản lý phê duyệt.',
    rules: 'Mang giày chuyên dụng, không hút thuốc trong khu vực sân, giữ gìn vệ sinh chung.',
  },
  rolePermissions: {
    STAFF: DEFAULT_STAFF_PERMISSIONS,
  },
};

// Cấu hình 2 tầng: giá trị toàn hệ thống (key) và giá trị riêng từng cơ sở (key@venueId).
// Các nhóm dưới đây cho phép quản lý cơ sở ghi đè; "facility" chỉ quản trị hệ thống sửa.
const VENUE_KEYS = ['booking', 'notification', 'guide', 'rolePermissions'];

let rowsCache = null;

async function rows() {
  if (!rowsCache) {
    const list = await prisma.setting.findMany();
    rowsCache = Object.fromEntries(list.map((r) => [r.key, r.value]));
  }
  return rowsCache;
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const merge = (base, over) => (over === undefined ? base : isObj(base) && isObj(over) ? { ...base, ...over } : over);

/** Toàn bộ cấu hình; truyền venueId để nhận giá trị đã gộp ghi đè của cơ sở đó */
async function loadAll(venueId) {
  const r = await rows();
  const result = JSON.parse(JSON.stringify(DEFAULTS));
  for (const key of Object.keys(result)) {
    result[key] = merge(result[key], r[key]);
    if (venueId && VENUE_KEYS.includes(key)) result[key] = merge(result[key], r[`${key}@${venueId}`]);
  }
  return result;
}

async function get(key, venueId) {
  const all = await loadAll(venueId);
  return all[key];
}

/** Ghi cấu hình: venueId = null → toàn hệ thống; có venueId → chỉ cơ sở đó */
async function set(key, value, venueId = null) {
  const storeKey = venueId ? `${key}@${venueId}` : key;
  const r = await rows();
  const merged = merge(r[storeKey] ?? (venueId ? undefined : DEFAULTS[key]), value);
  await prisma.setting.upsert({ where: { key: storeKey }, create: { key: storeKey, value: merged }, update: { value: merged } });
  rowsCache = null;
  return get(key, venueId);
}

module.exports = { DEFAULTS, VENUE_KEYS, loadAll, get, set, invalidate: () => (rowsCache = null) };
