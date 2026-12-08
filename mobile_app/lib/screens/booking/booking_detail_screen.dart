import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../core/location.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import '../payment/payment_flow.dart';

/// KH05/KH06/KH07/KH09 — Chi tiết đơn: trạng thái, giá, thanh toán, hủy/đổi lịch, đánh giá
class BookingDetailScreen extends StatefulWidget {
  final int bookingId;
  const BookingDetailScreen({super.key, required this.bookingId});

  @override
  State<BookingDetailScreen> createState() => _BookingDetailScreenState();
}

class _BookingDetailScreenState extends State<BookingDetailScreen> {
  Booking? _b;
  String? _error;
  List<dynamic> _requests = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([
        api.get('/bookings/my/${widget.bookingId}'),
        api.get('/bookings/my/${widget.bookingId}/requests'),
      ]);
      if (!mounted) return;
      setState(() {
        _b = Booking(Map<String, dynamic>.from(results[0]));
        _requests = results[1] as List;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e).message);
    }
  }

  Future<void> _pay() async {
    final b = _b!;
    await PaymentFlow.start(context, bookingId: b.id, deposit: b.deposit, total: b.total, paidAmount: b.paidAmount);
    _load();
  }

  Future<String?> _askText(String title, String hint) {
    final c = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(controller: c, autofocus: true, maxLines: 3, decoration: InputDecoration(hintText: hint, border: const OutlineInputBorder())),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đóng')),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('Gửi')),
        ],
      ),
    );
  }

  Future<void> _cancel() async {
    final reason = await _askText('Hủy đơn ${_b!.code}', 'Lý do hủy');
    if (reason == null || reason.isEmpty || !mounted) return;
    try {
      await api.post('/bookings/my/${_b!.id}/cancel', data: {'reason': reason});
      if (mounted) showSnack(context, 'Đã hủy đơn');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    }
  }

  Future<void> _request(String type) async {
    final content = await _askText(
      type == 'CANCEL' ? 'Yêu cầu hủy lịch' : 'Yêu cầu đổi lịch',
      type == 'CANCEL' ? 'Lý do muốn hủy (đơn đã thanh toán cần quản lý duyệt)' : 'Bạn muốn đổi sang ngày/giờ nào? VD: 19h–21h thứ 7',
    );
    if (content == null || content.length < 3 || !mounted) return;
    try {
      await api.post('/bookings/my/${_b!.id}/requests', data: {'type': type, 'content': content});
      if (mounted) showSnack(context, 'Đã gửi yêu cầu, quán sẽ liên hệ xử lý');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    }
  }

  Future<void> _review() async {
    int rating = 5;
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: const Text('Đánh giá sân'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(
                5,
                (i) => IconButton(
                  onPressed: () => setD(() => rating = i + 1),
                  icon: Icon(i < rating ? Icons.star : Icons.star_border, color: Colors.amber, size: 34),
                ),
              ),
            ),
            TextField(controller: c, maxLines: 3, maxLength: 1000, decoration: const InputDecoration(hintText: 'Chia sẻ trải nghiệm của bạn...', border: OutlineInputBorder())),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Để sau')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Gửi đánh giá')),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await api.post('/reviews', data: {'bookingId': _b!.id, 'rating': rating, 'comment': c.text.trim()});
      if (mounted) showSnack(context, 'Cảm ơn bạn đã đánh giá!');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) return Scaffold(appBar: AppBar(), body: ErrorView(_error!, onRetry: _load));
    final b = _b;
    if (b == null) return Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator()));
    final d = DateTime.tryParse(b.date);
    final active = ['PENDING', 'CONFIRMED', 'CHECKED_IN'].contains(b.status);
    final hasOpenRequest = _requests.any((r) => r['status'] == 'OPEN' || r['status'] == 'ESCALATED');

    return Scaffold(
      appBar: AppBar(title: Text('Đơn ${b.code}')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Card(
            elevation: 0,
            color: Colors.white,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(b.code, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, letterSpacing: 1))),
                  StatusChip(bookingStatus[b.status], fallback: b.status),
                ]),
                const SizedBox(height: 4),
                Text('Đưa mã này cho nhân viên khi đến sân', style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                const Divider(height: 24),
                InfoRow('Cơ sở', Text(b.venueName)),
                InfoRow('Địa chỉ', Text(b.venueAddress)),
                InfoRow('Sân', Text(b.courtName)),
                InfoRow('Ngày', Text(d != null ? '${weekdayLabel(d)}, ${dmy(d)}' : b.date)),
                InfoRow('Giờ chơi', Text('${b.startTime} – ${b.endTime} (${durationText(b.durationMinutes)})')),
                if ((b.note ?? '').isNotEmpty) InfoRow('Ghi chú', Text(b.note!)),
                if ((b.statusReason ?? '').isNotEmpty) InfoRow('Lý do', Text(b.statusReason!, style: const TextStyle(color: Color(0xFFB91C1C)))),
                if (b.venueLat != null && b.venueLng != null)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(onPressed: () => LocationService.openDirections(b.venueLat!, b.venueLng!), icon: const Icon(Icons.directions), label: const Text('Chỉ đường đến sân')),
                  ),
              ]),
            ),
          ),
          const SectionTitle('Thanh toán'),
          Card(
            elevation: 0,
            color: Colors.white,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(children: [
                ...b.segments.map((s) => _line('${s['from']}–${s['to']} (${money(s['pricePerHour'] as num)}/h)', money(s['amount'] as num))),
                const Divider(),
                _line('Tạm tính', money(b.subtotal)),
                if (b.discount > 0) _line('Giảm giá ${b.promoCode ?? ''}', '- ${money(b.discount)}'),
                _line('Tổng tiền', money(b.total), bold: true),
                if (b.deposit > 0) _line('Tiền cọc', money(b.deposit)),
                _line('Đã thanh toán', money(b.paidAmount)),
                _line('Còn lại', money(b.remaining), bold: true),
                const SizedBox(height: 6),
                Row(children: [const Text('Trạng thái: '), StatusChip(paymentStatus[b.paymentStatus], fallback: b.paymentStatus)]),
              ]),
            ),
          ),
          if (b.payments.isNotEmpty) ...[
            const SectionTitle('Giao dịch & biên nhận'),
            ...b.payments.map((p) => Card(
                  elevation: 0,
                  color: Colors.white,
                  child: ListTile(
                    leading: Icon(p['method'] == 'VNPAY' ? Icons.account_balance_wallet : Icons.payments, color: brandGreen),
                    title: Text('${money(p['amount'] as num)} · ${methodLabel[p['method']] ?? p['method']}'),
                    subtitle: Text([
                      dateTimeText(p['paidAt'] ?? p['createdAt']),
                      if (p['receiptNo'] != null) 'Biên nhận: ${p['receiptNo']}',
                      if (p['gatewayTransactionNo'] != null) 'Mã GD VNPAY: ${p['gatewayTransactionNo']}',
                    ].join('\n')),
                    isThreeLine: true,
                    trailing: StatusChip(txnStatus[p['status']], fallback: '${p['status']}'),
                  ),
                )),
          ],
          if (_requests.isNotEmpty) ...[
            const SectionTitle('Yêu cầu đã gửi'),
            ..._requests.map((r) => Card(
                  elevation: 0,
                  color: Colors.white,
                  child: ListTile(
                    title: Text(r['type'] == 'CANCEL' ? 'Yêu cầu hủy' : 'Yêu cầu đổi lịch'),
                    subtitle: Text('${r['content']}${r['resolutionNote'] != null ? '\nPhản hồi: ${r['resolutionNote']}' : ''}'),
                    trailing: Text(const {'OPEN': 'Đã gửi', 'ESCALATED': 'Chờ duyệt', 'APPROVED': 'Đã duyệt', 'REJECTED': 'Từ chối', 'RESOLVED': 'Đã xử lý'}[r['status']] ?? '${r['status']}'),
                  ),
                )),
          ],
          const SizedBox(height: 16),
          if (b.canPay)
            FilledButton.icon(
              onPressed: _pay,
              icon: const Icon(Icons.account_balance_wallet_outlined),
              label: Text(b.paidAmount < b.deposit ? 'Thanh toán online (cọc/toàn bộ)' : 'Thanh toán phần còn lại ${money(b.remaining)}'),
            ),
          if (b.canCancel) OutlinedButton.icon(onPressed: _cancel, icon: const Icon(Icons.cancel_outlined), label: const Text('Hủy đơn')),
          if (active && !hasOpenRequest) ...[
            TextButton(onPressed: () => _request('RESCHEDULE'), child: const Text('Gửi yêu cầu đổi lịch')),
            if (!b.canCancel) TextButton(onPressed: () => _request('CANCEL'), child: const Text('Gửi yêu cầu hủy lịch')),
          ],
          if (b.canReview) FilledButton.icon(onPressed: _review, icon: const Icon(Icons.star_outline), label: const Text('Đánh giá sân')),
          if (b.hasReview)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('Bạn đã đánh giá ${b.raw['review']['rating']}★ cho đơn này', textAlign: TextAlign.center, style: const TextStyle(color: brandGreen)),
            ),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }

  Widget _line(String label, String value, {bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(label, style: TextStyle(fontWeight: bold ? FontWeight.bold : null))),
          Text(value, style: TextStyle(fontWeight: bold ? FontWeight.bold : null)),
        ]),
      );
}
