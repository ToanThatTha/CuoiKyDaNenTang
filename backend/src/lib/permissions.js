// Danh mục quyền. MANAGER (chủ quán) luôn có toàn quyền.
// STAFF dùng quyền mặc định của vai trò (cấu hình ở Setting "rolePermissions")
// hoặc quyền riêng theo nhiệm vụ (User.permissions) nếu được gán.
const PERMISSIONS = {
  'schedule.view': 'Xem lịch sân',
  'bookings.view': 'Xem đơn đặt sân',
  'bookings.manage': 'Xử lý đơn (xác nhận/từ chối/check-in/hoàn thành/hủy/đổi lịch)',
  'bookings.create': 'Tạo đơn đặt hộ tại quầy',
  'payments.view': 'Xem giao dịch',
  'payments.collect': 'Thu tiền tại quầy',
  'payments.manage': 'Hủy phiếu thu, ghi nhận hoàn tiền',
  'customers.view': 'Tra cứu khách hàng',
  'customers.manage': 'Khóa/hạn chế tài khoản khách',
  'support.handle': 'Tiếp nhận yêu cầu hỗ trợ',
  'support.approve': 'Phê duyệt yêu cầu đổi/hủy lịch',
  'courts.manage': 'Quản lý cơ sở, sân, khóa sân',
  'pricing.manage': 'Quản lý bảng giá, ngày lễ',
  'promotions.manage': 'Quản lý khuyến mãi',
  'reports.view': 'Xem dashboard & báo cáo',
  'reviews.manage': 'Ẩn/hiện đánh giá',
  'staff.manage': 'Quản lý nhân viên & nhật ký thao tác',
  'settings.manage': 'Cấu hình hệ thống',
};

const ALL_PERMISSIONS = Object.keys(PERMISSIONS);

const DEFAULT_STAFF_PERMISSIONS = [
  'schedule.view',
  'bookings.view',
  'bookings.manage',
  'bookings.create',
  'payments.view',
  'payments.collect',
  'customers.view',
  'support.handle',
];

module.exports = { PERMISSIONS, ALL_PERMISSIONS, DEFAULT_STAFF_PERMISSIONS };
