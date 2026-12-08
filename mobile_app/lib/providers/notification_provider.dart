import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/api_client.dart';

/// KH08 — Đếm thông báo chưa đọc (polling định kỳ để hiện badge)
class NotificationProvider extends ChangeNotifier {
  int unread = 0;
  Timer? _timer;

  void start() {
    _timer?.cancel();
    refresh();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) => refresh());
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
    unread = 0;
  }

  Future<void> refresh() async {
    try {
      final data = await api.get('/notifications/unread-count');
      final n = (data['unread'] as num).toInt();
      if (n != unread) {
        unread = n;
        notifyListeners();
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}
