import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/api_client.dart';
import '../../core/app_settings.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import 'booking_confirm_screen.dart';

/// KH04 — Đặt lịch theo sân (trực quan): lưới giờ × sân của cả cơ sở trong 1 ngày.
/// Chạm ô trống để chọn giờ bắt đầu, chạm tiếp ô khác cùng hàng để kéo dài,
/// chạm vào vùng đang chọn để thu ngắn.
class AvailabilityScreen extends StatefulWidget {
  final Venue venue;
  const AvailabilityScreen({super.key, required this.venue});

  @override
  State<AvailabilityScreen> createState() => _AvailabilityScreenState();
}

class _AvailabilityScreenState extends State<AvailabilityScreen> {
  // Bảng màu của lưới
  static const _booked = Color(0xFFFF6B6B);
  static const _locked = Color(0xFF9E9E9E);
  static const _past = Color(0xFFD3D8D5);
  static const _selFill = Color(0xFFC8EEDC);
  static const _gold = Color(0xFFE2B12F);
  static const _gridLine = Color(0xFFD5DDD8);
  static const _timeBar = Color(0xFFB3E9F7);
  static const _nameCol = Color(0xFFD7F5E3);
  static const _pageBg = Color(0xFFEFFBF4);

  static const double _rowH = 40;
  static const double _headH = 30;
  static const double _nameW = 62;
  static const double _pad = 18;

  late DateTime _date = _today();
  int _weekOffset = 0;
  List<CourtAvailability> _courts = [];
  bool _loading = true;
  String? _error;
  String _note = '';

  // Vùng đang chọn: chỉ số sân + chỉ số ô bắt đầu/kết thúc (bao gồm)
  int? _selCourt;
  int? _selFrom;
  int? _selTo;
  double _cellW = 40;

  static DateTime _today() {
    final n = DateTime.now();
    return DateTime(n.year, n.month, n.day);
  }

  // Quy tắc riêng của cơ sở, thiếu thì dùng cấu hình chung
  int _rule(String key, int fallback) => (widget.venue.bookingRules[key] as num?)?.toInt() ?? fallback;
  int get _maxDays => _rule('maxAdvanceDays', PublicSettings.maxAdvanceDays);
  int get _minDuration => _rule('minDurationMinutes', PublicSettings.minDuration);
  int get _maxDuration => _rule('maxDurationMinutes', PublicSettings.maxDuration);
  int get _slotMin => _courts.isNotEmpty ? _courts.first.slotMinutes : 30;

  @override
  void initState() {
    super.initState();
    PublicSettings.load().then((_) {
      if (!mounted) return;
      setState(() => _note = (PublicSettings.guide['cancellationPolicy'] ?? '').toString());
    });
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _clearSelection();
    });
    try {
      final data = await api.get('/venues/${widget.venue.id}/availability', query: {'date': ymd(_date)});
      if (!mounted) return;
      setState(() {
        _courts = (data['courts'] as List).map((c) => CourtAvailability.fromJson(Map<String, dynamic>.from(c))).toList();
      });
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e).message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _clearSelection() {
    _selCourt = null;
    _selFrom = null;
    _selTo = null;
  }

  bool get _hasSelection => _selCourt != null && _selFrom != null && _selTo != null;

  /// Các ô từ..đến đều trống và nối liền nhau
  bool _rangeFree(int c, int from, int to) {
    final slots = _courts[c].slots;
    if (from < 0 || to >= slots.length) return false;
    for (var k = from; k <= to; k++) {
      if (!slots[k].available) return false;
      if (k > from && slots[k].start != slots[k - 1].end) return false;
    }
    return true;
  }

  /// 1 lần chạm = 1 ô (= slotMinutes phút, thường 30').
  /// Chạm ô liền kề cùng sân để thêm, chạm ô ở đầu/cuối vùng chọn để bỏ ô đó.
  void _tap(int c, int i) {
    final s = _courts[c].slots[i];
    if (!s.available) {
      showSnack(context, s.status == 'BOOKED' ? 'Khung giờ ${s.start} đã có người đặt' : (s.reason ?? 'Khung giờ ${s.start} không khả dụng'));
      return;
    }
    final maxSlots = _maxDuration ~/ _slotMin;

    if (_hasSelection && _selCourt == c) {
      final from = _selFrom!, to = _selTo!;
      // Bỏ chọn 1 ô
      if (i >= from && i <= to) {
        setState(() {
          if (from == to) {
            _clearSelection();
          } else if (i == from) {
            _selFrom = from + 1;
          } else if (i == to) {
            _selTo = to - 1;
          } else {
            _selTo = i - 1; // chạm ô giữa → cắt từ ô đó trở về sau
          }
        });
        return;
      }
      // Thêm ô: phải liền kề (hoặc lấp kín khoảng trống ở giữa)
      final nf = i < from ? i : from;
      final nt = i > to ? i : to;
      if (nt - nf + 1 > maxSlots) {
        showSnack(context, 'Mỗi lượt đặt tối đa ${durationText(_maxDuration)}', error: true);
        return;
      }
      if (_rangeFree(c, nf, nt)) {
        setState(() {
          _selFrom = nf;
          _selTo = nt;
        });
        return;
      }
    }
    // Chọn mới: đúng 1 ô
    setState(() {
      _selCourt = c;
      _selFrom = i;
      _selTo = i;
    });
  }

  int get _selMinutes => _hasSelection ? (_selTo! - _selFrom! + 1) * _slotMin : 0;

  int get _selPrice {
    if (!_hasSelection) return 0;
    final slots = _courts[_selCourt!].slots;
    var sum = 0;
    for (var k = _selFrom!; k <= _selTo!; k++) {
      sum += ((slots[k].pricePerHour ?? 0) * _slotMin / 60).round();
    }
    return sum;
  }

  String _hoursText(int minutes) => '${minutes ~/ 60}h${(minutes % 60).toString().padLeft(2, '0')}';

  Future<void> _next() async {
    if (!_hasSelection) return;
    if (_selMinutes < _minDuration) {
      showSnack(context, 'Thời lượng tối thiểu ${durationText(_minDuration)} — chạm thêm ô liền kề để kéo dài', error: true);
      return;
    }
    final ca = _courts[_selCourt!];
    final changed = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => BookingConfirmScreen(
          courtId: ca.court.id,
          courtName: ca.court.name,
          venueName: widget.venue.name,
          date: _date,
          startTime: ca.slots[_selFrom!].start,
          durationMinutes: _selMinutes,
        ),
      ),
    );
    if (changed == true && mounted) _load();
  }

  void _showPrices() {
    final v = widget.venue;
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.75),
          child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 0, 20, 20), children: [
            Text(v.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text('Mở cửa ${v.openTime} – ${v.closeTime}', style: const TextStyle(color: AppColors.muted)),
            const SizedBox(height: 16),
            const Text('Danh sách sân', style: TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: v.courts
                  .map((c) => Chip(
                label: Text('${c.name}${c.status == 'ACTIVE' ? '' : ' · bảo trì'}'),
                backgroundColor: c.status == 'ACTIVE' ? AppColors.primarySoft : const Color(0xFFFFF7E6),
              ))
                  .toList(),
            ),
            const SizedBox(height: 16),
            const Text('Bảng giá', style: TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            ...v.priceTable.map((r) => ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text('${r.name}${r.courtName == 'Tất cả sân' ? '' : ' (${r.courtName})'}'),
              subtitle: Text('${r.applyOnHoliday ? 'Ngày lễ' : r.daysOfWeek.map((d) => weekdayShort[d]).join(', ')} · ${r.startTime}–${r.endTime}'),
              trailing: Text('${money(r.pricePerHour)}/h', style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primary)),
            )),
          ]),
        ),
      ),
    );
  }

  // ------------------------------- Giao diện -------------------------------

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: _pageBg,
        body: Column(children: [
          _header(context),
          if (_note.isNotEmpty) _noteBanner(),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                ? ErrorView(_error!, onRetry: _load)
                : _courts.isEmpty
                ? const EmptyView('Cơ sở chưa có sân hoạt động', icon: Icons.grid_off)
                : Stack(children: [
              _grid(),
              Positioned(right: 12, bottom: 12, child: _zoomSlider()),
            ]),
          ),
        ]),
        bottomNavigationBar: _bottomPanel(context),
      ),
    );
  }

  Widget _header(BuildContext context) {
    final today = _today();
    final lastDay = today.add(Duration(days: _maxDays));
    final weekStart = today.add(Duration(days: 7 * _weekOffset));
    final days = List.generate(7, (i) => weekStart.add(Duration(days: i)));
    final canNext = weekStart.add(const Duration(days: 7)).isBefore(lastDay) || weekStart.add(const Duration(days: 7)) == lastDay;

    Widget arrow(IconData icon, bool enabled, VoidCallback onTap) => InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: enabled ? onTap : null,
      child: Container(
        width: 32,
        height: 28,
        decoration: BoxDecoration(
          color: enabled ? const Color(0x33FFFFFF) : const Color(0x11FFFFFF),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: const Color(0x33FFFFFF)),
        ),
        child: Icon(icon, size: 20, color: enabled ? Colors.white : const Color(0x55FFFFFF)),
      ),
    );

    return Container(
      color: AppColors.primary,
      padding: EdgeInsets.fromLTRB(4, MediaQuery.of(context).padding.top, 4, 8),
      child: Column(children: [
        Row(children: [
          IconButton(visualDensity: VisualDensity.compact, onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_ios_new, size: 18, color: Colors.white)),
          const Expanded(
            child: Text('ĐẶT LỊCH THEO SÂN', textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800, letterSpacing: 0.5)),
          ),
          const SizedBox(width: 40),
        ]),
        Padding(
          padding: const EdgeInsets.only(left: 12, right: 12, bottom: 6),
          child: Text(widget.venue.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 12)),
        ),
        // Chọn ngày theo tuần
        Container(
          margin: const EdgeInsets.symmetric(horizontal: 4),
          padding: const EdgeInsets.fromLTRB(8, 6, 8, 8),
          decoration: BoxDecoration(color: AppColors.primaryDark, borderRadius: BorderRadius.circular(14)),
          child: Column(children: [
            Row(children: [
              const SizedBox(width: 6),
              Text('Tháng ${_date.month}, ${_date.year}', style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w700)),
              const Spacer(),
              arrow(Icons.chevron_left, _weekOffset > 0, () => setState(() => _weekOffset--)),
              const SizedBox(width: 8),
              arrow(Icons.chevron_right, canNext, () => setState(() => _weekOffset++)),
            ]),
            const SizedBox(height: 6),
            Row(
              children: days.map((d) {
                final enabled = !d.isAfter(lastDay);
                final sel = ymd(d) == ymd(_date);
                final isToday = ymd(d) == ymd(today);
                final dayStr = '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}';
                return Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 2.5),
                    child: Opacity(
                      opacity: enabled ? 1 : 0.35,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: enabled && !sel
                            ? () {
                          setState(() => _date = d);
                          _load();
                        }
                            : null,
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 160),
                          height: 44,
                          decoration: BoxDecoration(
                            color: sel ? Colors.white : Colors.transparent,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: sel ? Colors.white : const Color(0x66FFFFFF)),
                          ),
                          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                            FittedBox(
                              child: Text(
                                isToday ? 'Hôm nay' : weekdayLabel(d),
                                style: TextStyle(fontSize: 10.5, color: sel ? AppColors.primary : (isToday ? _gold : Colors.white)),
                              ),
                            ),
                            const SizedBox(height: 1),
                            FittedBox(
                              child: Text(dayStr, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: sel ? AppColors.primary : Colors.white)),
                            ),
                          ]),
                        ),
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ]),
        ),
        const SizedBox(height: 8),
        // Chú thích + xem bảng giá
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            _legend(Colors.white, 'Trống'),
            const SizedBox(width: 12),
            _legend(_booked, 'Đã đặt'),
            const SizedBox(width: 12),
            _legend(_locked, 'Khoá'),
            const Spacer(),
            InkWell(
              onTap: _showPrices,
              child: const Text(
                'Xem sân & bảng giá',
                style: TextStyle(color: _gold, fontWeight: FontWeight.w700, decoration: TextDecoration.underline, decorationColor: _gold, fontSize: 12),
              ),
            ),
          ]),
        ),
      ]),
    );
  }

  Widget _legend(Color color, String label) => Row(mainAxisSize: MainAxisSize.min, children: [
    Container(width: 14, height: 14, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(4))),
    const SizedBox(width: 4),
    Text(label, style: const TextStyle(color: Colors.white, fontSize: 12)),
  ]);

  Widget _noteBanner() => Container(
    width: double.infinity,
    padding: const EdgeInsets.fromLTRB(12, 6, 12, 6),
    decoration: const BoxDecoration(color: _pageBg, border: Border(bottom: BorderSide(color: _gridLine))),
    child: Text.rich(
      TextSpan(children: [
        const TextSpan(text: 'Lưu ý: ', style: TextStyle(color: Color(0xFFE4572E), fontWeight: FontWeight.w700)),
        TextSpan(text: _note),
      ]),
      style: const TextStyle(fontSize: 12, height: 1.35, color: AppColors.text),
    ),
  );

  Widget _grid() {
    final n = _courts.first.slots.length;
    return SingleChildScrollView(
      padding: const EdgeInsets.only(bottom: 90),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Cột tên sân cố định bên trái
        Column(children: [
          Container(width: _nameW, height: _headH, color: _timeBar),
          for (final ca in _courts)
            Container(
              width: _nameW,
              height: _rowH,
              alignment: Alignment.center,
              decoration: const BoxDecoration(color: _nameCol, border: Border(bottom: BorderSide(color: Color(0xFFBFD8C8)), right: BorderSide(color: Color(0xFFBFD8C8)))),
              child: Text(ca.court.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
            ),
        ]),
        // Lưới giờ cuộn ngang
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: _pad * 2 + n * _cellW,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _timeHeader(n),
                for (var c = 0; c < _courts.length; c++) _row(c),
              ]),
            ),
          ),
        ),
      ]),
    );
  }

  Widget _timeHeader(int n) {
    final slots = _courts.first.slots;
    String label(int i) => i < n ? slots[i].start : slots[n - 1].end;
    return Container(
      height: _headH,
      color: _timeBar,
      child: Stack(clipBehavior: Clip.none, children: [
        for (var i = 0; i <= n; i++)
          if (_cellW >= 50 || label(i).endsWith(':00')) ...[
            Positioned(
              left: _pad + i * _cellW - 24,
              width: 48,
              top: 6,
              child: Text(label(i).replaceFirst(RegExp(r'^0'), ''), textAlign: TextAlign.center, style: const TextStyle(fontSize: 11, color: AppColors.text)),
            ),
            Positioned(left: _pad + i * _cellW - 1, bottom: 0, child: Container(width: 2, height: 6, color: _gold)),
          ],
      ]),
    );
  }

  Widget _row(int c) {
    final slots = _courts[c].slots;
    return Container(
      height: _rowH,
      padding: const EdgeInsets.only(left: _pad),
      decoration: const BoxDecoration(color: Colors.white, border: Border(bottom: BorderSide(color: _gridLine))),
      child: Row(children: [for (var i = 0; i < slots.length; i++) _cell(c, i)]),
    );
  }

  Widget _cell(int c, int i) {
    final s = _courts[c].slots[i];
    final sel = _hasSelection && _selCourt == c && i >= _selFrom! && i <= _selTo!;
    Color bg;
    switch (s.status) {
      case 'AVAILABLE':
        bg = Colors.white;
        break;
      case 'BOOKED':
        bg = _booked;
        break;
      case 'PAST':
        bg = _past;
        break;
      default:
        bg = _locked;
    }
    if (sel) bg = _selFill;
    const line = BorderSide(color: _gridLine);
    const strong = BorderSide(color: Color(0xFF111111), width: 2);
    final border = sel
        ? Border(top: strong, bottom: strong, left: i == _selFrom ? strong : BorderSide.none, right: i == _selTo ? strong : BorderSide.none)
        : const Border(left: line);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => _tap(c, i),
      child: Container(width: _cellW, height: _rowH, decoration: BoxDecoration(color: bg, border: border)),
    );
  }

  Widget _zoomSlider() => Container(
    width: 170,
    height: 34,
    padding: const EdgeInsets.symmetric(horizontal: 2),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(30),
      border: Border.all(color: const Color(0xFF333333)),
      boxShadow: const [BoxShadow(color: Color(0x22000000), blurRadius: 10, offset: Offset(0, 4))],
    ),
    child: Row(children: [
      const Padding(padding: EdgeInsets.only(left: 8), child: Icon(Icons.zoom_out, size: 16, color: AppColors.muted)),
      Expanded(
        child: Slider(
          value: _cellW,
          min: 28,
          max: 72,
          activeColor: const Color(0xFF4CAF50),
          inactiveColor: const Color(0xFFD6E9F8),
          onChanged: (v) => setState(() => _cellW = v),
        ),
      ),
      const Padding(padding: EdgeInsets.only(right: 8), child: Icon(Icons.zoom_in, size: 16, color: AppColors.muted)),
    ]),
  );

  Widget _bottomPanel(BuildContext context) {
    final has = _hasSelection;
    final ca = has ? _courts[_selCourt!] : null;
    String endText() {
      final s = ca!.slots[_selTo!];
      return s.end;
    }

    return Container(
      padding: EdgeInsets.fromLTRB(16, 8, 16, 10 + MediaQuery.of(context).padding.bottom),
      decoration: const BoxDecoration(
        color: AppColors.primary,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (has)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Text(
              '${ca!.court.name} · ${ca.slots[_selFrom!].start} – ${endText()} · ${weekdayLabel(_date)} ${dmy(_date)}',
              style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 12),
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Text('Mỗi ô = $_slotMin phút · chạm ô trống để chọn', style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 12)),
          ),
        Row(children: [
          Text('Tổng giờ: ${_hoursText(_selMinutes)}', style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w800)),
          const Spacer(),
          Text('Tổng tiền: ${money(_selPrice)}', style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w800)),
        ]),
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          height: 44,
          child: FilledButton(
            onPressed: has ? _next : null,
            style: FilledButton.styleFrom(
              backgroundColor: _gold,
              foregroundColor: Colors.white,
              disabledBackgroundColor: const Color(0x66E2B12F),
              disabledForegroundColor: const Color(0xAAFFFFFF),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text('TIẾP THEO', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, letterSpacing: 1)),
          ),
        ),
      ]),
    );
  }
}