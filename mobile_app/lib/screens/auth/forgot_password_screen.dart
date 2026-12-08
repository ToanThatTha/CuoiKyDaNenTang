import 'package:flutter/material.dart';

import '../../core/api_client.dart';
import '../../widgets/common.dart';

/// KH01 — Quên mật khẩu: nhận OTP → đặt lại mật khẩu
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _id = TextEditingController();
  final _otp = TextEditingController();
  final _pw = TextEditingController();
  bool _sent = false;
  bool _loading = false;
  String? _devOtp;

  @override
  void dispose() {
    _id.dispose();
    _otp.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_id.text.trim().length < 3) {
      showSnack(context, 'Nhập email hoặc số điện thoại', error: true);
      return;
    }
    setState(() => _loading = true);
    try {
      final data = await api.post('/auth/forgot-password', data: {'identifier': _id.text.trim()});
      if (!mounted) return;
      setState(() {
        _sent = true;
        _devOtp = data['devOtp']?.toString();
      });
      showSnack(context, data['message'].toString());
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _reset() async {
    if (_otp.text.trim().length != 6) {
      showSnack(context, 'OTP gồm 6 số', error: true);
      return;
    }
    if (_pw.text.length < 6) {
      showSnack(context, 'Mật khẩu mới tối thiểu 6 ký tự', error: true);
      return;
    }
    setState(() => _loading = true);
    try {
      final data = await api.post('/auth/reset-password', data: {'identifier': _id.text.trim(), 'otp': _otp.text.trim(), 'newPassword': _pw.text});
      if (!mounted) return;
      showSnack(context, data['message'].toString());
      Navigator.pop(context);
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Quên mật khẩu')),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        TextField(controller: _id, enabled: !_sent, decoration: const InputDecoration(labelText: 'Email hoặc số điện thoại', border: OutlineInputBorder())),
        const SizedBox(height: 16),
        if (!_sent)
          FilledButton(onPressed: _loading ? null : _send, child: const Text('Gửi mã OTP'))
        else ...[
          if (_devOtp != null)
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              color: const Color(0xFFFEF3C7),
              child: Text('Môi trường dev (chưa cấu hình SMTP) — OTP: $_devOtp'),
            ),
          TextField(controller: _otp, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'Mã OTP', border: OutlineInputBorder())),
          const SizedBox(height: 8),
          TextField(controller: _pw, obscureText: true, decoration: const InputDecoration(labelText: 'Mật khẩu mới', border: OutlineInputBorder())),
          const SizedBox(height: 16),
          FilledButton(onPressed: _loading ? null : _reset, child: const Text('Đặt lại mật khẩu')),
          TextButton(onPressed: _loading ? null : _send, child: const Text('Gửi lại mã')),
        ],
      ]),
    );
  }
}
