import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/theme.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/common.dart';
import 'forgot_password_screen.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _id = TextEditingController();
  final _pw = TextEditingController();
  bool _loading = false;
  bool _obscure = true;

  @override
  void dispose() {
    _id.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _loading = true);
    try {
      await context.read<AuthProvider>().login(_id.text, _pw.text);
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    InputDecoration deco(String label, IconData icon, {Widget? suffix}) => InputDecoration(
          labelText: label,
          prefixIcon: Icon(icon),
          suffixIcon: suffix,
          filled: true,
          fillColor: AppColors.bg,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
        );
    // Chữ trên thanh trạng thái màu trắng vì phần đầu màn hình có nền xanh đậm
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
      backgroundColor: AppColors.primaryDark,
      body: SingleChildScrollView(
        child: Column(children: [
          // Phần đầu: nền xanh sân + logo quả cầu
          Container(
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(24, MediaQuery.of(context).padding.top + 48, 24, 40),
            decoration: const BoxDecoration(
              gradient: LinearGradient(colors: [AppColors.primary, AppColors.primaryDark], begin: Alignment.topLeft, end: Alignment.bottomRight),
            ),
            child: Column(children: [
              Container(
                width: 84,
                height: 84,
                decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(26)),
                child: const Icon(Icons.sports_tennis, size: 46, color: AppColors.primaryDark),
              ),
              const SizedBox(height: 16),
              const Text('ShuttleUp', style: TextStyle(fontSize: 32, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 0.5)),
              const SizedBox(height: 6),
              const Text('Đặt sân cầu lông chỉ trong 30 giây', style: TextStyle(color: Color(0xCCFFFFFF), fontSize: 15)),
            ]),
          ),
          // Form đăng nhập
          Container(
            constraints: BoxConstraints(minHeight: MediaQuery.of(context).size.height * 0.62),
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
            decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(30))),
            child: Form(
              key: _form,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                const Text('Đăng nhập', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: AppColors.text)),
                const SizedBox(height: 4),
                const Text('Chào mừng bạn quay lại sân!', style: TextStyle(color: AppColors.muted)),
                const SizedBox(height: 24),
                TextFormField(
                  controller: _id,
                  keyboardType: TextInputType.emailAddress,
                  decoration: deco('Email hoặc số điện thoại', Icons.person_outline),
                  validator: (v) => (v == null || v.trim().length < 3) ? 'Nhập email hoặc số điện thoại' : null,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _pw,
                  obscureText: _obscure,
                  decoration: deco(
                    'Mật khẩu',
                    Icons.lock_outline,
                    suffix: IconButton(icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _obscure = !_obscure)),
                  ),
                  validator: (v) => (v == null || v.isEmpty) ? 'Nhập mật khẩu' : null,
                  onFieldSubmitted: (_) => _submit(),
                ),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ForgotPasswordScreen())),
                    child: const Text('Quên mật khẩu?'),
                  ),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _loading ? null : _submit,
                  child: _loading ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Đăng nhập'),
                ),
                const SizedBox(height: 18),
                Row(children: [
                  const Expanded(child: Divider()),
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Text('hoặc', style: TextStyle(color: Colors.grey.shade500))),
                  const Expanded(child: Divider()),
                ]),
                const SizedBox(height: 18),
                OutlinedButton(
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterScreen())),
                  child: const Text('Tạo tài khoản mới'),
                ),
                const SizedBox(height: 24),
                Text('Tài khoản mẫu: khach@gmail.com / Khach@123', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey.shade500, fontSize: 12)),
              ]),
            ),
          ),
        ]),
      ),
    ),
    );
  }
}
