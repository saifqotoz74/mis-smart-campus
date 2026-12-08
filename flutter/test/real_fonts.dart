// The fonts a person actually sees. Without this the test binding lays every string out in its own
// fixed-width font, so a 1.6 sweep measures the wrong widths and misses the overflow a reader sees.
//
// The app ships PlexAr (Arabic) and Fraunces (display numbers). English body text has no family of
// its own and falls to the platform's, which is Roboto on Android and on the rig's web build, so
// Roboto is loaded here and the English theme is pointed at it. MaterialIcons is loaded so an icon
// is drawn at the size the layout reserved for it.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:mis_campus/theme.dart';

bool _loaded = false;

/// Loads the real fonts once per test process. Safe to call from every boot helper.
Future<void> loadRealFonts() async {
  if (_loaded) return;
  TestWidgetsFlutterBinding.ensureInitialized();
  final sdk = _flutterRoot();
  await _load('PlexAr', [
    'assets/fonts/PlexAr-Regular.ttf',
    'assets/fonts/PlexAr-SemiBold.ttf',
    'assets/fonts/PlexAr-Bold.ttf',
  ]);
  await _load('Fraunces', ['assets/fonts/Fraunces.ttf']);
  if (sdk != null) {
    final dir = '$sdk/bin/cache/artifacts/material_fonts';
    await _load('Roboto', [
      '$dir/Roboto-Regular.ttf',
      '$dir/Roboto-Medium.ttf',
      '$dir/Roboto-Bold.ttf',
    ]);
    await _load('MaterialIcons', ['$dir/MaterialIcons-Regular.otf']);
  }
  _loaded = true;
}

/// The same theme the app builds, with English pointed at Roboto the way a device points it at the
/// platform font. Arabic already names PlexAr.
///
/// A label that carries its own text style (a filled button, a filter chip, a field label) does not
/// inherit from the theme's text theme, so naming the family only on textTheme left those in the
/// binding's test font, which paints every glyph as a filled box: a white block on a green button.
/// Every widget-level style names the family here, the way a device resolves it.
ThemeData realFontTheme(bool ar) {
  final t = buildTheme(ar);
  if (ar) return t;
  TextStyle? f(TextStyle? s) => s?.copyWith(fontFamily: 'Roboto', fontFamilyFallback: const ['PlexAr']);
  TextStyle? styleOf(ButtonStyle? b) => f(b?.textStyle?.resolve(<WidgetState>{}));
  ButtonStyle? btn(ButtonStyle? b) => b == null ? null : b.copyWith(textStyle: WidgetStatePropertyAll(styleOf(b)));
  return t.copyWith(
    textTheme: t.textTheme.apply(fontFamily: 'Roboto'),
    primaryTextTheme: t.primaryTextTheme.apply(fontFamily: 'Roboto'),
    appBarTheme: t.appBarTheme.copyWith(titleTextStyle: f(t.appBarTheme.titleTextStyle)),
    filledButtonTheme: FilledButtonThemeData(style: btn(t.filledButtonTheme.style)),
    outlinedButtonTheme: OutlinedButtonThemeData(style: btn(t.outlinedButtonTheme.style)),
    textButtonTheme: TextButtonThemeData(style: btn(t.textButtonTheme.style)),
    floatingActionButtonTheme: t.floatingActionButtonTheme.copyWith(extendedTextStyle: f(t.floatingActionButtonTheme.extendedTextStyle)),
    chipTheme: t.chipTheme.copyWith(labelStyle: f(t.chipTheme.labelStyle)),
    tabBarTheme: t.tabBarTheme.copyWith(labelStyle: f(t.tabBarTheme.labelStyle), unselectedLabelStyle: f(t.tabBarTheme.unselectedLabelStyle)),
    inputDecorationTheme: t.inputDecorationTheme.copyWith(labelStyle: f(t.inputDecorationTheme.labelStyle), floatingLabelStyle: f(t.inputDecorationTheme.floatingLabelStyle), errorStyle: f(t.inputDecorationTheme.errorStyle), hintStyle: f(t.inputDecorationTheme.hintStyle)),
    snackBarTheme: t.snackBarTheme.copyWith(contentTextStyle: f(t.snackBarTheme.contentTextStyle)),
    dialogTheme: t.dialogTheme.copyWith(titleTextStyle: f(t.dialogTheme.titleTextStyle), contentTextStyle: f(t.dialogTheme.contentTextStyle)),
  );
}


/// A DefaultTextStyle that names a family for every style that carries none. A `TextStyle(...)`
/// written inline in a widget has no family, so it lands in the binding's test font, which paints
/// every glyph as a filled box: that is the white block on a green button and the black block on a
/// chip. Text merges its own style over this one, so an inline label gets the family a device gives
/// it, and a frame from the harness shows what a person would see.
Widget realFontScope(Widget child, {required bool ar}) =>
    DefaultTextStyle.merge(style: TextStyle(fontFamily: ar ? 'PlexAr' : 'Roboto', fontFamilyFallback: const ['PlexAr']), child: child);

String? _flutterRoot() {
  final env = Platform.environment['FLUTTER_ROOT'];
  if (env != null && Directory(env).existsSync()) return env;
  // flutter test runs the SDK's own dart binary: <root>/bin/cache/dart-sdk/bin/dart
  var dir = File(Platform.resolvedExecutable).parent;
  for (var i = 0; i < 6; i++) {
    if (Directory('${dir.path}/bin/cache/artifacts/material_fonts').existsSync()) return dir.path;
    dir = dir.parent;
  }
  return null;
}

Future<void> _load(String family, List<String> paths) async {
  final loader = FontLoader(family);
  var any = false;
  for (final p in paths) {
    final f = File(p);
    if (!f.existsSync()) continue;
    loader.addFont(Future.value(ByteData.sublistView(f.readAsBytesSync())));
    any = true;
  }
  if (any) await loader.load();
}
