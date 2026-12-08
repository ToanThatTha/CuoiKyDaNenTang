import 'package:flutter/material.dart';

/// Bảng màu "sân cầu lông": xanh thảm sân + vàng chanh quả cầu
class AppColors {
  static const primary = Color(0xFF0B6E4F);
  static const primaryDark = Color(0xFF053D2C);
  static const primarySoft = Color(0xFFE3F4EC);
  static const accent = Color(0xFFC8F031);
  static const bg = Color(0xFFF2F5F3);
  static const text = Color(0xFF0F1F17);
  static const muted = Color(0xFF6B7A72);
  static const border = Color(0xFFE2E8E4);
  static const danger = Color(0xFFDC2626);
  static const warning = Color(0xFFF59E0B);
  static const star = Color(0xFFFFB400);
}

ThemeData buildAppTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.primary,
    primary: AppColors.primary,
    secondary: AppColors.accent,
    surface: Colors.white,
  );
  final rounded = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.bg,
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: AppColors.accent,
      elevation: 8,
      height: 68,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 12,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: states.contains(WidgetState.selected) ? AppColors.primaryDark : AppColors.muted,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(color: states.contains(WidgetState.selected) ? AppColors.primaryDark : AppColors.muted),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        minimumSize: const Size(0, 50),
        shape: rounded,
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.primary,
        minimumSize: const Size(0, 46),
        shape: rounded,
        side: const BorderSide(color: AppColors.border),
      ),
    ),
  );
}
