import 'package:geolocator/geolocator.dart';
import 'package:url_launcher/url_launcher.dart';

/// KH03 — Lấy vị trí hiện tại (nếu người dùng cấp quyền) và mở Google Maps chỉ đường
class LocationService {
  static Position? lastPosition;

  /// Trả về null nếu người dùng từ chối quyền hoặc tắt định vị
  static Future<Position?> current({bool request = true}) async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return null;
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied && request) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) return null;
      lastPosition = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, timeLimit: Duration(seconds: 10)),
      );
      return lastPosition;
    } catch (_) {
      return lastPosition;
    }
  }

  /// Mở ứng dụng Google Maps (hoặc trình duyệt) để chỉ đường đến tọa độ
  static Future<bool> openDirections(double lat, double lng) {
    final uri = Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lng&travelmode=driving');
    return launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  static Future<bool> call(String phone) => launchUrl(Uri(scheme: 'tel', path: phone.replaceAll(' ', '')));
}
