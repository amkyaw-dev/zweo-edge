import 'package:flutter/material.dart';

abstract final class ZColors {
  static const bg = Color(0xFF060A13);
  static const surface = Color(0xFF0C1424);
  static const card = Color(0xFF111C33);
  static const brand1 = Color(0xFF2FE6FF);
  static const brand2 = Color(0xFF5B8CFF);
  static const brand3 = Color(0xFF2CE6A6);
  static const brand4 = Color(0xFFFFD166);
  static const text = Color(0xFFE4EAF5);
  static const muted = Color(0xFF8A93A8);
  static const error = Color(0xFFFF6B6B);
  static const border = Color(0xFF223050);
}

const String bodyFont = 'Inter';
const String displayFont = 'Newsreader';
const String monoFont = 'JetBrains Mono';

ThemeData zeroMtTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    fontFamily: bodyFont,
    scaffoldBackgroundColor: ZColors.bg,
    colorScheme: const ColorScheme.dark(
      primary: ZColors.brand1,
      secondary: ZColors.brand2,
      tertiary: ZColors.brand3,
      error: ZColors.error,
      surface: ZColors.surface,
    ),
  );
  final body = base.textTheme
      .apply(bodyColor: ZColors.text, displayColor: ZColors.text)
      .apply(fontFamilyFallback: const ['Padauk']);
  TextStyle news(TextStyle? s, {double size = 30, FontWeight w = FontWeight.w700}) =>
      (s ?? const TextStyle()).copyWith(fontFamily: displayFont, fontSize: size, fontWeight: w);
  return base.copyWith(
    textTheme: body.copyWith(
      displayLarge: news(body.displayLarge, size: 42, w: FontWeight.w800),
      displayMedium: news(body.displayMedium, size: 36, w: FontWeight.w800),
      headlineLarge: news(body.headlineLarge, size: 30, w: FontWeight.w700),
      headlineMedium: news(body.headlineMedium, size: 24, w: FontWeight.w700),
    ),
    dividerColor: ZColors.border,
    canvasColor: ZColors.bg,
    cardColor: ZColors.card,
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: ZColors.surface,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: ZColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: ZColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: ZColors.brand1, width: 1.4),
      ),
      labelStyle: const TextStyle(color: ZColors.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: ZColors.brand1,
        foregroundColor: const Color(0xFF02131A),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
        textStyle: const TextStyle(fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: ZColors.brand1,
        side: const BorderSide(color: ZColors.brand1),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: ZColors.surface,
      indicatorColor: ZColors.brand1.withValues(alpha: 0.16),
      labelTextStyle: WidgetStatePropertyAll(
        const TextStyle(fontFamily: bodyFont, fontSize: 12, color: ZColors.text),
      ),
      iconTheme: const WidgetStatePropertyAll(IconThemeData(color: ZColors.muted)),
    ),
  );
}

TextStyle monoStyle({double size = 13, Color color = ZColors.text}) =>
    TextStyle(fontFamily: monoFont, fontSize: size, color: color);
