import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';

/// Mở trang thanh toán VNPAY (sandbox) trong WebView.
/// Khi cổng chuyển về Return URL của backend → backend xác minh chữ ký → đóng WebView.
class PaymentWebViewScreen extends StatefulWidget {
  final String url;
  final bool mock;
  const PaymentWebViewScreen({super.key, required this.url, this.mock = false});

  @override
  State<PaymentWebViewScreen> createState() => _PaymentWebViewScreenState();
}

class _PaymentWebViewScreenState extends State<PaymentWebViewScreen> {
  late final WebViewController _controller;
  int _progress = 0;
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(
        onProgress: (p) {
          if (mounted) setState(() => _progress = p);
        },
        onNavigationRequest: (req) {
          final uri = Uri.tryParse(req.url);
          // Mở app ngân hàng / ví (deeplink) bằng hệ điều hành
          if (uri != null && uri.scheme != 'http' && uri.scheme != 'https') {
            launchUrl(uri, mode: LaunchMode.externalApplication);
            return NavigationDecision.prevent;
          }
          return NavigationDecision.navigate;
        },
        onPageFinished: (url) {
          if (url.contains('/api/payments/vnpay/return') && !_closing) {
            _closing = true;
            Future<void>.delayed(const Duration(milliseconds: 1500), () {
              if (mounted) Navigator.pop(context, true);
            });
          }
        },
      ))
      ..loadRequest(Uri.parse(widget.url));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.mock ? 'Cổng thanh toán (giả lập)' : 'Thanh toán VNPAY'),
        bottom: _progress < 100 ? PreferredSize(preferredSize: const Size.fromHeight(3), child: LinearProgressIndicator(value: _progress / 100)) : null,
      ),
      body: WebViewWidget(controller: _controller),
    );
  }
}
