import 'package:flutter/foundation.dart';

import '../core/api_client.dart';
import '../core/storage.dart';
import '../models/models.dart';

enum AuthState { unknown, loggedIn, loggedOut }

/// KH01 — Quản lý đăng nhập, đăng ký, phiên đăng nhập và hồ sơ.
class AuthProvider extends ChangeNotifier {
  AuthState state = AuthState.unknown;
  AppUser? user;

  AuthProvider() {
    api.onSessionExpired = () {
      if (state == AuthState.loggedIn) {
        user = null;
        state = AuthState.loggedOut;
        notifyListeners();
      }
    };
  }

  /// Khôi phục phiên khi mở app (dùng refresh token nếu access token hết hạn)
  Future<void> restore() async {
    final token = await TokenStorage.accessToken;
    if (token == null) {
      state = AuthState.loggedOut;
      notifyListeners();
      return;
    }
    try {
      user = AppUser.fromJson(Map<String, dynamic>.from(await api.get('/me')));
      state = AuthState.loggedIn;
    } catch (_) {
      await TokenStorage.clear();
      state = AuthState.loggedOut;
    }
    notifyListeners();
  }

  Future<void> _applyAuth(dynamic data) async {
    await TokenStorage.save(data['accessToken'] as String, data['refreshToken'] as String);
    user = AppUser.fromJson(Map<String, dynamic>.from(data['user']));
    state = AuthState.loggedIn;
    notifyListeners();
  }

  Future<void> login(String identifier, String password) async {
    final data = await api.post('/auth/login', data: {'identifier': identifier.trim(), 'password': password, 'scope': 'customer'});
    await _applyAuth(data);
  }

  Future<void> register({required String fullName, String? email, String? phone, required String password}) async {
    final data = await api.post('/auth/register', data: {
      'fullName': fullName.trim(),
      if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
      if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
      'password': password,
    });
    await _applyAuth(data);
  }

  Future<void> logout() async {
    final refresh = await TokenStorage.refreshToken;
    try {
      await api.post('/auth/logout', data: {'refreshToken': refresh});
    } catch (_) {}
    await TokenStorage.clear();
    user = null;
    state = AuthState.loggedOut;
    notifyListeners();
  }

  Future<void> updateProfile({String? fullName, String? email, String? phone}) async {
    final data = await api.patch('/me', data: {
      if (fullName != null) 'fullName': fullName.trim(),
      'email': (email == null || email.trim().isEmpty) ? null : email.trim(),
      'phone': (phone == null || phone.trim().isEmpty) ? null : phone.trim(),
    });
    user = AppUser.fromJson(Map<String, dynamic>.from(data));
    notifyListeners();
  }

  Future<void> changePassword(String current, String next) async {
    await api.post('/me/change-password', data: {'currentPassword': current, 'newPassword': next});
  }
}
