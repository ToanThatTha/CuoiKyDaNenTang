// Kiểm thử tích hợp end-to-end. Yêu cầu: server đang chạy và đã seed dữ liệu mẫu.
//   npm run db:seed && npm run dev   (terminal 1)
//   npm test                          (terminal 2)
const { test, before } = require('node:test');
const assert = require('node:assert/strict');

const API = process.env.API_URL || 'http://localhost:4000/api';
const dayjs = require('dayjs');
const DATE = dayjs().add(5, 'day').format('YYYY-MM-DD');

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  if (raw) return res;
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const tokens = {};
let venue;
let court;

before(async () => {
  for (const [k, identifier, password, scope] of [
    ['customer', 'khach@gmail.com', 'Khach@123', 'customer'],
    ['customer2', '0912345678', 'Khach@123', 'customer'],
    ['staff', 'staff@shuttleup.vn', 'Staff@123', 'admin'],
    ['manager', 'quanly.nhs@shuttleup.vn', 'Quanly@123', 'admin'], // quản lý cơ sở Ngũ Hành Sơn
    ['managerHC', 'quanly.hc@shuttleup.vn', 'Quanly@123', 'admin'], // quản lý cơ sở Hải Châu
    ['staffHC', 'staff.hc@shuttleup.vn', 'Staff@123', 'admin'],
    ['admin', 'admin@shuttleup.vn', 'Admin@123', 'admin'], // quản trị toàn hệ thống
  ]) {
    const r = await call('POST', '/auth/login', { body: { identifier, password, scope } });
    assert.equal(r.status, 200, `login ${k}: ${JSON.stringify(r.data)}`);
    tokens[k] = r.data.accessToken;
    tokens[k + 'Refresh'] = r.data.refreshToken;
  }
  const v = await call('GET', '/venues');
  venue = v.data.items.find((x) => x.name.includes('Ngũ Hành Sơn'));
  const d = await call('GET', `/venues/${venue.id}`);
  court = d.data.courts.find((c) => c.name === 'Sân 2');
});

test('KH01: đăng ký kiểm tra trùng & dữ liệu không hợp lệ', async () => {
  let r = await call('POST', '/auth/register', { body: { fullName: 'A', email: 'x', password: '1' } });
  assert.equal(r.status, 400);
  r = await call('POST', '/auth/register', { body: { fullName: 'Người Trùng', email: 'khach@gmail.com', password: '123456' } });
  assert.equal(r.status, 409);
  assert.equal(r.data.code, 'EMAIL_EXISTS');
  const email = `test${Date.now()}@mail.com`;
  r = await call('POST', '/auth/register', { body: { fullName: 'Người Mới', email, password: '123456' } });
  assert.equal(r.status, 201);
  assert.ok(r.data.accessToken);
});

test('KH01: refresh token xoay vòng, token cũ bị thu hồi', async () => {
  const r1 = await call('POST', '/auth/refresh', { body: { refreshToken: tokens.customer2Refresh } });
  assert.equal(r1.status, 200);
  const r2 = await call('POST', '/auth/refresh', { body: { refreshToken: tokens.customer2Refresh } });
  assert.equal(r2.status, 401);
  tokens.customer2 = r1.data.accessToken;
});

test('KH01: quên & đặt lại mật khẩu bằng OTP', async () => {
  const email = `reset${Date.now()}@mail.com`;
  await call('POST', '/auth/register', { body: { fullName: 'Reset Test', email, password: 'oldpass' } });
  const f = await call('POST', '/auth/forgot-password', { body: { identifier: email } });
  assert.equal(f.status, 200);
  assert.match(f.data.devOtp, /^\d{6}$/);
  const bad = await call('POST', '/auth/reset-password', { body: { identifier: email, otp: '000000' === f.data.devOtp ? '111111' : '000000', newPassword: 'newpass' } });
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/auth/reset-password', { body: { identifier: email, otp: f.data.devOtp, newPassword: 'newpass' } });
  assert.equal(ok.status, 200);
  const login = await call('POST', '/auth/login', { body: { identifier: email, password: 'newpass' } });
  assert.equal(login.status, 200);
});

test('KH02: tìm kiếm, lọc, sắp xếp theo khoảng cách', async () => {
  let r = await call('GET', '/venues?q=Hải Châu');
  assert.equal(r.data.items.length, 1);
  r = await call('GET', `/venues?lat=15.975&lng=108.253&sort=distance`);
  assert.ok(r.data.items[0].distanceKm <= r.data.items[1].distanceKm);
  r = await call('GET', `/venues?amenities=${encodeURIComponent('Máy lạnh')}`);
  assert.ok(r.data.items.every((v) => v.amenities.includes('Máy lạnh')));
  r = await call('GET', `/venues/${venue.id}`);
  assert.ok(r.data.priceTable.length >= 4);
  assert.ok(r.data.rules);
});

test('KH04: lịch trống + giá theo khung giờ, sân bảo trì bị khóa', async () => {
  const r = await call('GET', `/courts/${court.id}/availability?date=${DATE}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.slots[0].start, '05:30');
  const isWeekend = [0, 6].includes(dayjs(DATE).day());
  const morning = r.data.slots.find((s) => s.start === '10:00');
  assert.equal(morning.price.pricePerHour, isWeekend ? 100000 : 60000);
  const v2 = (await call('GET', '/venues?q=Hải Châu')).data.items[0];
  const a2 = await call('GET', `/venues/${v2.id}/availability?date=${DATE}`);
  const maint = a2.data.courts.find((c) => c.court.status === 'MAINTENANCE');
  assert.ok(maint.slots.every((s) => s.status === 'BLOCKED'));
});

test('KH04/KH05: báo giá có khuyến mãi; từ chối ngoài giờ & sai bước', async () => {
  let r = await call('POST', '/bookings/quote', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '15:00', durationMinutes: 120, promoCode: 'GIAM10' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.subtotal, r.data.segments.reduce((s, x) => s + x.amount, 0));
  assert.ok(r.data.discount > 0 && r.data.discount <= 30000);
  r = await call('POST', '/bookings/quote', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '22:00', durationMinutes: 60 } });
  assert.equal(r.data.code, 'OUTSIDE_OPENING_HOURS');
  r = await call('POST', '/bookings/quote', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '10:15', durationMinutes: 60 } });
  assert.equal(r.data.code, 'INVALID_START');
});

test('KH05: chống đặt trùng — 10 request đồng thời chỉ 1 thành công', async () => {
  const body = { courtId: court.id, date: DATE, startTime: '10:00', durationMinutes: 60 };
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => call('POST', '/bookings', { token: i % 2 ? tokens.customer : tokens.customer2, body })));
  const ok = results.filter((r) => r.status === 201);
  const clash = results.filter((r) => r.status === 409);
  assert.equal(ok.length, 1, JSON.stringify(results.map((r) => r.status)));
  assert.equal(clash.length, 9);
  // khung giờ chồng lấn một phần cũng bị chặn
  const partial = await call('POST', '/bookings', { token: tokens.customer, body: { ...body, startTime: '10:30' } });
  assert.equal(partial.status, 409);
  const a = await call('GET', `/courts/${court.id}/availability?date=${DATE}`);
  assert.equal(a.data.slots.find((s) => s.start === '10:00').status, 'BOOKED');
});

test('KH06: thanh toán online (cổng giả lập ký HMAC) → backend xác minh, chống giả mạo', async () => {
  const b = await call('POST', '/bookings', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '12:00', durationMinutes: 60, paymentMethod: 'VNPAY' } });
  assert.equal(b.status, 201);
  assert.equal(b.data.status, 'PENDING');
  const p = await call('POST', '/payments/vnpay/create', { token: tokens.customer, body: { bookingId: b.data.id, purpose: 'DEPOSIT' } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  assert.equal(p.data.amount, b.data.deposit);

  // Giả mạo: sửa số tiền → chữ ký sai
  const gw = await fetch(p.data.paymentUrl).then((r) => r.text());
  const successLink = gw.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
  const tampered = successLink.replace(/vnp_Amount=\d+/, 'vnp_Amount=100');
  const t = await fetch(tampered).then((r) => r.text());
  assert.match(t, /Chữ ký không hợp lệ/);
  let st = await call('GET', `/payments/${p.data.txnRef}/status`, { token: tokens.customer });
  assert.equal(st.data.status, 'PENDING');

  // Hợp lệ
  const okPage = await fetch(successLink).then((r) => r.text());
  assert.match(okPage, /Thanh toán thành công/);
  st = await call('GET', `/payments/${p.data.txnRef}/status`, { token: tokens.customer });
  assert.equal(st.data.status, 'SUCCESS');
  assert.equal(st.data.booking.paymentStatus, 'DEPOSIT_PAID');
  assert.equal(st.data.booking.status, 'CONFIRMED'); // tự xác nhận khi đã thanh toán online
  assert.ok(st.data.receiptNo);

  // IPN gọi lại (idempotent) → 02
  const ipn = await call('GET', `/payments/vnpay/ipn?${successLink.split('?')[1]}`);
  assert.equal(ipn.data.RspCode, '02');

  // Nhân viên không được hủy giao dịch online đã xác minh
  const list = await call('GET', `/admin/payments?bookingId=${b.data.id}`, { token: tokens.manager });
  const online = list.data.items.find((x) => x.method === 'VNPAY' && x.status === 'SUCCESS');
  const v = await call('POST', `/admin/payments/${online.id}/void`, { token: tokens.manager, body: { reason: 'thử' } });
  assert.equal(v.status, 403);

  // Khách không được tự hủy đơn đã thanh toán
  const c = await call('POST', `/bookings/my/${b.data.id}/cancel`, { token: tokens.customer, body: { reason: 'bận' } });
  assert.equal(c.data.code, 'NEED_APPROVAL');
});

test('NV02/NV03/KH09: quy trình xác nhận → thu tiền → check-in → hoàn thành → đánh giá', async () => {
  const b = await call('POST', '/bookings', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '14:00', durationMinutes: 90, note: 'Cho mượn 2 vợt' } });
  assert.equal(b.status, 201);
  const id = b.data.id;

  let r = await call('POST', `/reviews`, { token: tokens.customer, body: { bookingId: id, rating: 5 } });
  assert.equal(r.data.code, 'NOT_COMPLETED');

  const found = await call('GET', `/admin/bookings?q=${b.data.code}`, { token: tokens.staff });
  assert.equal(found.data.items[0].id, id);

  r = await call('POST', `/admin/bookings/${id}/reject`, { token: tokens.staff, body: {} });
  assert.equal(r.data.code, 'REASON_REQUIRED');
  r = await call('POST', `/admin/bookings/${id}/confirm`, { token: tokens.staff });
  assert.equal(r.data.status, 'CONFIRMED');
  r = await call('POST', `/admin/bookings/${id}/payments`, { token: tokens.staff, body: { amount: b.data.total + 1000, method: 'CASH' } });
  assert.equal(r.data.code, 'INVALID_AMOUNT');
  r = await call('POST', `/admin/bookings/${id}/payments`, { token: tokens.staff, body: { amount: b.data.total, method: 'CASH' } });
  assert.equal(r.status, 201);
  assert.equal(r.data.booking.paymentStatus, 'PAID');
  r = await call('POST', `/admin/bookings/${id}/complete`, { token: tokens.staff });
  assert.equal(r.data.code, 'INVALID_TRANSITION');
  for (const a of ['check-in', 'start', 'complete']) {
    r = await call('POST', `/admin/bookings/${id}/${a}`, { token: tokens.staff });
    assert.equal(r.status, 200, `${a}: ${JSON.stringify(r.data)}`);
  }
  assert.equal(r.data.status, 'COMPLETED');

  r = await call('POST', `/reviews`, { token: tokens.customer, body: { bookingId: id, rating: 4, comment: 'Tốt' } });
  assert.equal(r.status, 201);
  r = await call('POST', `/reviews`, { token: tokens.customer, body: { bookingId: id, rating: 4 } });
  assert.equal(r.status, 409);
  r = await call('POST', `/reviews`, { token: tokens.customer2, body: { bookingId: id, rating: 1 } });
  assert.equal(r.status, 403);

  const n = await call('GET', '/notifications', { token: tokens.customer });
  const types = n.data.items.filter((x) => x.bookingId === id).map((x) => x.type);
  for (const t of ['BOOKING_CREATED', 'BOOKING_CONFIRMED', 'PAYMENT_SUCCESS', 'BOOKING_COMPLETED']) assert.ok(types.includes(t), `thiếu thông báo ${t}`);
});

test('QL03: khóa sân kiểm tra xung đột, hủy đơn bị ảnh hưởng khi xác nhận', async () => {
  const b = await call('POST', '/bookings', { token: tokens.customer2, body: { courtId: court.id, date: DATE, startTime: '08:00', durationMinutes: 60 } });
  assert.equal(b.status, 201);
  const payload = { courtIds: [court.id], type: 'MAINTENANCE', startDate: DATE, startTime: '07:00', endDate: DATE, endTime: '09:00', reason: 'Sửa đèn' };
  let r = await call('POST', '/admin/blocks', { token: tokens.manager, body: payload });
  assert.equal(r.status, 409);
  assert.equal(r.data.details.affected[0].id, b.data.id);
  r = await call('POST', '/admin/blocks', { token: tokens.staff, body: payload });
  assert.equal(r.status, 403); // nhân viên không có quyền courts.manage
  r = await call('POST', '/admin/blocks', { token: tokens.manager, body: { ...payload, conflictAction: 'cancel' } });
  assert.equal(r.status, 201);
  assert.deepEqual(r.data.cancelledBookings, [b.data.code]);
  const nb = await call('POST', '/bookings', { token: tokens.customer2, body: { courtId: court.id, date: DATE, startTime: '08:00', durationMinutes: 60 } });
  assert.equal(nb.status, 409);
});

test('NV02: đổi lịch kiểm tra xung đột & tính lại giá; khách tự hủy', async () => {
  const b = await call('POST', '/bookings', { token: tokens.customer2, body: { courtId: court.id, date: DATE, startTime: '16:00', durationMinutes: 60 } });
  let r = await call('POST', `/admin/bookings/${b.data.id}/reschedule`, { token: tokens.staff, body: { date: DATE, startTime: '10:00', durationMinutes: 60, reason: 'Khách xin đổi' } });
  assert.equal(r.status, 409);
  r = await call('POST', `/admin/bookings/${b.data.id}/reschedule`, { token: tokens.staff, body: { date: DATE, startTime: '06:00', durationMinutes: 60, reason: 'Khách xin đổi' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.startTime, '06:00');
  const c = await call('POST', `/bookings/my/${b.data.id}/cancel`, { token: tokens.customer2, body: { reason: 'Đổi kế hoạch' } });
  assert.equal(c.data.status, 'CANCELLED');
});

test('NV04: yêu cầu hủy → chuyển quản lý → phê duyệt', async () => {
  const mine = await call('GET', '/bookings/my?type=upcoming', { token: tokens.customer });
  const paid = mine.data.items.find((x) => x.paidAmount > 0 && x.date === DATE);
  let r = await call('POST', `/bookings/my/${paid.id}/requests`, { token: tokens.customer, body: { type: 'CANCEL', content: 'Bị ốm, xin hủy' } });
  assert.equal(r.status, 201);
  const reqId = r.data.id;
  r = await call('POST', `/admin/support-requests/${reqId}/resolve`, { token: tokens.staff });
  assert.equal(r.status, 403);
  r = await call('POST', `/admin/support-requests/${reqId}/escalate`, { token: tokens.staff });
  assert.equal(r.data.status, 'ESCALATED');
  r = await call('POST', `/admin/support-requests/${reqId}/approve`, { token: tokens.staff });
  assert.equal(r.status, 403);
  r = await call('POST', `/admin/support-requests/${reqId}/approve`, { token: tokens.manager, body: { note: 'OK' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.booking.status, 'CANCELLED');
  r = await call('POST', `/admin/bookings/${paid.id}/refund`, { token: tokens.manager, body: { note: 'Đã chuyển khoản hoàn cọc' } });
  assert.equal(r.data.paymentStatus, 'REFUNDED');
});

test('QL01/QL06: dashboard, báo cáo, xuất Excel/CSV', async () => {
  let r = await call('GET', '/admin/dashboard', { token: tokens.manager });
  assert.equal(r.status, 200);
  assert.equal(r.data.courts.active, 4); // quản lý chỉ thấy sân của cơ sở mình
  const all = await call('GET', '/admin/dashboard', { token: tokens.admin });
  assert.ok(all.data.courts.active >= 6);
  assert.equal(r.data.revenueSeries.length, 7);
  r = await call('GET', '/admin/reports/revenue?groupBy=month', { token: tokens.manager });
  assert.ok(r.data.totals.revenue > 0);
  r = await call('GET', '/admin/reports/courts', { token: tokens.manager });
  assert.ok(r.data.some((c) => c.occupancyRate > 0));
  const x = await call('GET', '/admin/reports/export?format=xlsx', { token: tokens.manager, raw: true });
  assert.match(x.headers.get('content-type'), /spreadsheetml/);
  const buf = Buffer.from(await x.arrayBuffer());
  assert.equal(buf.subarray(0, 2).toString(), 'PK');
  const csv = await call('GET', '/admin/reports/export?format=csv', { token: tokens.manager, raw: true });
  assert.match(await csv.text(), /Doanh thu/);
  r = await call('GET', '/admin/dashboard', { token: tokens.staff });
  assert.equal(r.status, 403);
});

test('QL07/QL09: phân quyền nhân viên, nhật ký thao tác, cấu hình', async () => {
  let r = await call('GET', '/admin/staff', { token: tokens.staff });
  assert.equal(r.status, 403);
  const email = `nv${Date.now()}@shuttleup.vn`;
  r = await call('POST', '/admin/staff', { token: tokens.manager, body: { fullName: 'NV Thu ngân', email, password: '123456', permissions: ['payments.view', 'payments.collect'] } });
  assert.equal(r.status, 201);
  const login = await call('POST', '/auth/login', { body: { identifier: email, password: '123456', scope: 'admin' } });
  assert.deepEqual(login.data.user.permissions, ['payments.view', 'payments.collect']);
  r = await call('GET', '/admin/bookings', { token: login.data.accessToken });
  assert.equal(r.status, 403);
  r = await call('GET', '/admin/payments', { token: login.data.accessToken });
  assert.equal(r.status, 200);
  r = await call('PATCH', `/admin/staff/${login.data.user.id}/status`, { token: tokens.manager, body: { status: 'LOCKED', reason: 'Nghỉ việc' } });
  r = await call('GET', '/admin/payments', { token: login.data.accessToken });
  assert.equal(r.status, 403);
  r = await call('GET', '/admin/audit-logs?action=STAFF', { token: tokens.manager });
  assert.ok(r.data.items.some((l) => l.action === 'STAFF_LOCK'));
  r = await call('PUT', '/admin/settings/booking', { token: tokens.manager, body: { depositPercent: 150 } });
  assert.equal(r.status, 400);
  r = await call('PUT', '/admin/settings/notification', { token: tokens.manager, body: { reminderMinutesBefore: 90 } });
  assert.equal(r.data.reminderMinutesBefore, 90);
});

test('QL08: khóa tài khoản khách chặn đăng nhập', async () => {
  const email = `lock${Date.now()}@mail.com`;
  const reg = await call('POST', '/auth/register', { body: { fullName: 'Sẽ Bị Khóa', email, password: '123456' } });
  let r = await call('PATCH', `/admin/customers/${reg.data.user.id}/status`, { token: tokens.admin, body: { status: 'LOCKED', reason: 'Bùng sân nhiều lần' } });
  assert.equal(r.data.status, 'LOCKED');
  r = await call('POST', '/auth/login', { body: { identifier: email, password: '123456' } });
  assert.equal(r.data.code, 'ACCOUNT_LOCKED');
  r = await call('GET', '/me', { token: reg.data.accessToken });
  assert.equal(r.status, 403);
});

test('QL04: giá chốt tại thời điểm đặt không đổi khi cập nhật bảng giá', async () => {
  const b = await call('POST', '/bookings', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '11:00', durationMinutes: 60 } });
  const totalBefore = b.data.total;
  const rules = await call('GET', `/admin/price-rules?venueId=${venue.id}`, { token: tokens.manager });
  const target = rules.data.find((x) => !x.courtId && x.startTime <= '11:00' && x.endTime >= '12:00' && x.daysOfWeek.includes(dayjs(DATE).day()) && !x.applyOnHoliday);
  const { id, venue: _v, court: _c, createdAt, updatedAt, ...rest } = target;
  await call('PUT', `/admin/price-rules/${id}`, { token: tokens.manager, body: { ...rest, pricePerHour: rest.pricePerHour + 50000 } });
  const after = await call('GET', `/bookings/my/${b.data.id}`, { token: tokens.customer });
  assert.equal(after.data.total, totalBefore);
  await call('PUT', `/admin/price-rules/${id}`, { token: tokens.manager, body: rest });
});

// ======================= Phân quyền theo cơ sở =======================
test('Đa cơ sở: quản lý/nhân viên chỉ thấy và thao tác trên cơ sở của mình', async () => {
  const hc = (await call('GET', '/venues?q=Hải Châu')).data.items[0];
  const hcDetail = await call('GET', `/venues/${hc.id}`);
  const hcCourt = hcDetail.data.courts.find((c) => c.status === 'ACTIVE');

  // Một đơn ở cơ sở NHS
  const b = await call('POST', '/bookings', { token: tokens.customer, body: { courtId: court.id, date: DATE, startTime: '21:00', durationMinutes: 60 } });
  assert.equal(b.status, 201, JSON.stringify(b.data));

  // Quản lý & nhân viên Hải Châu không xem/xử lý được đơn của NHS
  let r = await call('GET', `/admin/bookings/${b.data.id}`, { token: tokens.managerHC });
  assert.equal(r.status, 403);
  assert.equal(r.data.code, 'OTHER_VENUE');
  r = await call('POST', `/admin/bookings/${b.data.id}/confirm`, { token: tokens.staffHC });
  assert.equal(r.status, 403);
  r = await call('POST', `/admin/bookings/${b.data.id}/payments`, { token: tokens.staffHC, body: { amount: 1000, method: 'CASH' } });
  assert.equal(r.status, 403);
  // Danh sách đơn chỉ gồm đơn của cơ sở mình, kể cả khi cố truyền venueId khác
  r = await call('GET', `/admin/bookings?pageSize=200&venueId=${venue.id}`, { token: tokens.managerHC });
  assert.ok(r.data.items.length > 0);
  assert.ok(r.data.items.every((x) => x.court.venue.id === hc.id));
  // Không đặt hộ / khóa sân / sửa giá trên sân của cơ sở khác
  r = await call('POST', '/admin/bookings', { token: tokens.staffHC, body: { courtId: court.id, date: DATE, startTime: '13:00', durationMinutes: 60, guestName: 'A B', guestPhone: '0909000111' } });
  assert.equal(r.status, 403);
  r = await call('POST', '/admin/blocks', { token: tokens.managerHC, body: { courtIds: [court.id], startDate: DATE, startTime: '13:00', endDate: DATE, endTime: '14:00', reason: 'test' } });
  assert.equal(r.status, 403);
  r = await call('GET', `/admin/price-rules?venueId=${venue.id}`, { token: tokens.managerHC });
  assert.ok(r.data.every((x) => x.venueId === hc.id));
  // Lịch sân, cơ sở, báo cáo bị giới hạn
  r = await call('GET', `/admin/venues`, { token: tokens.managerHC });
  assert.deepEqual(r.data.map((v) => v.id), [hc.id]);
  r = await call('GET', `/admin/schedule?venueId=${venue.id}&date=${DATE}`, { token: tokens.staffHC });
  assert.ok(r.data.courts.every((c) => c.venueId === hc.id));
  r = await call('GET', '/admin/dashboard', { token: tokens.managerHC });
  assert.equal(r.data.courts.active, 2);
  assert.equal(r.data.courts.maintenance, 1);
  // Quản lý HC vẫn thao tác bình thường trên sân của mình
  r = await call('POST', '/admin/bookings', { token: tokens.staffHC, body: { courtId: hcCourt.id, date: DATE, startTime: '13:00', durationMinutes: 60, guestName: 'Khách HC', guestPhone: '0909000222' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
});

test('Đa cơ sở: quản trị hệ thống tạo cơ sở & quản lý; quản lý chỉ tạo nhân viên cơ sở mình', async () => {
  let r = await call('POST', '/admin/venues', { token: tokens.manager, body: { name: 'Cơ sở lạ', address: '1 Đường A, Đà Nẵng' } });
  assert.equal(r.status, 403);
  r = await call('POST', '/admin/venues', { token: tokens.admin, body: { name: `Cơ sở mới ${Date.now()}`, address: '1 Đường A, Đà Nẵng' } });
  assert.equal(r.status, 201);
  const newVenue = r.data;

  // Mỗi cơ sở chỉ 1 quản lý
  r = await call('POST', '/admin/staff', { token: tokens.admin, body: { fullName: 'QL thứ hai', email: `ql2${Date.now()}@x.vn`, password: '123456', role: 'MANAGER', venueId: venue.id } });
  assert.equal(r.status, 409);
  assert.equal(r.data.code, 'VENUE_HAS_MANAGER');
  r = await call('POST', '/admin/staff', { token: tokens.admin, body: { fullName: 'QL cơ sở mới', email: `qlnew${Date.now()}@x.vn`, password: '123456', role: 'MANAGER', venueId: newVenue.id } });
  assert.equal(r.status, 201);
  const qlNew = await call('POST', '/auth/login', { body: { identifier: r.data.email, password: '123456', scope: 'admin' } });
  assert.equal(qlNew.data.user.venue.id, newVenue.id);
  r = await call('GET', '/admin/bookings', { token: qlNew.data.accessToken });
  assert.equal(r.data.total, 0); // cơ sở mới chưa có đơn, không thấy đơn cơ sở khác

  // Quản lý cố tạo quản lý / gán cơ sở khác → bị ép thành nhân viên của cơ sở mình
  r = await call('POST', '/admin/staff', { token: tokens.managerHC, body: { fullName: 'NV mới HC', email: `nvhc${Date.now()}@x.vn`, password: '123456', role: 'MANAGER', venueId: venue.id } });
  assert.equal(r.status, 201);
  assert.equal(r.data.role, 'STAFF');
  assert.notEqual(r.data.venueId, venue.id);
  // Danh sách nhân viên chỉ gồm người của cơ sở mình
  r = await call('GET', '/admin/staff', { token: tokens.managerHC });
  assert.ok(r.data.every((u) => u.venueId === r.data[0].venueId));
  // Không khóa được nhân viên cơ sở khác
  const nhsStaff = (await call('GET', '/admin/staff', { token: tokens.manager })).data.find((u) => u.role === 'STAFF');
  r = await call('PATCH', `/admin/staff/${nhsStaff.id}/status`, { token: tokens.managerHC, body: { status: 'LOCKED', reason: 'x' } });
  assert.equal(r.status, 403);
});

test('Đa cơ sở: khóa khách tại 1 cơ sở; mã giảm giá riêng cơ sở', async () => {
  const hc = (await call('GET', '/venues?q=Hải Châu')).data.items[0];
  const hcCourt = (await call('GET', `/venues/${hc.id}`)).data.courts.find((c) => c.status === 'ACTIVE');
  const me = await call('GET', '/me', { token: tokens.customer2 });

  let r = await call('PATCH', `/admin/customers/${me.data.id}/status`, { token: tokens.managerHC, body: { status: 'LOCKED', reason: 'Bùng sân' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'ACTIVE'); // tài khoản hệ thống không bị khóa
  r = await call('POST', '/bookings', { token: tokens.customer2, body: { courtId: hcCourt.id, date: DATE, startTime: '15:00', durationMinutes: 60 } });
  assert.equal(r.data.code, 'VENUE_LOCKED');
  r = await call('POST', '/bookings', { token: tokens.customer2, body: { courtId: court.id, date: DATE, startTime: '19:00', durationMinutes: 60 } });
  assert.equal(r.status, 201, JSON.stringify(r.data)); // vẫn đặt được ở cơ sở khác
  r = await call('PATCH', `/admin/customers/${me.data.id}/status`, { token: tokens.managerHC, body: { status: 'ACTIVE' } });
  assert.equal(r.status, 200);

  // SANMOI20K chỉ áp dụng cho cơ sở Ngũ Hành Sơn
  r = await call('POST', '/bookings/quote', { token: tokens.customer, body: { courtId: hcCourt.id, date: DATE, startTime: '06:00', durationMinutes: 120, promoCode: 'SANMOI20K' } });
  assert.equal(r.data.code, 'PROMO_INVALID');
  // Quản lý không sửa được mã toàn hệ thống
  const promos = await call('GET', '/admin/promotions', { token: tokens.managerHC });
  const global = promos.data.find((p) => p.venueId === null);
  r = await call('DELETE', `/admin/promotions/${global.id}`, { token: tokens.managerHC });
  assert.equal(r.status, 403);
  assert.ok(!promos.data.some((p) => p.code === 'SANMOI20K')); // không thấy mã riêng của cơ sở khác
  // Quản lý tạo mã riêng cho cơ sở mình
  r = await call('POST', '/admin/promotions', { token: tokens.managerHC, body: { code: 'HC5K', name: 'HC giảm 5k', discountType: 'FIXED', discountValue: 5000, startDate: dayjs().format('YYYY-MM-DD'), endDate: dayjs().add(10, 'day').format('YYYY-MM-DD') } });
  assert.equal(r.status, 201);
  assert.equal(r.data.venueId, hc.id);
});
