import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../core/location.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/common.dart';
import 'venue_detail_screen.dart';

/// KH02 — Danh sách sân đang hoạt động, tìm kiếm, lọc, sắp xếp
class VenueListScreen extends StatefulWidget {
  const VenueListScreen({super.key});

  @override
  State<VenueListScreen> createState() => _VenueListScreenState();
}

class _Filters {
  String? district;
  Set<String> amenities = {};
  int? maxPrice;
  bool openNow = false;
  String sort = 'name';
}

class _VenueListScreenState extends State<VenueListScreen> {
  final _search = TextEditingController();
  final _f = _Filters();
  List<Venue> _items = [];
  List<String> _allAmenities = [];
  List<String> _districts = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadMeta();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadMeta() async {
    try {
      final data = await api.get('/venues/amenities');
      if (!mounted) return;
      setState(() {
        _allAmenities = List<String>.from(data['amenities'] ?? []);
        _districts = List<String>.from(data['districts'] ?? []);
      });
    } catch (_) {}
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final pos = _f.sort == 'distance' ? await LocationService.current() : LocationService.lastPosition;
      if (_f.sort == 'distance' && pos == null && mounted) {
        showSnack(context, 'Không lấy được vị trí — hãy bật định vị và cấp quyền cho ứng dụng', error: true);
      }
      final data = await api.get('/venues', query: {
        'q': _search.text.trim(),
        'district': _f.district,
        'amenities': _f.amenities.isEmpty ? null : _f.amenities.join(','),
        'maxPrice': _f.maxPrice?.toString(),
        'openNow': _f.openNow ? 'true' : null,
        'sort': _f.sort == 'distance' && pos == null ? 'name' : _f.sort,
        'lat': pos?.latitude.toString(),
        'lng': pos?.longitude.toString(),
      });
      if (!mounted) return;
      setState(() => _items = (data['items'] as List).map((e) => Venue.fromJson(Map<String, dynamic>.from(e))).toList());
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e).message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openFilters() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setSheet) {
        Widget chips<T>(List<T> values, bool Function(T) selected, void Function(T) toggle, String Function(T) label) => Wrap(
              spacing: 8,
              runSpacing: 4,
              children: values.map((v) => FilterChip(label: Text(label(v)), selected: selected(v), onSelected: (_) => setSheet(() => toggle(v)))).toList(),
            );
        return Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.of(ctx).viewInsets.bottom),
          child: SingleChildScrollView(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              const Text('Bộ lọc', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SectionTitle('Sắp xếp'),
              chips<String>(['name', 'price_asc', 'price_desc', 'distance', 'rating'], (v) => _f.sort == v, (v) => _f.sort = v,
                  (v) => const {'name': 'Tên A–Z', 'price_asc': 'Giá thấp → cao', 'price_desc': 'Giá cao → thấp', 'distance': 'Gần tôi nhất', 'rating': 'Đánh giá cao'}[v]!),
              const SectionTitle('Khu vực'),
              chips<String>(_districts, (v) => _f.district == v, (v) => _f.district = _f.district == v ? null : v, (v) => v),
              const SectionTitle('Giá thuê tối đa (mỗi giờ)'),
              chips<int>([70000, 90000, 110000, 150000], (v) => _f.maxPrice == v, (v) => _f.maxPrice = _f.maxPrice == v ? null : v, (v) => '≤ ${money(v)}'),
              const SectionTitle('Tiện ích'),
              chips<String>(_allAmenities, (v) => _f.amenities.contains(v), (v) => _f.amenities.contains(v) ? _f.amenities.remove(v) : _f.amenities.add(v), (v) => v),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Chỉ hiện sân đang mở cửa'),
                value: _f.openNow,
                onChanged: (v) => setSheet(() => _f.openNow = v),
              ),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      setSheet(() {
                        _f.district = null;
                        _f.amenities = {};
                        _f.maxPrice = null;
                        _f.openNow = false;
                        _f.sort = 'name';
                      });
                    },
                    child: const Text('Xóa lọc'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _load();
                    },
                    child: const Text('Áp dụng'),
                  ),
                ),
              ]),
            ]),
          ),
        );
      }),
    );
  }

  int get _activeFilterCount => (_f.district != null ? 1 : 0) + _f.amenities.length + (_f.maxPrice != null ? 1 : 0) + (_f.openNow ? 1 : 0) + (_f.sort != 'name' ? 1 : 0);

  /// Lọc nhanh trên màn hình chính
  Widget _quickChip(String label, IconData icon, bool selected, VoidCallback onTap) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
          decoration: BoxDecoration(
            color: selected ? AppColors.accent : Colors.white,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: selected ? AppColors.accent : AppColors.border),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 16, color: selected ? AppColors.primaryDark : AppColors.muted),
            const SizedBox(width: 6),
            Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: selected ? AppColors.primaryDark : AppColors.text)),
          ]),
        ),
      ),
    );
  }

  void _toggleSort(String sort) {
    setState(() => _f.sort = _f.sort == sort ? 'name' : sort);
    _load();
  }

  Widget _header(BuildContext context) {
    final name = context.watch<AuthProvider>().user?.fullName ?? '';
    final first = name.trim().isEmpty ? 'bạn' : name.trim().split(' ').last;
    return Container(
      padding: EdgeInsets.fromLTRB(20, MediaQuery.of(context).padding.top + 16, 20, 24),
      decoration: const BoxDecoration(
        gradient: LinearGradient(colors: [AppColors.primary, AppColors.primaryDark], begin: Alignment.topLeft, end: Alignment.bottomRight),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Xin chào, $first 👋', style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              const Text('Hôm nay bạn muốn đánh cầu ở đâu?', style: TextStyle(color: Color(0xCCFFFFFF), fontSize: 14)),
            ]),
          ),
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(16)),
            child: const Icon(Icons.sports_tennis, color: AppColors.primaryDark),
          ),
        ]),
        const SizedBox(height: 20),
        Row(children: [
          Expanded(
            child: TextField(
              controller: _search,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _load(),
              decoration: InputDecoration(
                hintText: 'Tìm tên sân, khu vực...',
                prefixIcon: const Icon(Icons.search, color: AppColors.muted),
                filled: true,
                fillColor: Colors.white,
                contentPadding: const EdgeInsets.symmetric(vertical: 14),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: () {
                          _search.clear();
                          _load();
                        },
                      ),
              ),
            ),
          ),
          const SizedBox(width: 10),
          Badge(
            isLabelVisible: _activeFilterCount > 0,
            label: Text('$_activeFilterCount'),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: _openFilters,
              child: Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(16)),
                child: const Icon(Icons.tune, color: AppColors.primaryDark),
              ),
            ),
          ),
        ]),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final featured = [..._items]..sort((a, b) => (b.rating ?? 0).compareTo(a.rating ?? 0));
    // Chữ trên thanh trạng thái màu trắng vì phần đầu màn hình có nền xanh đậm
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
      body: RefreshIndicator(
        onRefresh: _load,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(child: _header(context)),
            SliverToBoxAdapter(
              child: SizedBox(
                height: 64,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(16, 14, 8, 10),
                  children: [
                    _quickChip('Gần tôi', Icons.near_me_outlined, _f.sort == 'distance', () => _toggleSort('distance')),
                    _quickChip('Đang mở cửa', Icons.schedule, _f.openNow, () {
                      setState(() => _f.openNow = !_f.openNow);
                      _load();
                    }),
                    _quickChip('Giá tốt', Icons.local_offer_outlined, _f.sort == 'price_asc', () => _toggleSort('price_asc')),
                    _quickChip('Đánh giá cao', Icons.star_outline_rounded, _f.sort == 'rating', () => _toggleSort('rating')),
                  ],
                ),
              ),
            ),
            if (_loading && _items.isEmpty)
              const SliverFillRemaining(hasScrollBody: false, child: Center(child: CircularProgressIndicator()))
            else if (_error != null)
              SliverFillRemaining(hasScrollBody: false, child: ErrorView(_error!, onRetry: _load))
            else if (_items.isEmpty)
              const SliverFillRemaining(hasScrollBody: false, child: EmptyView('Không tìm thấy sân phù hợp', icon: Icons.search_off))
            else ...[
              if (featured.length > 1 && _search.text.isEmpty) ...[
                const SliverToBoxAdapter(child: _SectionHeader('Sân nổi bật', 'Được đánh giá cao nhất')),
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 210,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: featured.length > 5 ? 5 : featured.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 12),
                      itemBuilder: (_, i) => _FeaturedCard(venue: featured[i]),
                    ),
                  ),
                ),
              ],
              SliverToBoxAdapter(child: _SectionHeader('Tất cả sân', '${_items.length} cơ sở')),
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (_, i) => Padding(padding: const EdgeInsets.only(bottom: 14), child: VenueCard(venue: _items[i])),
                    childCount: _items.length,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String title;
  final String subtitle;
  const _SectionHeader(this.title, this.subtitle);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 12),
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text))),
        Text(subtitle, style: const TextStyle(fontSize: 13, color: AppColors.muted)),
      ]),
    );
  }
}

void _openVenue(BuildContext context, Venue v) {
  Navigator.push(context, MaterialPageRoute(builder: (_) => VenueDetailScreen(venueId: v.id)));
}

/// Thẻ ngang "Sân nổi bật"
class _FeaturedCard extends StatelessWidget {
  final Venue venue;
  const _FeaturedCard({required this.venue});

  @override
  Widget build(BuildContext context) {
    final v = venue;
    return GestureDetector(
      onTap: () => _openVenue(context, v),
      child: SizedBox(
        width: 260,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: Stack(fit: StackFit.expand, children: [
            NetImage(v.images.isNotEmpty ? v.images.first : null),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(colors: [Color(0x00000000), Color(0xCC000000)], begin: Alignment.topCenter, end: Alignment.bottomCenter, stops: [0.35, 1]),
              ),
            ),
            Positioned(top: 12, left: 12, child: RatingPill(rating: v.rating, count: v.reviewCount)),
            Positioned(
              left: 14,
              right: 14,
              bottom: 14,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(v.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                Row(children: [
                  const Icon(Icons.place, size: 14, color: Color(0xCCFFFFFF)),
                  const SizedBox(width: 2),
                  Expanded(child: Text(v.district ?? v.address, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 12))),
                  if (v.minPrice != null)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(10)),
                      child: Text('từ ${shortMoney(v.minPrice!)}/h', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.primaryDark)),
                    ),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

/// Thẻ cơ sở trong danh sách
class VenueCard extends StatelessWidget {
  final Venue venue;
  const VenueCard({super.key, required this.venue});

  @override
  Widget build(BuildContext context) {
    final v = venue;
    return SoftCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => _openVenue(context, v),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Stack(children: [
            NetImage(v.images.isNotEmpty ? v.images.first : null, height: 150, width: double.infinity, radius: const BorderRadius.vertical(top: Radius.circular(18))),
            Positioned(
              top: 12,
              left: 12,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(color: v.isOpenNow ? AppColors.accent : const Color(0xCC000000), borderRadius: BorderRadius.circular(20)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Container(width: 7, height: 7, decoration: BoxDecoration(color: v.isOpenNow ? AppColors.primary : Colors.white54, shape: BoxShape.circle)),
                  const SizedBox(width: 6),
                  Text(v.isOpenNow ? 'Đang mở cửa' : 'Đã đóng cửa',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: v.isOpenNow ? AppColors.primaryDark : Colors.white)),
                ]),
              ),
            ),
            Positioned(top: 12, right: 12, child: RatingPill(rating: v.rating, count: v.reviewCount)),
          ]),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(v.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppColors.text)),
              const SizedBox(height: 4),
              Row(children: [
                const Icon(Icons.place_outlined, size: 15, color: AppColors.muted),
                const SizedBox(width: 3),
                Expanded(child: Text(v.address, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
                if (v.distanceKm != null) Text(' · ${v.distanceKm!.toStringAsFixed(1)} km', style: const TextStyle(color: AppColors.primary, fontSize: 13, fontWeight: FontWeight.w700)),
              ]),
              const SizedBox(height: 10),
              Row(children: [
                _Meta(Icons.schedule, '${v.openTime}–${v.closeTime}'),
                const SizedBox(width: 12),
                _Meta(Icons.grid_view_rounded, '${v.activeCourts} sân'),
                const Spacer(),
                if (v.minPrice != null)
                  RichText(
                    text: TextSpan(children: [
                      TextSpan(text: money(v.minPrice), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.primary)),
                      const TextSpan(text: ' /giờ', style: TextStyle(fontSize: 12, color: AppColors.muted)),
                    ]),
                  ),
              ]),
              if (v.amenities.isNotEmpty) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: v.amenities
                      .take(4)
                      .map((a) => Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(color: AppColors.primarySoft, borderRadius: BorderRadius.circular(8)),
                            child: Row(mainAxisSize: MainAxisSize.min, children: [
                              Icon(amenityIcon(a), size: 13, color: AppColors.primary),
                              const SizedBox(width: 4),
                              Text(a, style: const TextStyle(fontSize: 11, color: AppColors.primaryDark, fontWeight: FontWeight.w600)),
                            ]),
                          ))
                      .toList(),
                ),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Meta extends StatelessWidget {
  final IconData icon;
  final String text;
  const _Meta(this.icon, this.text);

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 15, color: AppColors.muted),
        const SizedBox(width: 4),
        Text(text, style: const TextStyle(fontSize: 13, color: AppColors.text)),
      ]);
}
