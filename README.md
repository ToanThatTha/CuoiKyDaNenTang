#Hệ thống đặt sân cầu lông đa nền tảng

| Backend REST API | `backend/` | Node.js + Express, Prisma ORM 7 (driver adapter MariaDB/MySQL), JWT, Zod |
| Cơ sở dữ liệu | `backend/prisma/` | MySQL 8 — 17 bảng, migration sẵn |
| Web Admin (nhân viên, chủ quán) | `web-admin/` | React 18 + Vite 6, React Router, Ant Design 5, Recharts |
| Mobile App (khách hàng) | `mobile_app/` | Flutter + Dart, Dio, Provider, Geolocator, WebView |


## 1. Cài đặt phần mềm trên Windows

| **Node.js** | 22 LTS (tối thiểu 20.19) | https://nodejs.org — bắt buộc cho Prisma 7 |
| **MySQL Server** | 8.0 | Dùng *MySQL Installer for Windows*, ghi nhớ mật khẩu `root` |
| **Flutter SDK** | 3.24 trở lên | Đã có nếu bạn từng chạy Flutter trong Android Studio |
| **Android Studio** | Bản mới | Cài plugin *Flutter* + *Dart*, tạo 1 máy ảo (AVD) Android 10+ **có Google Play** |
| Git | — | Không bắt buộc |

Kiểm tra trong **PowerShell**:
```powershell
node -v          
flutter doctor   
```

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
mysql -u root -p -e "CREATE DATABASE badminton_booking CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

npm install
npx prisma generate         
npx prisma migrate deploy   
npm run db:seed             
npm run dev                 
```

Thấy `API chạy tại http://localhost:4000/api` là thành công. Mở http://localhost:4000/api/health để kiểm tra.


## 3. Chạy Web Admin (cổng 5173)

```powershell
cd badminton-booking\web-admin
npm install
npm run dev
```
Mở http://localhost:5173 → đăng nhập `quanly.nhs@shuttleup.vn / Quanly@123` (quản lý cơ sở) hoặc `admin@shuttleup.vn / Admin@123` (quản trị hệ thống).


## 4. Chạy Mobile App (Android Studio)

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

## 5. Thanh toán VNPAY

- **VNPAY sandbox thật:**
  1. Đăng ký tại https://sandbox.vnpayment.vn/devreg/ để nhận `vnp_TmnCode` và `vnp_HashSecret` qua email.
  2. Điền vào `backend\.env` (`VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`) rồi khởi động lại backend.
  3. Dùng thẻ test NCB do VNPAY cung cấp: số `9704198526191432198`, chủ thẻ `NGUYEN VAN A`, ngày phát hành `07/15`, OTP `123456`.
  4. Return URL (`PUBLIC_BASE_URL/api/payments/vnpay/return`) đã đủ cho demo. **IPN** cần URL công khai: dùng `ngrok http 4000` rồi khai báo `https://xxxx.ngrok-free.app/api/payments/vnpay/ipn` trong trang merchant sandbox.


