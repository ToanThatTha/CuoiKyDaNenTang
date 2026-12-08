import 'package:flutter/material.dart';

import '../core/config.dart';
import '../core/format.dart';
import '../core/theme.dart';

const brandGreen = AppColors.primary;

class StatusChip extends StatelessWidget {
  final StatusStyle? style;
  final String fallback;
  const StatusChip(this.style, {super.key, this.fallback = ''});

  @override
  Widget build(BuildContext context) {
    final s = style ?? StatusStyle(fallback, Colors.grey);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        border: Border.all(color: s.color),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(s.label, style: TextStyle(color: s.color, fontSize: 12, fontWeight: FontWeight.w600)),
    );
  }
}

class ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;
  const ErrorView(this.message, {super.key, this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.cloud_off, size: 48, color: Colors.grey),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          if (onRetry != null) ...[
            const SizedBox(height: 12),
            FilledButton.tonal(onPressed: onRetry, child: const Text('Thử lại')),
          ],
        ]),
      ),
    );
  }
}

class EmptyView extends StatelessWidget {
  final String message;
  final IconData icon;
  const EmptyView(this.message, {super.key, this.icon = Icons.inbox_outlined});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 56, color: Colors.grey.shade400),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center, style: TextStyle(color: Colors.grey.shade600)),
        ]),
      ),
    );
  }
}

/// Ảnh từ server; không có ảnh thì hiện nền màu + biểu tượng
class NetImage extends StatelessWidget {
  final String? path;
  final double? height;
  final double? width;
  final BorderRadius? radius;
  const NetImage(this.path, {super.key, this.height, this.width, this.radius});

  @override
  Widget build(BuildContext context) {
    final url = AppConfig.fileUrl(path);
    final placeholder = CourtPlaceholder(height: height, width: width);
    final child = url == null
        ? placeholder
        : Image.network(url, height: height, width: width, fit: BoxFit.cover, errorBuilder: (_, __, ___) => placeholder);
    return ClipRRect(borderRadius: radius ?? BorderRadius.zero, child: child);
  }
}

/// Ảnh thay thế khi cơ sở chưa có ảnh: mặt sân cầu lông vẽ bằng code
class CourtPlaceholder extends StatelessWidget {
  final double? height;
  final double? width;
  const CourtPlaceholder({super.key, this.height, this.width});

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      width: width,
      decoration: const BoxDecoration(
        gradient: LinearGradient(colors: [Color(0xFF0E8A61), AppColors.primaryDark], begin: Alignment.topLeft, end: Alignment.bottomRight),
      ),
      child: CustomPaint(
        painter: _CourtPainter(),
        child: const Center(child: Icon(Icons.sports_tennis, color: AppColors.accent, size: 44)),
      ),
    );
  }
}

class _CourtPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = const Color(0x66FFFFFF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    final w = size.width;
    final h = size.height;
    final r = Rect.fromLTWH(w * 0.08, h * 0.12, w * 0.84, h * 0.76);
    canvas.drawRect(r, p);
    canvas.drawLine(Offset(r.center.dx, r.top), Offset(r.center.dx, r.bottom), p); // lưới
    canvas.drawLine(Offset(r.left + r.width * 0.35, r.top), Offset(r.left + r.width * 0.35, r.bottom), p);
    canvas.drawLine(Offset(r.left + r.width * 0.65, r.top), Offset(r.left + r.width * 0.65, r.bottom), p);
    canvas.drawLine(Offset(r.left, r.center.dy), Offset(r.left + r.width * 0.35, r.center.dy), p);
    canvas.drawLine(Offset(r.left + r.width * 0.65, r.center.dy), Offset(r.right, r.center.dy), p);
    canvas.drawLine(Offset(r.left, r.top + r.height * 0.08), Offset(r.right, r.top + r.height * 0.08), p);
    canvas.drawLine(Offset(r.left, r.bottom - r.height * 0.08), Offset(r.right, r.bottom - r.height * 0.08), p);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Thẻ trắng bo góc dùng chung
class SoftCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry margin;
  const SoftCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.margin = EdgeInsets.zero});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: margin,
      padding: padding,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        boxShadow: const [BoxShadow(color: Color(0x0F0B3D2C), blurRadius: 16, offset: Offset(0, 6))],
      ),
      child: child,
    );
  }
}

/// Nhãn điểm đánh giá ★ 4.5 (12)
class RatingPill extends StatelessWidget {
  final double? rating;
  final int count;
  final bool dark;
  const RatingPill({super.key, required this.rating, this.count = 0, this.dark = false});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: dark ? const Color(0xCC000000) : Colors.white, borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.star_rounded, color: AppColors.star, size: 16),
        const SizedBox(width: 2),
        Text(
          rating == null ? 'Mới' : '${rating!.toStringAsFixed(1)}${count > 0 ? ' ($count)' : ''}',
          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: dark ? Colors.white : AppColors.text),
        ),
      ]),
    );
  }
}

/// Biểu tượng cho từng tiện ích của sân
IconData amenityIcon(String name) {
  final n = name.toLowerCase();
  if (n.contains('wifi')) return Icons.wifi;
  if (n.contains('xe')) return Icons.local_parking;
  if (n.contains('nước') || n.contains('nuoc')) return Icons.local_drink_outlined;
  if (n.contains('lạnh') || n.contains('lanh')) return Icons.ac_unit;
  if (n.contains('thay đồ') || n.contains('thay do')) return Icons.checkroom;
  if (n.contains('vợt') || n.contains('vot')) return Icons.sports_tennis;
  if (n.contains('căng tin') || n.contains('ăn')) return Icons.restaurant;
  return Icons.check_circle_outline;
}

/// "60k" từ 60000
String shortMoney(num v) => v >= 1000 ? '${(v / 1000).round()}k' : '$v';

void showSnack(BuildContext context, String msg, {bool error = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(msg), backgroundColor: error ? const Color(0xFFB91C1C) : null));
}

class InfoRow extends StatelessWidget {
  final String label;
  final Widget value;
  const InfoRow(this.label, this.value, {super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 120, child: Text(label, style: TextStyle(color: Colors.grey.shade600))),
        Expanded(child: value),
      ]),
    );
  }
}

class SectionTitle extends StatelessWidget {
  final String text;
  const SectionTitle(this.text, {super.key});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(0, 16, 0, 8),
        child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
      );
}
