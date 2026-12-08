/* eslint-disable no-console */
// Dữ liệu mẫu: tài khoản, 2 cơ sở tại Đà Nẵng, sân, bảng giá, ngày lễ, khuyến mãi,
// đơn đặt trong 30 ngày qua (để có báo cáo) và vài đơn sắp tới.
const bcrypt = require('bcryptjs');
const prisma = require('../src/lib/prisma');
const { DEFAULTS } = require('../src/lib/settings');
const pricing = require('../src/services/pricing.service');
const { vnDateTime, todayVN, timeToMinutes, dayjs } = require('../src/lib/time');
const { bookingCode, txnRef, receiptNo } = require('../src/lib/codes');

async function reset() {
  // Xóa theo thứ tự phụ thuộc
  await prisma.notification.deleteMany();
  await prisma.review.deleteMany();
  await prisma.supportRequest.deleteMany();
  await prisma.promotionUsage.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.bookingLog.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.customerVenueStatus.deleteMany();
  await prisma.courtBlock.deleteMany();
  await prisma.priceRule.deleteMany();
  await prisma.court.deleteMany();
  await prisma.promotion.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.user.updateMany({ data: { venueId: null } });
  await prisma.venue.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.setting.deleteMany();
}

async function main() {
  await reset();

  for (const [key, value] of Object.entries(DEFAULTS)) await prisma.setting.create({ data: { key, value } });

  const hash = (p) => bcrypt.hash(p, 10);
  // Quản trị toàn hệ thống: tạo cơ sở, cấp tài khoản quản lý cho từng cơ sở
  await prisma.user.create({ data: { fullName: 'Quản trị hệ thống', email: 'admin@shuttleup.vn', phone: '0905000001', role: 'ADMIN', passwordHash: await hash('Admin@123') } });
  const customers = [];
  const customerData = [
    ['Phạm Văn Khách', 'khach@gmail.com', '0901234567'],
    ['Lê Thị Hoa', 'hoa.le@gmail.com', '0912345678'],
    ['Võ Minh Tuấn', 'tuan.vo@gmail.com', '0934567890'],
    ['Đặng Thu Trang', 'trang.dang@gmail.com', '0945678901'],
  ];
  for (const [fullName, email, phone] of customerData) {
    customers.push(await prisma.user.create({ data: { fullName, email, phone, role: 'CUSTOMER', passwordHash: await hash('Khach@123') } }));
  }

  const v1 = await prisma.venue.create({
    data: {
      name: 'ShuttleUp Ngũ Hành Sơn',
      address: '120 Nam Kỳ Khởi Nghĩa, Hòa Hải, Ngũ Hành Sơn, Đà Nẵng',
      district: 'Ngũ Hành Sơn',
      city: 'Đà Nẵng',
      phone: '0236 3888 001',
      description: 'Cụm 4 sân thảm PVC tiêu chuẩn thi đấu, mái cao 9m, ánh sáng LED chống chói.',
      rules: '• Mang giày đế mềm chuyên dụng\n• Không mang đồ ăn vào khu vực sân\n• Có mặt trước giờ chơi 10 phút\n• Giữ trật tự, vệ sinh chung',
      amenities: ['Wifi', 'Gửi xe', 'Nước uống', 'Phòng thay đồ', 'Cho thuê vợt'],
      latitude: 15.9789,
      longitude: 108.26,
      openTime: '05:30',
      closeTime: '22:30',
    },
  });
  const v2 = await prisma.venue.create({
    data: {
      name: 'ShuttleUp Hải Châu',
      address: '45 Trưng Nữ Vương, Bình Hiên, Hải Châu, Đà Nẵng',
      district: 'Hải Châu',
      city: 'Đà Nẵng',
      phone: '0236 3888 002',
      description: 'Sân sàn gỗ trung tâm thành phố, có máy lạnh, phù hợp nhóm văn phòng.',
      rules: '• Mang giày chuyên dụng\n• Không hút thuốc\n• Hủy lịch vui lòng báo trước 2 tiếng',
      amenities: ['Wifi', 'Gửi xe', 'Máy lạnh', 'Căng tin'],
      latitude: 16.0545,
      longitude: 108.2208,
      openTime: '06:00',
      closeTime: '22:00',
    },
  });

  // Mỗi cơ sở: 1 quản lý + nhân viên riêng, chỉ thao tác được trên cơ sở của mình
  const member = (fullName, email, phone, role, venueId, pw) => prisma.user.create({ data: { fullName, email, phone, role, venueId, passwordHash: pw } });
  const pwManager = await hash('Quanly@123');
  const pwStaff = await hash('Staff@123');
  const manager = await member('Nguyễn Văn Quản', 'quanly.nhs@shuttleup.vn', '0905000011', 'MANAGER', v1.id, pwManager);
  await member('Lê Thị Hà', 'quanly.hc@shuttleup.vn', '0905000021', 'MANAGER', v2.id, pwManager);
  const staff1 = await member('Trần Thị Lễ', 'staff@shuttleup.vn', '0905000002', 'STAFF', v1.id, pwStaff);
  await member('Phan Văn Tân', 'staff2.nhs@shuttleup.vn', '0905000012', 'STAFF', v1.id, pwStaff);
  const staff2 = await member('Hồ Minh Châu', 'staff.hc@shuttleup.vn', '0905000022', 'STAFF', v2.id, pwStaff);
  const staffOf = (venueId) => (venueId === v1.id ? staff1 : staff2);

  const courts1 = [];
  for (let i = 1; i <= 4; i++) courts1.push(await prisma.court.create({ data: { venueId: v1.id, name: `Sân ${i}`, courtType: 'Thảm PVC' } }));
  const courts2 = [];
  for (let i = 1; i <= 3; i++) courts2.push(await prisma.court.create({ data: { venueId: v2.id, name: `Sân ${String.fromCharCode(64 + i)}`, courtType: 'Sàn gỗ', status: i === 3 ? 'MAINTENANCE' : 'ACTIVE' } }));

  const rule = (venueId, name, daysOfWeek, startTime, endTime, pricePerHour, extra = {}) => prisma.priceRule.create({ data: { venueId, name, daysOfWeek, startTime, endTime, pricePerHour, ...extra } });
  for (const v of [v1, v2]) {
    const base = v.id === v1.id ? 0 : 10000;
    await rule(v.id, 'Ngày thường — giờ thấp điểm', '1,2,3,4,5', v.openTime, '16:00', 60000 + base);
    await rule(v.id, 'Ngày thường — giờ cao điểm', '1,2,3,4,5', '16:00', v.closeTime, 90000 + base, { isPeak: true });
    await rule(v.id, 'Cuối tuần', '0,6', v.openTime, v.closeTime, 100000 + base, { isPeak: true });
    await rule(v.id, 'Ngày lễ', '0,1,2,3,4,5,6', v.openTime, v.closeTime, 120000 + base, { applyOnHoliday: true, priority: 10 });
  }
  // Giá riêng cho Sân 1 (sân VIP) giờ cao điểm ngày thường
  await prisma.priceRule.create({ data: { venueId: v1.id, courtId: courts1[0].id, name: 'Sân 1 VIP — cao điểm', daysOfWeek: '1,2,3,4,5', startTime: '16:00', endTime: '22:30', pricePerHour: 110000, isPeak: true, priority: 5 } });

  const year = dayjs().year();
  for (const [d, name] of [
    [`${year}-01-01`, 'Tết Dương lịch'],
    [`${year}-04-30`, 'Giải phóng miền Nam'],
    [`${year}-05-01`, 'Quốc tế Lao động'],
    [`${year}-09-02`, 'Quốc khánh'],
    [`${year + 1}-01-01`, 'Tết Dương lịch'],
  ]) {
    await prisma.holiday.create({ data: { date: d, name } });
  }

  await prisma.promotion.create({
    data: { code: 'GIAM10', name: 'Giảm 10% (tối đa 30.000đ)', discountType: 'PERCENT', discountValue: 10, maxDiscount: 30000, minOrderValue: 50000, startDate: dayjs().subtract(30, 'day').toDate(), endDate: dayjs().add(90, 'day').toDate(), usageLimit: 500, perUserLimit: 3 },
  });
  await prisma.promotion.create({
    data: { venueId: v1.id, code: 'SANMOI20K', name: 'Giảm 20.000đ cho đơn từ 150.000đ', discountType: 'FIXED', discountValue: 20000, minOrderValue: 150000, startDate: dayjs().subtract(7, 'day').toDate(), endDate: dayjs().add(60, 'day').toDate(), usageLimit: 100, perUserLimit: 1 },
  });

  // --- Đơn đặt lịch sử & sắp tới ---
  const allCourts = [...courts1, ...courts2.slice(0, 2)];
  const today = todayVN();
  const hours = ['06:00', '07:00', '08:00', '09:30', '15:00', '16:30', '17:00', '18:00', '19:00', '20:00'];
  const taken = new Set();
  let n = 0;

  async function addBooking({ dayOffset, court, start, duration, customer, status, payMethod }) {
    const date = dayjs(today).add(dayOffset, 'day').format('YYYY-MM-DD');
    const venue = court.venueId === v1.id ? v1 : v2;
    if (timeToMinutes(start) + duration > timeToMinutes(venue.closeTime) || timeToMinutes(start) < timeToMinutes(venue.openTime)) return null;
    // tránh chồng giờ
    const hh = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    for (let t = timeToMinutes(start); t < timeToMinutes(start) + duration; t += 30) if (taken.has(`${court.id}|${date}|${hh(t)}`)) return null;
    for (let t = timeToMinutes(start); t < timeToMinutes(start) + duration; t += 30) taken.add(`${court.id}|${date}|${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);

    const rules = await pricing.loadRules(court);
    const holiday = await pricing.isHoliday(date, court.venueId);
    const { subtotal, segments } = pricing.computePrice(rules, { date, courtId: court.id, holiday, startMin: timeToMinutes(start), durationMinutes: duration, slotMinutes: 30 });
    const startAt = vnDateTime(date, start);
    const createdAt = startAt.subtract(1 + (n % 3), 'day').toDate();
    const deposit = Math.ceil((subtotal * 0.3) / 1000) * 1000;
    const b = await prisma.booking.create({
      data: {
        code: bookingCode() + String(n++).padStart(2, '0').slice(-1),
        customerId: customer?.id ?? null,
        guestName: customer ? null : 'Khách vãng lai',
        guestPhone: customer ? null : '0988000111',
        courtId: court.id,
        startAt: startAt.toDate(),
        endAt: startAt.add(duration, 'minute').toDate(),
        durationMinutes: duration,
        priceBreakdown: { segments, holiday, depositPercent: 30 },
        subtotal,
        total: subtotal,
        deposit,
        paymentMethod: payMethod,
        status,
        createdById: customer ? null : staffOf(court.venueId).id,
        createdAt,
        statusReason: status === 'CANCELLED' ? 'Khách bận đột xuất' : null,
      },
    });
    await prisma.bookingLog.create({ data: { bookingId: b.id, action: 'CREATE', toStatus: status, createdAt } });
    if (status === 'COMPLETED' || (status === 'CONFIRMED' && payMethod === 'VNPAY')) {
      const paidAt = status === 'COMPLETED' ? startAt.add(duration, 'minute').toDate() : createdAt;
      const amount = status === 'COMPLETED' ? subtotal : deposit;
      await prisma.payment.create({
        data: {
          bookingId: b.id,
          amount,
          method: payMethod,
          purpose: amount === subtotal ? 'FULL' : 'DEPOSIT',
          status: 'SUCCESS',
          txnRef: txnRef() + n,
          receiptNo: receiptNo() + n,
          verified: payMethod === 'VNPAY',
          gatewayTransactionNo: payMethod === 'VNPAY' ? String(14000000 + n) : null,
          bankCode: payMethod === 'VNPAY' ? 'NCB' : null,
          responseCode: payMethod === 'VNPAY' ? '00' : null,
          collectedById: payMethod === 'CASH' ? staffOf(court.venueId).id : null,
          paidAt,
          createdAt: paidAt,
        },
      });
      await prisma.booking.update({ where: { id: b.id }, data: { paidAmount: amount, paymentStatus: amount >= subtotal ? 'PAID' : 'DEPOSIT_PAID' } });
    }
    return b;
  }

  let completed = [];
  for (let d = -30; d <= -1; d++) {
    const count = 3 + ((d * 7 + 30) % 5);
    for (let i = 0; i < count; i++) {
      const court = allCourts[(i + d + 60) % allCourts.length];
      const start = hours[(i * 3 + d + 90) % hours.length];
      const r = (i + d + 100) % 10;
      const status = r === 0 ? 'CANCELLED' : 'COMPLETED';
      const b = await addBooking({ dayOffset: d, court, start, duration: r % 3 === 0 ? 120 : r % 3 === 1 ? 60 : 90, customer: r === 9 ? null : customers[(i + d + 40) % customers.length], status, payMethod: r % 2 ? 'VNPAY' : 'CASH' });
      if (b && status === 'COMPLETED' && b.customerId) completed.push(b);
    }
  }
  // Sắp tới
  const upcoming = [
    { dayOffset: 0, court: courts1[1], start: '19:00', duration: 90, customer: customers[0], status: 'CONFIRMED', payMethod: 'VNPAY' },
    { dayOffset: 1, court: courts1[0], start: '17:00', duration: 120, customer: customers[0], status: 'PENDING', payMethod: 'CASH' },
    { dayOffset: 1, court: courts1[2], start: '18:00', duration: 60, customer: customers[1], status: 'PENDING', payMethod: 'CASH' },
    { dayOffset: 2, court: courts2[0], start: '07:00', duration: 60, customer: customers[2], status: 'CONFIRMED', payMethod: 'CASH' },
    { dayOffset: 3, court: courts1[3], start: '20:00', duration: 90, customer: customers[3], status: 'CONFIRMED', payMethod: 'VNPAY' },
  ];
  for (const u of upcoming) await addBooking(u);

  // Đánh giá cho một số đơn hoàn thành
  const comments = ['Sân đẹp, ánh sáng tốt!', 'Nhân viên thân thiện, sẽ quay lại.', 'Hơi nóng vào buổi chiều.', 'Giá hợp lý, gửi xe tiện.', 'Thảm hơi trơn, cần vệ sinh thêm.'];
  const seenBooking = new Set();
  for (let i = 0; i < Math.min(12, completed.length); i++) {
    const b = completed[i * 3 % completed.length];
    if (seenBooking.has(b.id)) continue;
    seenBooking.add(b.id);
    const court = allCourts.find((c) => c.id === b.courtId);
    await prisma.review.create({ data: { bookingId: b.id, userId: b.customerId, venueId: court.venueId, courtId: court.id, rating: [5, 4, 5, 3, 4][i % 5], comment: comments[i % comments.length] } });
  }

  // Khóa sân bảo trì mẫu (ngày kia, 6h–8h Sân 4)
  const d2 = dayjs(today).add(2, 'day').format('YYYY-MM-DD');
  await prisma.courtBlock.create({ data: { courtId: courts1[3].id, type: 'MAINTENANCE', startAt: vnDateTime(d2, '06:00').toDate(), endAt: vnDateTime(d2, '08:00').toDate(), reason: 'Thay lưới, vệ sinh thảm', createdById: manager.id } });

  await prisma.notification.create({ data: { userId: customers[0].id, type: 'WELCOME', title: 'Chào mừng đến ShuttleUp!', body: 'Dùng mã GIAM10 để được giảm 10% cho lần đặt sân tiếp theo.' } });

  console.log('✅ Seed xong.');
  console.log('   Quản trị hệ thống : admin@shuttleup.vn / Admin@123');
  console.log('   Quản lý NHS      : quanly.nhs@shuttleup.vn / Quanly@123   (nhân viên: staff@shuttleup.vn, staff2.nhs@shuttleup.vn / Staff@123)');
  console.log('   Quản lý Hải Châu : quanly.hc@shuttleup.vn / Quanly@123    (nhân viên: staff.hc@shuttleup.vn / Staff@123)');
  console.log('   Khách   : khach@gmail.com (hoặc 0901234567) / Khach@123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
