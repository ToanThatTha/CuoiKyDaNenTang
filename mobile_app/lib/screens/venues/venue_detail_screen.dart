import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../core/location.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import '../booking/availability_screen.dart';
import 'reviews_screen.dart';

/// KH02 — Chi tiết: hình ảnh, địa chỉ, giờ mở cửa, bảng giá, nội quy, đánh giá
class VenueDetailScreen extends StatefulWidget {
  final int venueId;
  const VenueDetailScreen({super.key, required this.venueId});

  @override
  State<VenueDetailScreen> createState() => _VenueDetailScreenState();
}

class _VenueDetailScreenState extends State<VenueDetailScreen> {
  Venue? _v;
  List<dynamic> _reviews = [];
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final results = await Future.wait([
        api.get('/venues/${widget.venueId}'),
        api.get('/venues/${widget.venueId}/reviews', query: {'pageSize': 3}),
      ]);
      if (!mounted) return;
      setState(() {
        _v = Venue.fromJson(Map<String, dynamic>.from(results[0]));
        _reviews = results[1]['items'] as List;
      });
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e).message);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) return Scaffold(appBar: AppBar(), body: ErrorView(_error!, onRetry: _load));
    final v = _v;
    if (v == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    final activeCourts = v.courts.where((c) => c.status == 'ACTIVE').length;

    return Scaffold(
      body: CustomScrollView(slivers: [
        SliverAppBar(
          expandedHeight: 280,
          pinned: true,
          backgroundColor: AppColors.primaryDark,
          foregroundColor: Colors.white,
          flexibleSpace: FlexibleSpaceBar(
            background: Stack(fit: StackFit.expand, children: [
              v.images.isEmpty ? const CourtPlaceholder() : PageView(children: v.images.map((i) => NetImage(i)).toList()),
              const IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(colors: [Color(0x66000000), Color(0x00000000), Color(0xB3000000)], begin: Alignment.topCenter, end: Alignment.bottomCenter, stops: [0, 0.45, 1]),
                  ),
                ),
              ),
              Positioned(
                left: 20,
                right: 20,
                bottom: 20,
                child: IgnorePointer(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      RatingPill(rating: v.rating, count: v.reviewCount),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(20)),
                        child: Text('$activeCourts sân hoạt động', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.primaryDark)),
                      ),
                    ]),
                    const SizedBox(height: 10),
                    Text(v.name, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800)),
                  ]),
                ),
              ),
            ]),
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 110),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SoftCard(
                child: Column(children: [
                  _infoLine(Icons.place_outlined, v.address),
                  _infoLine(Icons.schedule, 'Mở cửa ${v.openTime} – ${v.closeTime}'),
                  if (v.phone != null) _infoLine(Icons.phone_outlined, v.phone!),
                  const SizedBox(height: 8),
                  Row(children: [
                    if (v.hasLocation)
                      Expanded(child: _actionButton(Icons.directions, 'Chỉ đường', () => LocationService.openDirections(v.latitude!, v.longitude!))),
                    if (v.hasLocation && v.phone != null) const SizedBox(width: 10),
                    if (v.phone != null) Expanded(child: _actionButton(Icons.call, 'Gọi sân', () => LocationService.call(v.phone!))),
                  ]),
                ]),
              ),
              if (v.amenities.isNotEmpty) ...[
                const _Title('Tiện ích'),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: v.amenities
                      .map((a) => Container(
                            width: 96,
                            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: AppColors.border)),
                            child: Column(children: [
                              Container(
                                padding: const EdgeInsets.all(8),
                                decoration: const BoxDecoration(color: AppColors.primarySoft, shape: BoxShape.circle),
                                child: Icon(amenityIcon(a), size: 20, color: AppColors.primary),
                              ),
                              const SizedBox(height: 6),
                              Text(a, textAlign: TextAlign.center, maxLines: 2, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                            ]),
                          ))
                      .toList(),
                ),
              ],
              if ((v.description ?? '').isNotEmpty) ...[
                const _Title('Giới thiệu'),
                Text(v.description!, style: const TextStyle(height: 1.5, color: AppColors.text)),
              ],
              const _Title('Bảng giá'),
              _PriceTable(rows: v.priceTable),
              const _Title('Danh sách sân'),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: v.courts.map((c) {
                  final ok = c.status == 'ACTIVE';
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(
                      color: ok ? Colors.white : const Color(0xFFFFF7E6),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: ok ? AppColors.border : const Color(0xFFFCD34D)),
                    ),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.grid_on, size: 18, color: ok ? AppColors.primary : AppColors.warning),
                      const SizedBox(width: 8),
                      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(c.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                        Text(ok ? (c.courtType ?? 'Sẵn sàng') : 'Đang bảo trì', style: TextStyle(fontSize: 11, color: ok ? AppColors.muted : AppColors.warning)),
                      ]),
                    ]),
                  );
                }).toList(),
              ),
              if ((v.rules ?? '').isNotEmpty) ...[
                const _Title('Nội quy'),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFFDE68A))),
                  child: Text(v.rules!, style: const TextStyle(height: 1.5)),
                ),
              ],
              Row(children: [
                const Expanded(child: _Title('Đánh giá')),
                TextButton(
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ReviewsScreen(venue: v))),
                  child: const Text('Xem tất cả'),
                ),
              ]),
              if (_reviews.isEmpty)
                const Text('Chưa có đánh giá nào', style: TextStyle(color: AppColors.muted))
              else
                SoftCard(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  child: Column(children: _reviews.map((r) => ReviewTile(review: Map<String, dynamic>.from(r))).toList()),
                ),
            ]),
          ),
        ),
      ]),
      bottomNavigationBar: Container(
        padding: EdgeInsets.fromLTRB(20, 12, 20, 12 + MediaQuery.of(context).padding.bottom),
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          boxShadow: [BoxShadow(color: Color(0x1A000000), blurRadius: 20, offset: Offset(0, -4))],
        ),
        child: Row(children: [
          Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Giá chỉ từ', style: TextStyle(fontSize: 12, color: AppColors.muted)),
            Text(v.priceTable.isEmpty ? '—' : '${money(v.priceTable.map((r) => r.pricePerHour).reduce((a, b) => a < b ? a : b))}/h',
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.primary)),
          ]),
          const SizedBox(width: 16),
          Expanded(
            child: FilledButton.icon(
              onPressed: activeCourts > 0 ? () => Navigator.push(context, MaterialPageRoute(builder: (_) => AvailabilityScreen(venue: v))) : null,
              icon: const Icon(Icons.event_available),
              label: const Text('Đặt sân ngay'),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _infoLine(IconData icon, String text) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(color: AppColors.primarySoft, borderRadius: BorderRadius.circular(10)),
            child: Icon(icon, size: 18, color: AppColors.primary),
          ),
          const SizedBox(width: 12),
          Expanded(child: Padding(padding: const EdgeInsets.only(top: 6), child: Text(text, style: const TextStyle(fontSize: 14)))),
        ]),
      );

  Widget _actionButton(IconData icon, String label, VoidCallback onTap) => OutlinedButton.icon(onPressed: onTap, icon: Icon(icon, size: 18), label: Text(label));
}

class _Title extends StatelessWidget {
  final String text;
  const _Title(this.text);
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(2, 22, 0, 10),
        child: Text(text, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppColors.text)),
      );
}

class _PriceTable extends StatelessWidget {
  final List<PriceRow> rows;
  const _PriceTable({required this.rows});

  String _days(PriceRow r) {
    if (r.applyOnHoliday) return 'Ngày lễ';
    final d = [...r.daysOfWeek]..sort((a, b) => ((a + 6) % 7).compareTo((b + 6) % 7));
    if (d.length == 7) return 'Cả tuần';
    if (d.length == 5 && !d.contains(0) && !d.contains(6)) return 'T2 – T6';
    if (d.length == 2 && d.contains(0) && d.contains(6)) return 'T7, CN';
    return d.map((x) => weekdayShort[x]).join(', ');
  }

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) return const Text('Chưa có bảng giá');
    return Container(
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppColors.border)),
      child: Column(
        children: rows
            .map((r) => ListTile(
                  dense: true,
                  title: Text('${_days(r)} · ${r.startTime}–${r.endTime}'),
                  subtitle: Text(r.courtName == 'Tất cả sân' ? r.name : '${r.name} (${r.courtName})'),
                  trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text('${money(r.pricePerHour)}/h', style: const TextStyle(fontWeight: FontWeight.bold, color: brandGreen)),
                    if (r.isPeak) const Text('Cao điểm', style: TextStyle(fontSize: 11, color: Color(0xFFEA580C))),
                  ]),
                ))
            .toList(),
      ),
    );
  }
}
