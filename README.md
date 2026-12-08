# 🏸 ShuttleUp — Hệ thống đặt sân cầu lông đa nền tảng

| Thành phần | Thư mục | Công nghệ |
|---|---|---|
| Backend REST API | `backend/` | Node.js + Express, Prisma ORM 7 (driver adapter MariaDB/MySQL), JWT, Zod |
| Cơ sở dữ liệu | `backend/prisma/` | MySQL 8 — 17 bảng, migration sẵn |
| Web Admin (nhân viên, chủ quán) | `web-admin/` | React 18 + Vite 6, React Router, Ant Design 5, Recharts |
| Mobile App (khách hàng) | `mobile_app/` | Flutter + Dart, Dio, Provider, Geolocator, WebView |

Mobile App và Web Admin dùng chung **một** backend và **một** database MySQL. Không dùng Firebase.

```
Flutter App ──┐                         ┌── MySQL (Prisma)
              ├──► Express REST API ────┤
React Admin ──┘   (JWT + phân quyền)    └── VNPAY sandbox / cổng giả lập
```

---

## 1. Cài đặt phần mềm trên Windows

| Phần mềm | Phiên bản | Ghi chú |
|---|---|---|
| **Node.js** | 22 LTS (tối thiểu 20.19) | https://nodejs.org — bắt buộc cho Prisma 7 |
| **MySQL Server** | 8.0 | Dùng *MySQL Installer for Windows*, ghi nhớ mật khẩu `root` |
| **Flutter SDK** | 3.24 trở lên | Đã có nếu bạn từng chạy Flutter trong Android Studio |
| **Android Studio** | Bản mới | Cài plugin *Flutter* + *Dart*, tạo 1 máy ảo (AVD) Android 10+ **có Google Play** |
| Git | — | Không bắt buộc |

Kiểm tra trong **PowerShell**:
```powershell
node -v          # v22.x
flutter doctor   # các mục Android toolchain phải có dấu ✓
```

> **Dùng XAMPP?** XAMPP chạy MariaDB chứ không phải MySQL 8. Prisma hỗ trợ MariaDB, nhưng dự án được kiểm thử trên MySQL 8.0 — nên ưu tiên MySQL 8.

---

## 2. Chạy Backend (cổng 4000)

```powershell
cd badminton-booking\backend
copy .env.example .env
```

Mở `backend\.env`, sửa **DATABASE_URL** theo mật khẩu MySQL của bạn:
```
DATABASE_URL="mysql://root:MAT_KHAU_CUA_BAN@localhost:3306/badminton_booking"
PUBLIC_BASE_URL=http://10.0.2.2:4000
```
(XAMPP không có mật khẩu: `mysql://root:@localhost:3306/badminton_booking`)

Tạo database rồi cài đặt:
```powershell
# Tạo database (hoặc tạo bằng MySQL Workbench)
mysql -u root -p -e "CREATE DATABASE badminton_booking CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

npm install
npx prisma generate         # sinh Prisma Client
npx prisma migrate deploy   # tạo 17 bảng từ migration có sẵn
npm run db:seed             # dữ liệu mẫu
npm run dev                 # chạy API (tự reload khi sửa code)
```

Thấy `API chạy tại http://localhost:4000/api` là thành công. Mở http://localhost:4000/api/health để kiểm tra.

**Tài khoản mẫu**

| Vai trò | Phạm vi | Đăng nhập | Mật khẩu |
|---|---|---|---|
| Quản trị hệ thống | Mọi cơ sở: tạo cơ sở, cấp tài khoản quản lý | `admin@shuttleup.vn` | `Admin@123` |
| Quản lý cơ sở | Chỉ ShuttleUp Ngũ Hành Sơn | `quanly.nhs@shuttleup.vn` | `Quanly@123` |
| Quản lý cơ sở | Chỉ ShuttleUp Hải Châu | `quanly.hc@shuttleup.vn` | `Quanly@123` |
| Nhân viên | Ngũ Hành Sơn | `staff@shuttleup.vn`, `staff2.nhs@shuttleup.vn` | `Staff@123` |
| Nhân viên | Hải Châu | `staff.hc@shuttleup.vn` | `Staff@123` |
| Khách hàng (app) | Đặt được ở mọi cơ sở | `khach@gmail.com` hoặc `0901234567` | `Khach@123` |

**Mô hình phân quyền theo cơ sở**
- Mỗi cơ sở có **1 quản lý** và các nhân viên riêng. Quản lý/nhân viên chỉ thấy và thao tác trên đơn, sân, bảng giá, khuyến mãi, báo cáo, nhân viên, yêu cầu hỗ trợ, nhật ký… **của cơ sở mình**. Gọi API vào dữ liệu cơ sở khác sẽ bị từ chối (403 `OTHER_VENUE`).
- Quản lý chỉ tạo được **nhân viên** cho cơ sở của mình. Tài khoản quản lý do **quản trị hệ thống** cấp.
- Khóa/hạn chế khách do quản lý cơ sở đặt chỉ có hiệu lực **tại cơ sở đó**; khách vẫn đặt được ở cơ sở khác. Quản trị hệ thống mới khóa được tài khoản trên toàn hệ thống.
- Ngày lễ, mã giảm giá và cấu hình có 2 phạm vi: **toàn hệ thống** (quản trị hệ thống) hoặc **riêng 1 cơ sở** (quản lý cơ sở đó).

**Kiểm thử tự động (19 kịch bản):** mở terminal thứ hai, chạy `npm run db:seed` rồi `npm test` (backend phải đang chạy). Các kịch bản gồm chống đặt trùng khi 10 request đồng thời, xác minh chữ ký thanh toán, phân quyền, khóa sân có xung đột, giá được chốt khi đặt…

> Nếu `npx prisma ...` báo lỗi tải engine: kiểm tra mạng/firewall (Prisma tải *schema-engine* lần đầu) rồi chạy lại.

---

## 3. Chạy Web Admin (cổng 5173)

```powershell
cd badminton-booking\web-admin
npm install
npm run dev
```
Mở http://localhost:5173 → đăng nhập `quanly.nhs@shuttleup.vn / Quanly@123` (quản lý cơ sở) hoặc `admin@shuttleup.vn / Admin@123` (quản trị hệ thống).
Vite tự chuyển `/api` và `/uploads` sang backend `localhost:4000`, nên không cần cấu hình CORS khi dev.

Đăng nhập bằng `staff@shuttleup.vn` để thấy menu bị giới hạn theo quyền nhân viên.

---

## 4. Chạy Mobile App (Android Studio)

Thư mục `mobile_app` chứa toàn bộ mã nguồn `lib/` nhưng **chưa có thư mục `android/`**. Bước 4.1 tạo nó bằng đúng phiên bản Flutter trên máy bạn, nên tránh lệch phiên bản Gradle/AGP.

### 4.1. Tạo phần Android + cấu hình (chỉ làm 1 lần)
Mở **Terminal** trong Android Studio (hoặc PowerShell):
```powershell
cd badminton-booking\mobile_app
flutter create --platforms=android --org vn.shuttleup .
flutter pub get
dart run tool/setup_android.dart
```
`flutter create .` chỉ tạo các file còn thiếu và không ghi đè `lib/`. Script `setup_android.dart` sẽ tự làm các việc sau:
- thêm quyền Internet và vị trí,
- cho phép HTTP tới backend local (`usesCleartextTraffic`),
- khai báo `<queries>` để mở ứng dụng Google Maps (nút **Chỉ đường**) và gọi điện,
- đặt `minSdk = 24`.

App **không nhúng bản đồ** nên không cần Google Maps API key hay tài khoản thanh toán Google Cloud. Nút **Chỉ đường** mở ứng dụng Google Maps có sẵn trên điện thoại bằng tọa độ lưu trong database.

### 4.2. Mở & chạy
1. Android Studio → **File → Open** → chọn thư mục `mobile_app`.
2. Khởi động máy ảo (Device Manager ▶).
3. Bấm **Run ▶** (hoặc `flutter run`).

App mặc định gọi API tại `http://10.0.2.2:4000/api`. Đây là địa chỉ `localhost` của máy tính khi nhìn từ emulator.

**Chạy trên điện thoại thật** (cùng Wi-Fi với máy tính):
1. Tìm IP máy tính bằng lệnh `ipconfig`, ví dụ `192.168.1.10`.
2. Trong `backend\.env`, đặt `PUBLIC_BASE_URL=http://192.168.1.10:4000` rồi khởi động lại backend.
3. Chạy app: `flutter run --dart-define=API_URL=http://192.168.1.10:4000/api`
   (Trong Android Studio: *Run → Edit Configurations → Additional run args*.)
4. Nếu điện thoại không kết nối được, hãy mở cổng 4000 trên Windows Firewall cho mạng Private.

Vị trí GPS trên emulator: mở *Extended controls (…) → Location* rồi đặt tọa độ Đà Nẵng (16.05, 108.20) để thử sắp xếp "Gần tôi nhất".

---

## 5. Thanh toán VNPAY

- **Mặc định (chưa cấu hình):** hệ thống dùng **cổng giả lập**, có 2 nút "Thanh toán thành công" và "Hủy giao dịch". Kết quả vẫn được ký HMAC-SHA512 và backend **xác minh chữ ký** giống VNPAY thật, nên đủ để demo toàn bộ luồng.
- **VNPAY sandbox thật:**
  1. Đăng ký tại https://sandbox.vnpayment.vn/devreg/ để nhận `vnp_TmnCode` và `vnp_HashSecret` qua email.
  2. Điền vào `backend\.env` (`VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`) rồi khởi động lại backend.
  3. Dùng thẻ test NCB do VNPAY cung cấp: số `9704198526191432198`, chủ thẻ `NGUYEN VAN A`, ngày phát hành `07/15`, OTP `123456`.
  4. Return URL (`PUBLIC_BASE_URL/api/payments/vnpay/return`) đã đủ cho demo. **IPN** cần URL công khai: dùng `ngrok http 4000` rồi khai báo `https://xxxx.ngrok-free.app/api/payments/vnpay/ipn` trong trang merchant sandbox.

---

## 6. Đối chiếu đặc tả → nơi triển khai

| Mã | Chức năng | Backend | Giao diện |
|---|---|---|---|
| KH01 | Đăng ký/đăng nhập, quên mật khẩu (OTP), hồ sơ, duy trì phiên (access + refresh token xoay vòng) | `routes/auth.routes.js`, `me.routes.js` | `screens/auth/*`, `profile/` |
| KH02 | Tìm/lọc/sắp xếp sân (giá, tiện ích, đang mở, khoảng cách), chi tiết, bảng giá, nội quy | `routes/venues.routes.js` | `venues/venue_list_screen.dart`, `venue_detail_screen.dart` |
| KH03 | Vị trí hiện tại (sắp xếp sân gần nhất), mở ứng dụng Google Maps để chỉ đường; tọa độ lưu trong DB | `Venue.latitude/longitude` | `core/location.dart`, chi tiết sân/đơn |
| KH04 | Lịch trống theo ô 30', đã đặt/bị khóa/đã qua, giá theo khung, kiểm tra lại trước khi tạo đơn | `booking.service.courtAvailability`, `buildQuote` | `booking/availability_screen.dart` |
| KH05 | Đặt sân, tiền cọc, ghi chú, mã đơn, **chống đặt trùng** (khóa hàng `SELECT … FOR UPDATE` trong transaction) | `booking.service.createBooking` | `booking_confirm_screen.dart` |
| KH06 | Tiền mặt / VNPAY sandbox, backend xác minh chữ ký, IPN, biên nhận, xử lý thành công/thất bại/chờ | `payment.service.js`, `payments.routes.js` | `payment/*` |
| KH07 | Đơn sắp tới, lịch sử, trạng thái thanh toán | `GET /bookings/my` | `my_bookings_screen.dart` |
| KH08 | Thông báo: tạo/xác nhận/từ chối/đổi/hủy/thanh toán, nhắc lịch (cron) | `lib/notify.js`, `jobs/cron.js` | `notifications_screen.dart` |
| KH09 | Đánh giá chỉ khi đơn hoàn thành, điểm trung bình, phân bố sao | `reviews.routes.js` | `reviews_screen.dart`, chi tiết đơn |
| NV01 | Lịch theo ngày/tuần/từng sân, lọc trạng thái & khung giờ | `GET /admin/schedule` | Web: **Lịch sân** |
| NV02 | Tra cứu, xác nhận/từ chối, đặt tại quầy, check-in → đang dùng → hoàn thành, đổi lịch, lý do | `admin/bookings.routes.js` | **Đơn đặt sân**, drawer chi tiết |
| NV03 | Thu tiền tại quầy, kiểm tra GD online (querydr), không sửa GD online đã xác minh | `recordCounterPayment`, `queryGateway` | **Thanh toán** |
| NV04 | Tra cứu khách, ghi nhận yêu cầu đổi/hủy, chuyển quản lý duyệt | `admin/customers.routes.js` | **Khách hàng**, **Yêu cầu hỗ trợ** |
| QL01 | Dashboard: đơn hôm nay, sân hoạt động/bảo trì, doanh thu, trạng thái, biểu đồ, lấp đầy | `report.service.dashboard` | **Tổng quan** |
| QL02 | Cơ sở & sân, ảnh, tọa độ, tiện ích, giờ hoạt động, không xóa cứng sân có lịch sử | `admin/venues.routes.js` | **Cơ sở & sân** |
| QL03 | Giờ mở cửa, khóa sân, đặt trước tối thiểu/tối đa, kiểm tra xung đột trước khi lưu | `POST /admin/blocks`, `PUT /admin/venues/:id` | **Khóa sân**, **Cấu hình** |
| QL04 | Giá theo sân/thứ/khung giờ, cao điểm, cuối tuần, ngày lễ; mã giảm giá; **giá chốt lưu trong đơn** | `pricing.service.js`, `Booking.priceBreakdown` | **Bảng giá**, **Khuyến mãi** |
| QL05 | Giao dịch, đối chiếu đơn, cọc/còn lại | `GET /admin/payments` | **Thanh toán** |
| QL06 | Doanh thu ngày/tháng/năm, so sánh sân, giờ đặt, lấp đầy, xuất Excel/CSV | `report.service.js`, `/admin/reports/export` | **Báo cáo** |
| QL07 | Nhân viên của cơ sở, phân quyền theo vai trò **hoặc** theo nhiệm vụ, khóa, nhật ký thao tác (lọc theo cơ sở) | `admin/staff.routes.js`, `AuditLog` | **Nhân viên**, **Nhật ký thao tác** |
| QL08 | Lịch sử đặt/thanh toán, ghi nhận vi phạm, khóa/hạn chế tài khoản | `PATCH /admin/customers/:id/status` | **Khách hàng** |
| QL09 | Thông tin & logo cơ sở, cấu hình thông báo, nội dung hướng dẫn, quyền theo vai trò | `PUT /admin/settings/:key` | **Cấu hình** |

**Quy tắc nghiệp vụ chính**
- Trạng thái đơn: `PENDING → CONFIRMED → CHECKED_IN → IN_USE → COMPLETED`, hoặc `CANCELLED` / `REJECTED` (bắt buộc ghi lý do). Mọi chuyển trạng thái đều được ghi vào `BookingLog`.
- Đơn chỉ được tự hủy khi chưa thanh toán và còn trước giờ chơi ≥ 120 phút (cấu hình được). Đơn đã thanh toán phải gửi yêu cầu để quản lý duyệt.
- Thanh toán online thành công sẽ tự xác nhận đơn (có thể tắt). Đơn chờ xác nhận mà quá giờ chơi sẽ tự hủy để giải phóng sân.
- Tài khoản bị *hạn chế* chỉ giữ được 1 đơn chưa hoàn thành; tài khoản bị *khóa* không đăng nhập được.
- Chọn giá cho mỗi ô 30': nếu là ngày lễ thì dùng quy tắc "chỉ ngày lễ"; ngày thường dùng quy tắc theo thứ. Quy tắc gắn sân cụ thể được ưu tiên hơn quy tắc chung, sau đó xét độ ưu tiên.

---

## 7. Cấu trúc thư mục

```
backend/
  prisma/schema.prisma        # mô hình dữ liệu
  prisma/migrations/          # SQL tạo bảng
  prisma/seed.js              # dữ liệu mẫu
  src/routes/                 # API khách hàng
  src/routes/admin/           # API quản trị (phân quyền chi tiết)
  src/services/               # nghiệp vụ: đặt sân, giá, thanh toán, báo cáo
  src/jobs/cron.js            # nhắc lịch, hết hạn giao dịch, tự hủy đơn quá hạn
  tests/api.test.js           # 19 kịch bản kiểm thử tích hợp
web-admin/src/pages/          # 16 trang quản trị
mobile_app/lib/
  core/                       # cấu hình, Dio client, lưu token, định dạng
  models/  providers/  widgets/
  screens/                    # auth, venues, map, booking, payment, notifications, profile
  tool/setup_android.dart     # cấu hình AndroidManifest tự động
```

## 8. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `P1001 Can't reach database` | MySQL chưa chạy (mở *Services* → MySQL80 → Start) hoặc sai mật khẩu trong `DATABASE_URL` |
| App báo "Không kết nối được máy chủ" | Backend chưa chạy; trên máy thật thì kiểm tra IP trong `--dart-define` và firewall |
| WebView thanh toán trắng | `PUBLIC_BASE_URL` phải là địa chỉ mà điện thoại truy cập được (10.0.2.2 hoặc IP LAN) |
| `flutter pub get` lỗi phiên bản | Chạy `flutter upgrade`, sau đó `flutter pub upgrade --major-versions` |
| Gradle báo `minSdk` | Chạy lại `dart run tool/setup_android.dart` |
| Cảnh báo NDK version khi build | Làm theo gợi ý trong log: thêm `ndkVersion = "..."` vào `android/app/build.gradle.kts` |
