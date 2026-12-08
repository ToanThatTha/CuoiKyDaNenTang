import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/app_settings.dart';
import '../../core/config.dart';
import '../../core/theme.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/common.dart';

/// KH01 — Xem/cập nhật thông tin cá nhân, đổi mật khẩu, đăng xuất; xem hướng dẫn & chính sách
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final u = auth.user;
    // Chữ trên thanh trạng thái màu trắng vì phần đầu màn hình có nền xanh đậm
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
      body: ListView(padding: EdgeInsets.zero, children: [
        Container(
          padding: EdgeInsets.fromLTRB(20, MediaQuery.of(context).padding.top + 24, 20, 28),
          decoration: const BoxDecoration(
            gradient: LinearGradient(colors: [AppColors.primary, AppColors.primaryDark], begin: Alignment.topLeft, end: Alignment.bottomRight),
            borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
          ),
          child: Row(children: [
            CircleAvatar(
              radius: 34,
              backgroundColor: AppColors.accent,
              child: Text(u?.fullName.isNotEmpty == true ? u!.fullName[0] : '?', style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: AppColors.primaryDark)),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(u?.fullName ?? '', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Colors.white)),
                const SizedBox(height: 4),
                Text([u?.phone, u?.email].whereType<String>().join(' · '), style: const TextStyle(color: Color(0xCCFFFFFF))),
              ]),
            ),
          ]),
        ),
        if (u?.status == 'RESTRICTED')
          Container(
            margin: const EdgeInsets.all(16),
            padding: const EdgeInsets.all(12),
            color: const Color(0xFFFFEDD5),
            child: const Text('Tài khoản đang bị hạn chế: chỉ được giữ tối đa 1 đơn chưa hoàn thành.'),
          ),
        const SizedBox(height: 16),
        ListTile(
          leading: const Icon(Icons.edit_outlined),
          title: const Text('Cập nhật thông tin cá nhân'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const EditProfileScreen())),
        ),
        ListTile(
          leading: const Icon(Icons.lock_outline),
          title: const Text('Đổi mật khẩu'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ChangePasswordScreen())),
        ),
        ListTile(
          leading: const Icon(Icons.menu_book_outlined),
          title: const Text('Hướng dẫn & chính sách'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())),
        ),
        const Divider(),
        ListTile(
          leading: const Icon(Icons.logout, color: Colors.red),
          title: const Text('Đăng xuất', style: TextStyle(color: Colors.red)),
          onTap: () async {
            final ok = await showDialog<bool>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: const Text('Đăng xuất?'),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Không')),
                  FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Đăng xuất')),
                ],
              ),
            );
            if (ok == true && context.mounted) await context.read<AuthProvider>().logout();
          },
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Text('API: ${AppConfig.apiUrl}', textAlign: TextAlign.center, style: TextStyle(fontSize: 11, color: Colors.grey.shade500)),
        ),
      ]),
    ),
    );
  }
}

class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final _form = GlobalKey<FormState>();
  late final TextEditingController _name;
  late final TextEditingController _email;
  late final TextEditingController _phone;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final u = context.read<AuthProvider>().user;
    _name = TextEditingController(text: u?.fullName ?? '');
    _email = TextEditingController(text: u?.email ?? '');
    _phone = TextEditingController(text: u?.phone ?? '');
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _saving = true);
    try {
      await context.read<AuthProvider>().updateProfile(fullName: _name.text, email: _email.text, phone: _phone.text);
      if (!mounted) return;
      showSnack(context, 'Đã cập nhật thông tin');
      Navigator.pop(context);
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Thông tin cá nhân')),
      body: Form(
        key: _form,
        child: ListView(padding: const EdgeInsets.all(20), children: [
          TextFormField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Họ và tên', border: OutlineInputBorder()),
            validator: (v) => (v == null || v.trim().length < 2) ? 'Họ tên tối thiểu 2 ký tự' : null,
          ),
          const SizedBox(height: 14),
          TextFormField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(labelText: 'Số điện thoại', border: OutlineInputBorder()),
            validator: (v) {
              final s = v?.trim() ?? '';
              if (s.isNotEmpty && !RegExp(r'^(0|\+84)\d{9,10}$').hasMatch(s)) return 'Số điện thoại không hợp lệ';
              if (s.isEmpty && _email.text.trim().isEmpty) return 'Cần giữ ít nhất SĐT hoặc email';
              return null;
            },
          ),
          const SizedBox(height: 14),
          TextFormField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email', border: OutlineInputBorder()),
            validator: (v) {
              final s = v?.trim() ?? '';
              if (s.isNotEmpty && !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(s)) return 'Email không hợp lệ';
              return null;
            },
          ),
          const SizedBox(height: 24),
          FilledButton(onPressed: _saving ? null : _save, child: const Text('Lưu thay đổi')),
        ]),
      ),
    );
  }
}

class ChangePasswordScreen extends StatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  State<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends State<ChangePasswordScreen> {
  final _form = GlobalKey<FormState>();
  final _cur = TextEditingController();
  final _new = TextEditingController();
  final _new2 = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _cur.dispose();
    _new.dispose();
    _new2.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _saving = true);
    try {
      await context.read<AuthProvider>().changePassword(_cur.text, _new.text);
      if (!mounted) return;
      showSnack(context, 'Đổi mật khẩu thành công');
      Navigator.pop(context);
    } catch (e) {
      if (mounted) showSnack(context, ApiException.from(e).message, error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Đổi mật khẩu')),
      body: Form(
        key: _form,
        child: ListView(padding: const EdgeInsets.all(20), children: [
          TextFormField(controller: _cur, obscureText: true, decoration: const InputDecoration(labelText: 'Mật khẩu hiện tại', border: OutlineInputBorder()), validator: (v) => (v ?? '').isEmpty ? 'Nhập mật khẩu hiện tại' : null),
          const SizedBox(height: 14),
          TextFormField(controller: _new, obscureText: true, decoration: const InputDecoration(labelText: 'Mật khẩu mới', border: OutlineInputBorder()), validator: (v) => (v ?? '').length < 6 ? 'Tối thiểu 6 ký tự' : null),
          const SizedBox(height: 14),
          TextFormField(controller: _new2, obscureText: true, decoration: const InputDecoration(labelText: 'Nhập lại mật khẩu mới', border: OutlineInputBorder()), validator: (v) => v != _new.text ? 'Không khớp' : null),
          const SizedBox(height: 24),
          FilledButton(onPressed: _saving ? null : _save, child: const Text('Đổi mật khẩu')),
        ]),
      ),
    );
  }
}

class GuideScreen extends StatelessWidget {
  const GuideScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Hướng dẫn & chính sách')),
      body: FutureBuilder<Map<String, dynamic>>(
        future: PublicSettings.load(force: true),
        builder: (context, snap) {
          if (!snap.hasData) return const Center(child: CircularProgressIndicator());
          final g = PublicSettings.guide;
          final f = PublicSettings.facility;
          Widget sec(String title, String? body) => (body == null || body.isEmpty)
              ? const SizedBox()
              : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [SectionTitle(title), Text(body)]);
          return ListView(padding: const EdgeInsets.all(16), children: [
            sec('Hướng dẫn đặt sân', g['bookingGuide'] as String?),
            sec('Thanh toán', g['paymentGuide'] as String?),
            sec('Chính sách hủy / đổi lịch', g['cancellationPolicy'] as String?),
            sec('Nội quy chung', g['rules'] as String?),
            sec('Liên hệ', '${f['name'] ?? ''}\n${f['address'] ?? ''}\nHotline: ${f['phone'] ?? ''}'),
          ]);
        },
      ),
    );
  }
}
