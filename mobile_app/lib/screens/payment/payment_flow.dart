import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../core/format.dart';
import '../../widgets/common.dart';
import 'payment_webview_screen.dart';

/// KH06 — Luồng thanh toán trực tuyến:
/// chọn cọc/toàn bộ → backend tạo URL ký HMAC → WebView cổng VNPAY → backend xác minh → app kiểm tra trạng thái
class PaymentFlow {
  /// Trả về trạng thái giao dịch cuối cùng ('SUCCESS' | 'FAILED' | 'PENDING') hoặc null nếu người dùng hủy
  static Future<String?> start(BuildContext context, {required int bookingId, required int deposit, required int total, int paidAmount = 0}) async {
    String purpose = 'FULL';
    final remaining = total - paidAmount;
    if (deposit > 0 && paidAmount < deposit) {
      final choice = await showModalBottomSheet<String>(
        context: context,
        showDragHandle: true,
        builder: (ctx) => SafeArea(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Text('Chọn số tiền thanh toán', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            ListTile(
              leading: const Icon(Icons.savings_outlined, color: brandGreen),
              title: Text('Đặt cọc ${money(deposit - paidAmount)}'),
              subtitle: const Text('Phần còn lại thanh toán tại quầy'),
              onTap: () => Navigator.pop(ctx, 'DEPOSIT'),
            ),
            ListTile(
              leading: const Icon(Icons.verified_outlined, color: brandGreen),
              title: Text('Thanh toán toàn bộ ${money(remaining)}'),
              onTap: () => Navigator.pop(ctx, 'FULL'),
            ),
            const SizedBox(height: 8),
          ]),
        ),
      );
      if (choice == null) return null;
      purpose = choice;
    }
    if (!context.mounted) return null;

    Map<String, dynamic> created;
    try {
      created = Map<String, dynamic>.from(await api.post('/payments/vnpay/create', data: {'bookingId': bookingId, 'purpose': purpose}));
    } catch (e) {
      if (context.mounted) showSnack(context, ApiException.from(e).message, error: true);
      return null;
    }
    if (!context.mounted) return null;

    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => PaymentWebViewScreen(url: created['paymentUrl'] as String, mock: created['mock'] == true)),
    );

    // Kết quả luôn lấy từ backend (đã xác minh chữ ký), không tin dữ liệu từ WebView
    String status = 'PENDING';
    Map<String, dynamic>? info;
    for (var i = 0; i < 3; i++) {
      try {
        info = Map<String, dynamic>.from(await api.get('/payments/${created['txnRef']}/status'));
        status = info['status'] as String;
        if (status != 'PENDING') break;
      } catch (_) {}
      await Future<void>.delayed(const Duration(seconds: 1));
    }
    if (!context.mounted) return status;
    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        icon: Icon(
          status == 'SUCCESS' ? Icons.check_circle : (status == 'PENDING' ? Icons.hourglass_top : Icons.error),
          color: status == 'SUCCESS' ? brandGreen : (status == 'PENDING' ? Colors.orange : Colors.red),
          size: 48,
        ),
        title: Text(status == 'SUCCESS' ? 'Thanh toán thành công' : (status == 'PENDING' ? 'Giao dịch đang chờ xử lý' : 'Thanh toán không thành công')),
        content: Text(
          status == 'SUCCESS'
              ? 'Đã thanh toán ${money(info?['amount'] as num?)}.\nMã giao dịch: ${info?['gatewayTransactionNo'] ?? info?['txnRef']}\nBiên nhận: ${info?['receiptNo'] ?? ''}'
              : status == 'PENDING'
                  ? 'Hệ thống chưa nhận được kết quả từ cổng thanh toán. Vui lòng kiểm tra lại sau ít phút trong mục Lịch đặt.'
                  : 'Giao dịch bị hủy hoặc thất bại (mã ${info?['responseCode'] ?? '-'}). Bạn có thể thử lại.',
        ),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đóng'))],
      ),
    );
    return status;
  }
}
