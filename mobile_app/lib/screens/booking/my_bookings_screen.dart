import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import 'booking_detail_screen.dart';

/// KH07 — Lịch sử: đơn sắp tới và đơn đã hoàn thành/đã hủy
class MyBookingsScreen extends StatefulWidget {
  const MyBookingsScreen({super.key});

  @override
  State<MyBookingsScreen> createState() => MyBookingsScreenState();
}

class MyBookingsScreenState extends State<MyBookingsScreen> {
  final _keys = [GlobalKey<_BookingListState>(), GlobalKey<_BookingListState>()];

  void reload() {
    for (final k in _keys) {
      k.currentState?.load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Lịch đặt của tôi'),
          bottom: const TabBar(tabs: [Tab(text: 'Sắp tới'), Tab(text: 'Lịch sử')]),
        ),
        body: TabBarView(children: [
          _BookingList(key: _keys[0], type: 'upcoming'),
          _BookingList(key: _keys[1], type: 'history'),
        ]),
      ),
    );
  }
}

class _BookingList extends StatefulWidget {
  final String type;
  const _BookingList({super.key, required this.type});

  @override
  State<_BookingList> createState() => _BookingListState();
}

class _BookingListState extends State<_BookingList> with AutomaticKeepAliveClientMixin {
  List<Booking>? _items;
  String? _error;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final data = await api.get('/bookings/my', query: {'type': widget.type});
      if (!mounted) return;
      setState(() {
        _items = (data['items'] as List).map((e) => Booking(Map<String, dynamic>.from(e))).toList();
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e).message);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_error != null) return ErrorView(_error!, onRetry: load);
    if (_items == null) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: load,
      child: _items!.isEmpty
          ? ListView(children: [
              SizedBox(height: 400, child: EmptyView(widget.type == 'upcoming' ? 'Bạn chưa có lịch đặt sắp tới' : 'Chưa có lịch sử đặt sân', icon: Icons.event_busy)),
            ])
          : ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: _items!.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (_, i) => BookingCard(
                booking: _items![i],
                onTap: () async {
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => BookingDetailScreen(bookingId: _items![i].id)));
                  load();
                },
              ),
            ),
    );
  }
}

class BookingCard extends StatelessWidget {
  final Booking booking;
  final VoidCallback onTap;
  const BookingCard({super.key, required this.booking, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final b = booking;
    final d = DateTime.tryParse(b.date);
    final active = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_USE'].contains(b.status);
    return SoftCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            // Cuống vé: ngày chơi
            Container(
              width: 78,
              decoration: BoxDecoration(
                gradient: active
                    ? const LinearGradient(colors: [AppColors.primary, AppColors.primaryDark], begin: Alignment.topCenter, end: Alignment.bottomCenter)
                    : null,
                color: active ? null : const Color(0xFFE5E9E7),
                borderRadius: const BorderRadius.horizontal(left: Radius.circular(18)),
              ),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(d != null ? weekdayLabel(d) : '', style: TextStyle(color: active ? AppColors.accent : AppColors.muted, fontSize: 13, fontWeight: FontWeight.w700)),
                Text(d != null ? '${d.day}' : '', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w900, color: active ? Colors.white : AppColors.text)),
                Text(d != null ? 'Th ${d.month}' : '', style: TextStyle(fontSize: 12, color: active ? const Color(0xCCFFFFFF) : AppColors.muted)),
              ]),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(b.venueName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15))),
                    const Icon(Icons.chevron_right, color: AppColors.muted),
                  ]),
                  const SizedBox(height: 2),
                  Row(children: [
                    const Icon(Icons.grid_on, size: 14, color: AppColors.muted),
                    const SizedBox(width: 4),
                    Text(b.courtName, style: const TextStyle(color: AppColors.muted, fontSize: 13)),
                    const SizedBox(width: 10),
                    const Icon(Icons.schedule, size: 14, color: AppColors.muted),
                    const SizedBox(width: 4),
                    Text('${b.startTime} – ${b.endTime}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                  ]),
                  const SizedBox(height: 8),
                  Row(children: [
                    Expanded(
                      child: Wrap(spacing: 6, runSpacing: 4, children: [
                        StatusChip(bookingStatus[b.status], fallback: b.status),
                        StatusChip(paymentStatus[b.paymentStatus], fallback: b.paymentStatus),
                      ]),
                    ),
                    Text(money(b.total), style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primary, fontSize: 15)),
                  ]),
                  const SizedBox(height: 4),
                  Text('Mã: ${b.code}', style: const TextStyle(fontSize: 11, color: AppColors.muted, letterSpacing: 0.5)),
                ]),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
