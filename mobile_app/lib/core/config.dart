/// Cấu hình kết nối backend.
///
/// Đổi địa chỉ API khi chạy:
///   flutter run --dart-define=API_URL=http://192.168.1.10:4000/api
/// Mặc định 10.0.2.2 là địa chỉ máy tính (localhost) nhìn từ Android Emulator.
class AppConfig {
  static const String apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000/api');

  /// Gốc server (bỏ /api) — dùng để ghép link ảnh /uploads/...
  static String get serverUrl => apiUrl.replaceFirst(RegExp(r'/api/?$'), '');

  static String? fileUrl(String? path) {
    if (path == null || path.isEmpty) return null;
    if (path.startsWith('http')) return path;
    return '$serverUrl$path';
  }
}
