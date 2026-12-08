import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';

/// KH09 — Xem điểm trung bình và nhận xét của khách khác
class ReviewsScreen extends StatefulWidget {
  final Venue venue;
  const ReviewsScreen({super.key, required this.venue});

  @override
  State<ReviewsScreen> createState() => _ReviewsScreenState();
}

class _ReviewsScreenState extends State<ReviewsScreen> {
  final List<dynamic> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _more();
  }

  Future<void> _more() async {
    if (_loading) return;
    setState(() => _loading = true);
    try {
      final data = await api.get('/venues/${widget.venue.id}/reviews', query: {'page': _page, 'pageSize': 20});
      if (!mounted) return;
      setState(() {
        _items.addAll(data['items'] as List);
        _total = (data['total'] as num).toInt();
        _page++;
      });
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final v = widget.venue;
    final dist = v.ratingDistribution;
    final maxCount = dist.values.fold<int>(1, (m, e) => (e as num).toInt() > m ? (e).toInt() : m);
    return Scaffold(
      appBar: AppBar(title: Text('Đánh giá — ${v.name}')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Row(children: [
          Column(children: [
            Text(v.rating?.toStringAsFixed(1) ?? '–', style: const TextStyle(fontSize: 40, fontWeight: FontWeight.bold)),
            Stars(rating: v.rating ?? 0),
            Text('${v.reviewCount} đánh giá'),
          ]),
          const SizedBox(width: 24),
          Expanded(
            child: Column(
              children: [5, 4, 3, 2, 1].map((s) {
                final c = ((dist['$s'] ?? 0) as num).toInt();
                return Row(children: [
                  Text('$s'),
                  const Icon(Icons.star, size: 14, color: Colors.amber),
                  const SizedBox(width: 6),
                  Expanded(child: LinearProgressIndicator(value: c / maxCount, minHeight: 6, color: Colors.amber, backgroundColor: const Color(0xFFF3F4F6))),
                  SizedBox(width: 28, child: Text(' $c')),
                ]);
              }).toList(),
            ),
          ),
        ]),
        const Divider(height: 32),
        ..._items.map((r) => ReviewTile(review: Map<String, dynamic>.from(r))),
        if (_items.length < _total) TextButton(onPressed: _loading ? null : _more, child: const Text('Xem thêm')),
        if (_items.isEmpty && !_loading) const EmptyView('Chưa có đánh giá nào', icon: Icons.rate_review_outlined),
      ]),
    );
  }
}

class Stars extends StatelessWidget {
  final double rating;
  final double size;
  const Stars({super.key, required this.rating, this.size = 16});
  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: List.generate(5, (i) {
          final icon = rating >= i + 1 ? Icons.star : (rating > i ? Icons.star_half : Icons.star_border);
          return Icon(icon, color: Colors.amber, size: size);
        }),
      );
}

class ReviewTile extends StatelessWidget {
  final Map<String, dynamic> review;
  const ReviewTile({super.key, required this.review});

  @override
  Widget build(BuildContext context) {
    final name = review['user']?['fullName']?.toString() ?? 'Khách';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CircleAvatar(child: Text(name.isNotEmpty ? name[0] : '?')),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(name, style: const TextStyle(fontWeight: FontWeight.w600)),
            Row(children: [
              Stars(rating: (review['rating'] as num).toDouble(), size: 14),
              Flexible(
                child: Text('  ${review['court']?['name'] ?? ''} · ${dateTimeText(review['createdAt'])}',
                    overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
              ),
            ]),
            if ((review['comment'] ?? '').toString().isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(review['comment'].toString())),
          ]),
        ),
      ]),
    );
  }
}
