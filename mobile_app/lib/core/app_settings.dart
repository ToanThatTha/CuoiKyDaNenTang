import 'api_client.dart';

/// Cấu hình công khai từ backend (quy tắc đặt sân, hướng dẫn, thông tin cơ sở)
class PublicSettings {
  static Map<String, dynamic>? _cache;

  static Future<Map<String, dynamic>> load({bool force = false}) async {
    if (_cache != null && !force) return _cache!;
    try {
      _cache = Map<String, dynamic>.from(await api.get('/settings/public'));
    } catch (_) {
      _cache ??= {};
    }
    return _cache!;
  }

  static Map<String, dynamic> get booking => Map<String, dynamic>.from(_cache?['booking'] ?? const {});
  static Map<String, dynamic> get guide => Map<String, dynamic>.from(_cache?['guide'] ?? const {});
  static Map<String, dynamic> get facility => Map<String, dynamic>.from(_cache?['facility'] ?? const {});

  static int get maxAdvanceDays => (booking['maxAdvanceDays'] as num?)?.toInt() ?? 14;
  static int get minDuration => (booking['minDurationMinutes'] as num?)?.toInt() ?? 60;
  static int get maxDuration => (booking['maxDurationMinutes'] as num?)?.toInt() ?? 240;
  static int get slotMinutes => (booking['slotMinutes'] as num?)?.toInt() ?? 30;
}
