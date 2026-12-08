import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';

import 'core/theme.dart';
import 'providers/auth_provider.dart';
import 'providers/notification_provider.dart';
import 'screens/auth/login_screen.dart';
import 'screens/home_shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('vi');
  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()..restore()),
        ChangeNotifierProvider(create: (_) => NotificationProvider()),
      ],
      child: const ShuttleUpApp(),
    ),
  );
}

class ShuttleUpApp extends StatelessWidget {
  const ShuttleUpApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ShuttleUp — Đặt sân cầu lông',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      home: const _AuthGate(),
    );
  }
}

/// Điều hướng theo trạng thái đăng nhập
class _AuthGate extends StatelessWidget {
  const _AuthGate();

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    switch (auth.state) {
      case AuthState.unknown:
        return const Scaffold(body: Center(child: CircularProgressIndicator()));
      case AuthState.loggedOut:
        context.read<NotificationProvider>().stop();
        return const LoginScreen();
      case AuthState.loggedIn:
        return const HomeShell();
    }
  }
}
