import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../models/models.dart';
import '../../providers/notification_provider.dart';
import '../../widgets/common.dart';
import '../booking/booking_detail_screen.dart';

/// KH08 — Thông báo: đặt thành công/bị từ chối, nhắc lịch, thay đổi/hủy, kết quả thanh toán
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<AppNotification>? _items;
  String? _error;
  int _lastUnread = -1;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await api.get('/notifications', query: {'pageSize': 50});
      if (!mounted) return;
      setState(() {
        _items = (data['items'] as List).map((e) => AppNotification.fromJson(Map<String, dynamic>.from(e))).toList();
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e).message);
    }
  }

  Future<void> _open(AppNotification n) async {
    if (!n.isRead) {
      try {
        await api.patch('/notifications/${n.id}/read');
      } catch (_) {}
      if (!mounted) return;
      context.read<NotificationProvider>().refresh();
      _load();
    }
    if (n.bookingId != null && mounted) {
      Navigator.push(context, MaterialPageRoute(builder: (_) => BookingDetailScreen(bookingId: n.bookingId!)));
    }
  }

  Future<void> _readAll() async {
    try {
      await api.post('/notifications/read-all');
    } catch (_) {}
    if (!mounted) return;
    context.read<NotificationProvider>().refresh();
    _load();
  }

  IconData _icon(String type) {
    if (type.startsWith('PAYMENT')) return Icons.account_balance_wallet;
    if (type == 'REMINDER') return Icons.alarm;
    if (type.contains('CANCEL') || type.contains('REJECT')) return Icons.event_busy;
    if (type.contains('CHANGED')) return Icons.edit_calendar;
    if (type.startsWith('BOOKING')) return Icons.event_available;
    return Icons.notifications;
  }

  @override
  Widget build(BuildContext context) {
    // Tự tải lại khi số chưa đọc thay đổi (có thông báo mới)
    final unread = context.watch<NotificationProvider>().unread;
    if (_lastUnread != -1 && unread > _lastUnread) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    }
    _lastUnread = unread;

    return Scaffold(
      appBar: AppBar(title: const Text('Thông báo'), actions: [
        if (unread > 0) TextButton(onPressed: _readAll, child: const Text('Đọc tất cả')),
      ]),
      body: _error != null
          ? ErrorView(_error!, onRetry: _load)
          : _items == null
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _items!.isEmpty
                      ? ListView(children: const [SizedBox(height: 400, child: EmptyView('Chưa có thông báo', icon: Icons.notifications_none))])
                      : ListView.separated(
                          itemCount: _items!.length,
                          separatorBuilder: (_, __) => const Divider(height: 1),
                          itemBuilder: (_, i) {
                            final n = _items![i];
                            return ListTile(
                              tileColor: n.isRead ? null : const Color(0xFFF0FDF4),
                              leading: CircleAvatar(backgroundColor: const Color(0xFFDCFCE7), child: Icon(_icon(n.type), color: brandGreen)),
                              title: Text(n.title, style: TextStyle(fontWeight: n.isRead ? FontWeight.normal : FontWeight.bold)),
                              subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(n.body),
                                const SizedBox(height: 2),
                                Text(dateTimeText(n.createdAt), style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
                              ]),
                              onTap: () => _open(n),
                            );
                          },
                        ),
                ),
    );
  }
}
