import 'package:flutter/material.dart';

/// v6 design tokens (approved web reference). Fonts: Fraunces for big headings and numbers, IBM Plex Sans Arabic ("PlexAr") for Arabic.
const paper = Color(0xFFF6F1E7);
const cardColor = Color(0xFFFFFDF8);
const ink = Color(0xFF17221F);
const ink2 = Color(0xFF53605A);
const ink3 = Color(0xFF66706A);
const lineColor = Color(0xFFE6DFCE);
const brand = Color(0xFF0E6556);
const brandDark = Color(0xFF0A4A3F);
const brandTint = Color(0xFFD9EBE4);
const saffron = Color(0xFFE3A62B);
const saffronTint = Color(0xFFFBEBC6);
const okColor = Color(0xFF176A41);
const okTint = Color(0xFFDDF0E4);
const warnColor = Color(0xFF8A5A00);
const badColor = Color(0xFFA63D25);
const badTint = Color(0xFFF7DDD4);
const infoColor = Color(0xFF1F5A9E);
const infoTint = Color(0xFFDCE8F6);

/// Spacing scale and page gutter.
const sp4 = 4.0, sp8 = 8.0, sp12 = 12.0, sp16 = 16.0, sp24 = 24.0, sp32 = 32.0, gutter = 18.0;

/// The scale as one function, so a call site names a step instead of a number: 1 is 4, 2 is 8, 3 is
/// 12, 4 is 16, 6 is 24 and 8 is 32. Every step is a multiple of 4, and the six constants above are
/// its whole vocabulary. gutter (18) is not a step: it is the page gutter and the one value in the
/// scale that is off the 4 grid, so it is named rather than numbered.
double space(int step) => switch (step) {
      1 => sp4,
      2 => sp8,
      3 => sp12,
      4 => sp16,
      6 => sp24,
      8 => sp32,
      _ => throw ArgumentError('$step is not a spacing step: use 1, 2, 3, 4, 6 or 8'),
    };

/// How far spacing follows the text scale. The type may grow to 1.6; spacing stops at 1.25, so a
/// card breathes more at a large scale without its padding doubling: at 1.6 a 16 padding becomes 20
/// rather than 25.6, which is 8px of extra height on a card instead of 19, and the 1.6 layout sweeps
/// (one scroll, nothing cut short) still fit.
const spaceScaleCap = 1.25;

/// A step, grown with the system text up to [spaceScaleCap]. Shared components use this so their
/// insets are not fixed while the words inside them grow by 60%.
double spaceFor(BuildContext context, int step) =>
    space(step) * MediaQuery.textScalerOf(context).scale(1).clamp(1.0, spaceScaleCap);

/// Vertical rhythm: a card sits 16 from the next card, a section 32 from the one before it, and a
/// section header keeps 8 more above itself than that gap.
const gapCard = sp16, gapSection = sp32, gapHeader = sp8;

/// The space between a chip band and the first card under it, so every tabbed list starts the same.
const bandGap = sp16;

/// The floating bottom bar in shell.dart: 4 top margin + 7 padding + 52 tab + 7 padding + 12 bottom
/// margin = 82. Pages render in the Scaffold body above it, so a page body ends with this much
/// padding below its last card; the app already used 88 to 96 in the lists that had it right, and
/// this is the same number derived from the bar itself.
const navBarHeight = 82.0, navBarClearance = navBarHeight + sp16;

/// Radii: 10 chips, 16 buttons and fields, 22 cards, 26 hero, 28 sheets.
const rChip = 10.0, rButton = 16.0, rCard = 22.0, rHero = 26.0, rSheet = 28.0;

const displayFont = 'Fraunces';
const arabicFont = 'PlexAr';

List<BoxShadow> get cardShadow => [BoxShadow(color: ink.withValues(alpha: 0.05), blurRadius: 2, offset: const Offset(0, 1)), BoxShadow(color: ink.withValues(alpha: 0.10), blurRadius: 26, spreadRadius: -12, offset: const Offset(0, 10))];

ThemeData buildTheme(bool ar) {
  final scheme = ColorScheme.fromSeed(seedColor: brand, brightness: Brightness.light).copyWith(
    primary: brand,
    onPrimary: Colors.white,
    primaryContainer: brandTint,
    onPrimaryContainer: brandDark,
    secondary: saffron,
    onSecondary: ink,
    secondaryContainer: saffronTint,
    surface: cardColor,
    onSurface: ink,
    onSurfaceVariant: ink2,
    outline: ink3,
    outlineVariant: lineColor,
    error: badColor,
    onError: Colors.white,
    errorContainer: badTint,
    surfaceTint: Colors.transparent,
  );
  final family = ar ? arabicFont : null;
  final fallback = const [arabicFont];
  TextStyle s(double size, {FontWeight w = FontWeight.w400, Color c = ink, double? h, bool display = false}) => TextStyle(fontFamily: display ? displayFont : family, fontFamilyFallback: fallback, fontSize: size, fontWeight: w, color: c, height: h ?? (ar ? 1.8 : 1.5), letterSpacing: display && !ar ? -0.3 : 0);
  final text = TextTheme(
    displaySmall: s(31, w: FontWeight.w600, display: true, h: ar ? 1.5 : 1.15),
    headlineMedium: s(31, w: FontWeight.w600, display: true, h: ar ? 1.5 : 1.15),
    headlineSmall: s(25, w: FontWeight.w600, display: true, h: ar ? 1.5 : 1.2),
    titleLarge: s(19, w: FontWeight.w600, h: ar ? 1.6 : 1.3),
    titleMedium: s(17, w: FontWeight.w600, h: ar ? 1.6 : 1.3),
    titleSmall: s(15, w: FontWeight.w600, h: ar ? 1.6 : 1.4),
    bodyLarge: s(ar ? 16 : 15),
    bodyMedium: s(ar ? 16 : 14),
    bodySmall: s(13, c: ink2, h: ar ? 1.6 : 1.4),
    labelLarge: s(ar ? 16 : 15, w: FontWeight.w600, h: 1.3),
    labelMedium: s(13, w: FontWeight.w600, h: 1.3),
    labelSmall: s(12, w: FontWeight.w600, c: ink2, h: 1.3),
  );
  OutlineInputBorder border(Color c, [double w = 1.5]) => OutlineInputBorder(borderRadius: BorderRadius.circular(rButton), borderSide: BorderSide(color: c, width: w));
  const minTouch = Size(0, 48);
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(rButton));
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: paper,
    fontFamily: family,
    fontFamilyFallback: fallback,
    textTheme: text,
    primaryTextTheme: text,
    splashFactory: InkRipple.splashFactory,
    appBarTheme: AppBarTheme(backgroundColor: cardColor, foregroundColor: ink, elevation: 0, scrolledUnderElevation: 0, surfaceTintColor: Colors.transparent, centerTitle: false, shape: const Border(bottom: BorderSide(color: lineColor)), titleTextStyle: s(19, w: FontWeight.w600, display: true, h: ar ? 1.5 : 1.3)),
    cardTheme: CardThemeData(color: cardColor, elevation: 0, margin: const EdgeInsets.symmetric(vertical: sp4), surfaceTintColor: Colors.transparent, shadowColor: Colors.transparent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rCard), side: const BorderSide(color: lineColor))),
    listTileTheme: const ListTileThemeData(contentPadding: EdgeInsets.symmetric(horizontal: 16), minVerticalPadding: 10, iconColor: ink2, textColor: ink),
    dividerTheme: const DividerThemeData(color: lineColor, thickness: 1, space: 1),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: brand, foregroundColor: Colors.white, minimumSize: const Size(0, 52), shape: shape, textStyle: text.labelLarge, padding: const EdgeInsets.symmetric(horizontal: 22))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: brandDark, minimumSize: minTouch, shape: shape, side: const BorderSide(color: lineColor, width: 1.5), textStyle: text.labelLarge, padding: const EdgeInsets.symmetric(horizontal: 18))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: brand, minimumSize: minTouch, shape: shape, textStyle: text.labelLarge)),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(44, 44), foregroundColor: ink)),
    floatingActionButtonTheme: FloatingActionButtonThemeData(backgroundColor: brand, foregroundColor: Colors.white, elevation: 3, extendedTextStyle: text.labelLarge, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rButton))),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: cardColor,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: border(lineColor),
      enabledBorder: border(lineColor),
      focusedBorder: border(brand, 2),
      errorBorder: border(badColor),
      focusedErrorBorder: border(badColor, 2),
      labelStyle: s(ar ? 16 : 15, c: ink2),
      floatingLabelStyle: s(14, c: brandDark, w: FontWeight.w600),
      errorStyle: s(13, c: badColor),
    ),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: ink, contentTextStyle: s(14, c: Colors.white), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)), actionTextColor: saffron),
    dialogTheme: DialogThemeData(backgroundColor: cardColor, surfaceTintColor: Colors.transparent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rCard)), titleTextStyle: s(19, w: FontWeight.w600, h: ar ? 1.6 : 1.3), contentTextStyle: s(ar ? 16 : 14.5, c: ink2)),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: cardColor, surfaceTintColor: Colors.transparent, showDragHandle: true, dragHandleColor: lineColor, shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(rSheet)))),
    tabBarTheme: TabBarThemeData(labelColor: brandDark, unselectedLabelColor: ink2, indicatorColor: brand, dividerColor: lineColor, labelStyle: text.labelLarge, unselectedLabelStyle: text.labelLarge?.copyWith(fontWeight: FontWeight.w500)),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: brand, linearTrackColor: lineColor, linearMinHeight: 8),
    chipTheme: ChipThemeData(backgroundColor: cardColor, selectedColor: brandTint, side: const BorderSide(color: lineColor), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rChip)), labelStyle: text.labelMedium),
    checkboxTheme: CheckboxThemeData(fillColor: WidgetStateProperty.resolveWith((st) => st.contains(WidgetState.selected) ? brand : null)),
    radioTheme: RadioThemeData(fillColor: WidgetStateProperty.resolveWith((st) => st.contains(WidgetState.selected) ? brand : ink3)),
    switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((st) => st.contains(WidgetState.selected) ? Colors.white : ink3), trackColor: WidgetStateProperty.resolveWith((st) => st.contains(WidgetState.selected) ? brand : lineColor)),
  );
}
