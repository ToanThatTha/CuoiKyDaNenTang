// Cấu hình Android sau khi chạy `flutter create`:
//   dart run tool/setup_android.dart
// - Thêm quyền INTERNET, vị trí (sắp xếp sân gần nhất)
// - Cho phép HTTP (cleartext) để gọi backend local
// - Gỡ Google Maps API key cũ nếu có (app không còn nhúng bản đồ)
// - Khai báo <queries> để mở ứng dụng Google Maps chỉ đường / gọi điện bằng url_launcher
// - Đặt minSdk = 24 (đáp ứng yêu cầu của webview, secure storage)
// Chạy lại nhiều lần không sao (idempotent).
import 'dart:io';

void main(List<String> args) {
  final manifest = File('android/app/src/main/AndroidManifest.xml');
  if (!manifest.existsSync()) {
    stderr.writeln('Không thấy android/app/src/main/AndroidManifest.xml.');
    stderr.writeln('Hãy chạy trước: flutter create --platforms=android --org vn.shuttleup .');
    exit(1);
  }
  var xml = manifest.readAsStringSync();

  // 1) Quyền
  const perms = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
  ];
  final manifestOpenEnd = xml.indexOf('>', xml.indexOf('<manifest')) + 1;
  final permLines = StringBuffer();
  for (final p in perms) {
    if (!xml.contains('"$p"')) permLines.write('\n    <uses-permission android:name="$p" />');
  }
  if (permLines.isNotEmpty) {
    xml = xml.substring(0, manifestOpenEnd) + permLines.toString() + xml.substring(manifestOpenEnd);
  }

  // 2) Cleartext + tên app
  final appStart = xml.indexOf('<application');
  final appOpenEnd = xml.indexOf('>', appStart);
  var appTag = xml.substring(appStart, appOpenEnd);
  var newAppTag = appTag;
  if (!newAppTag.contains('usesCleartextTraffic')) {
    newAppTag = newAppTag.replaceFirst('<application', '<application\n        android:usesCleartextTraffic="true"');
  }
  newAppTag = newAppTag.replaceFirst(RegExp(r'android:label="[^"]*"'), 'android:label="ShuttleUp"');
  xml = xml.substring(0, appStart) + newAppTag + xml.substring(appOpenEnd);

  // 3) Gỡ Google Maps API key (nếu đã thêm trước đây) — app không còn dùng Maps SDK
  xml = xml.replaceAll(RegExp(r'\s*<meta-data\s+android:name="com\.google\.android\.geo\.API_KEY"\s+android:value="[^"]*"\s*/>'), '');

  // 4) <queries> cho url_launcher (mở link https, gọi điện)
  const queryIntents = '''
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.DIAL" />
            <data android:scheme="tel" />
        </intent>''';
  if (!xml.contains('android:scheme="https"')) {
    if (xml.contains('</queries>')) {
      xml = xml.replaceFirst('</queries>', '$queryIntents\n    </queries>');
    } else {
      xml = xml.replaceFirst('</manifest>', '    <queries>\n$queryIntents\n    </queries>\n</manifest>');
    }
  }
  manifest.writeAsStringSync(xml);
  stdout.writeln('✔ Đã cập nhật ${manifest.path}');

  // 5) minSdk
  for (final path in ['android/app/build.gradle.kts', 'android/app/build.gradle']) {
    final f = File(path);
    if (!f.existsSync()) continue;
    var g = f.readAsStringSync();
    final before = g;
    g = g.replaceAll(RegExp(r'minSdk\s*=\s*flutter\.minSdkVersion'), 'minSdk = 24');
    g = g.replaceAll(RegExp(r'minSdkVersion\s+flutter\.minSdkVersion'), 'minSdkVersion 24');
    if (g != before) {
      f.writeAsStringSync(g);
      stdout.writeln('✔ Đặt minSdk = 24 trong $path');
    }
  }

  stdout.writeln('Xong! Chạy: flutter run');
}
