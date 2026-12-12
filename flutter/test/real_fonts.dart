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
ThemeData realFontTheme(bool ar) {
  final t = buildTheme(ar);
  if (ar) return t;
  return t.copyWith(
    textTheme: t.textTheme.apply(fontFamily: 'Roboto'),
    primaryTextTheme: t.primaryTextTheme.apply(fontFamily: 'Roboto'),
  );
}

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
