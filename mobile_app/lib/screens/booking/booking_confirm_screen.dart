import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../widgets/common.dart';
import '../payment/payment_flow.dart';
import 'booking_detail_screen.dart';

/// KH05 — Xem chi tiết giá, tổng tiền, tiền cọc; nhập ghi chú; xác nhận tạo đơn
class BookingConfirmScreen extends StatefulWidget {
  final int courtId;
  final String courtName;
  final String venueName;
  final DateTime date;
  final String startTime;
  final int durationMinutes;

  const BookingConfirmScreen({
    super.key,
    required this.courtId,
    required this.courtName,
    required this.venueName,
    required this.date,
    required this.startTime,
    required this.durationMinutes,
  });

  @override
  State<BookingConfirmScreen> createState() => _BookingConfirmScreenState();
}

class _BookingConfirmScreenState extends State<BookingConfirmScreen> {
  final _promo = TextEditingController();
  final _note = TextEditingController();
  Map<String, dynamic>? _quote;
  String? _appliedPromo;
  String _method = 'CASH';
  String? _error;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _fetchQuote();
  }

  @override
  void dispose() {
    _promo.dispose();
    _note.dispose();
    super.dispose();
  }

  Map<String, dynamic> get _body => {
        'courtId': widget.courtId,
        'date': ymd(widget.date),
        'startTime': widget.startTime,
        'durationMinutes': widget.durationMinutes,
        if (_appliedPromo != null) 'promoCode': _appliedPromo,
      };

  /// Kiểm tra lại tình trạng sân + tính giá trước khi tạo đơn
  Future<void> _fetchQuote({String? promo}) async {
    try {
      final data = await api.post('/bookings/quote', data: {..._body, if (promo != null) 'promoCode': promo});
      if (!mounted) return;
      setState(() {
        _quote = Map<String, dynamic>.from(data);
        _error = data['available'] == false ? (data['reason'] ?? 'Khung giờ không còn trống').toString() : null;
        if (promo != null) _appliedPromo = promo;
      });
    } catch (e) {
      if (!mounted) return;
      final err = ApiException.from(e);
      if (promo != null) {
        showSnack(context, err.message, error: true);
      } else {
        setState(() => _error = err.message);
      }
    }
  }

  Future<void> _submit() async {
    setState(() => _submitting = true);
    try {
      final b = await api.post('/bookings', data: {..._body, 'note': _note.text.trim(), 'paymentMethod': _method});
      if (!mounted) return;
      final id = (b['id'] as num).toInt();
      showSnack(context, 'Đặt sân thành công! Mã đơn ${b['code']}');
      if (_method == 'VNPAY') {
        await PaymentFlow.start(context, bookingId: id, deposit: (b['deposit'] as num).toInt(), total: (b['total'] as num).toInt());
      }
      if (!mounted) return;
      final nav = Navigator.of(context);
      nav.pop(true);
      nav.push(MaterialPageRoute(builder: (_) => BookingDetailScreen(bookingId: id)));
    } catch (e) {
      if (!mounted) return;
      final err = ApiException.from(e);
      if (err.code == 'SLOT_TAKEN') {
        await showDialog(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Khung giờ vừa có người đặt'),
            content: Text(err.message),
            actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Chọn giờ khác'))],
          ),
        );
        if (mounted) Navigator.pop(context, true);
      } else {
        showSnack(context, err.message, error: true);
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = _quote;
    final segments = (q?['segments'] as List?) ?? [];
    return Scaffold(
      appBar: AppBar(title: const Text('Xác nhận đặt sân')),
      body: q == null && _error == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(padding: const EdgeInsets.all(16), children: [
              Card(
                elevation: 0,
                color: Colors.white,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(widget.venueName, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    InfoRow('Sân', Text(widget.courtName)),
                    InfoRow('Ngày', Text('${weekdayLabel(widget.date)}, ${dmy(widget.date)}')),
                    InfoRow('Giờ chơi', Text('${widget.startTime} – ${q?['endTime'] ?? ''} (${durationText(widget.durationMinutes)})')),
                  ]),
                ),
              ),
              if (_error != null)
                Container(
                  margin: const EdgeInsets.only(top: 12),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: const Color(0xFFFEE2E2), borderRadius: BorderRadius.circular(8)),
                  child: Text(_error!, style: const TextStyle(color: Color(0xFF991B1B))),
                ),
              if (q != null) ...[
                const SectionTitle('Chi tiết giá'),
                Card(
                  elevation: 0,
                  color: Colors.white,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(children: [
                      ...segments.map((s) => Padding(
                            padding: const EdgeInsets.symmetric(vertical: 4),
                            child: Row(children: [
                              Expanded(
                                child: Text('${s['from']}–${s['to']} · ${s['ruleName']}${s['isPeak'] == true ? ' (cao điểm)' : ''}\n${money(s['pricePerHour'] as num)}/giờ',
                                    style: const TextStyle(fontSize: 13)),
                              ),
                              Text(money(s['amount'] as num)),
                            ]),
                          )),
                      const Divider(),
                      _line('Tạm tính', money(q['subtotal'] as num)),
                      if ((q['discount'] as num) > 0) _line('Giảm giá${_appliedPromo != null ? ' ($_appliedPromo)' : ''}', '- ${money(q['discount'] as num)}', color: brandGreen),
                      _line('Tổng tiền', money(q['total'] as num), bold: true),
                      if ((q['deposit'] as num) > 0) _line('Tiền cọc (${q['depositPercent']}%)', money(q['deposit'] as num)),
                    ]),
                  ),
                ),
                const SectionTitle('Mã giảm giá'),
                Row(children: [
                  Expanded(
                    child: TextField(
                      controller: _promo,
                      textCapitalization: TextCapitalization.characters,
                      decoration: const InputDecoration(hintText: 'VD: GIAM10', border: OutlineInputBorder(), isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  if (_appliedPromo == null)
                    FilledButton.tonal(
                      onPressed: () {
                        final code = _promo.text.trim().toUpperCase();
                        if (code.isNotEmpty) _fetchQuote(promo: code);
                      },
                      child: const Text('Áp dụng'),
                    )
                  else
                    TextButton(
                      onPressed: () {
                        setState(() => _appliedPromo = null);
                        _promo.clear();
                        _fetchQuote();
                      },
                      child: const Text('Bỏ mã'),
                    ),
                ]),
                const SectionTitle('Ghi chú'),
                TextField(controller: _note, maxLines: 2, maxLength: 500, decoration: const InputDecoration(hintText: 'VD: cần mượn vợt, đi 4 người...', border: OutlineInputBorder())),
                const SectionTitle('Phương thức thanh toán'),
                RadioGroupCard(
                  value: _method,
                  onChanged: (v) => setState(() => _method = v),
                  options: const [
                    OptionItem('CASH', 'Thanh toán tại quầy', 'Trả tiền mặt/chuyển khoản khi đến sân', Icons.payments_outlined),
                    OptionItem('VNPAY', 'Thanh toán trực tuyến VNPAY', 'Đặt cọc hoặc trả toàn bộ — đơn được xác nhận ngay khi thanh toán thành công', Icons.account_balance_wallet_outlined),
                  ],
                ),
              ],
            ]),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: FilledButton(
            style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 16)),
            onPressed: q == null || _error != null || _submitting ? null : _submit,
            child: _submitting
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(q == null ? 'Xác nhận đặt sân' : 'Xác nhận đặt sân · ${money(q['total'] as num)}'),
          ),
        ),
      ),
    );
  }

  Widget _line(String label, String value, {bool bold = false, Color? color}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(label, style: TextStyle(fontWeight: bold ? FontWeight.bold : null))),
          Text(value, style: TextStyle(fontWeight: bold ? FontWeight.bold : null, fontSize: bold ? 17 : null, color: color)),
        ]),
      );
}

class OptionItem {
  final String value;
  final String title;
  final String subtitle;
  final IconData icon;
  const OptionItem(this.value, this.title, this.subtitle, this.icon);
}

/// Danh sách lựa chọn dạng thẻ (thay cho RadioListTile để tương thích nhiều phiên bản Flutter)
class RadioGroupCard extends StatelessWidget {
  final String value;
  final ValueChanged<String> onChanged;
  final List<OptionItem> options;
  const RadioGroupCard({super.key, required this.value, required this.onChanged, required this.options});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: options.map((o) {
        final selected = o.value == value;
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () => onChanged(o.value),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: selected ? brandGreen : const Color(0xFFE5E7EB), width: selected ? 2 : 1),
              ),
              child: Row(children: [
                Icon(o.icon, color: selected ? brandGreen : Colors.grey),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(o.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text(o.subtitle, style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                  ]),
                ),
                Icon(selected ? Icons.check_circle : Icons.circle_outlined, color: selected ? brandGreen : Colors.grey),
              ]),
            ),
          ),
        );
      }).toList(),
    );
  }
}
