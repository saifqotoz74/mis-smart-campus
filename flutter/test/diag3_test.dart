// Which one is it: the harness or the app? The same primary button, in the app's own theme, at 390
// and 360/1.6, with the button label's font family resolved the way a device resolves it and left
// as the test binding leaves it.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/clinic.dart';
import 'package:mis_campus/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'real_fonts.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

Api api() {
  final a = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    if (p.startsWith('/classes')) return j({'classes': [{'id': 1, 'name': 'A', 'grade_name': 'Grade 5', 'enrolled': 8, 'year_id': 1}]});
    return j({'error': 'Not found'}, 404);
  }));
  a.token = 'x';
  a.user = {'role': 'nurse', 'name': 'U', 'id': 1};
  return a;
}

ThemeData deviceTheme(bool ar) {
  final t = realFontTheme(ar);
  final base = t.filledButtonTheme.style ?? const ButtonStyle();
  final st = base.textStyle!.resolve(<WidgetState>{})!;
  return t.copyWith(
    filledButtonTheme: FilledButtonThemeData(
      style: base.copyWith(textStyle: WidgetStatePropertyAll(st.copyWith(fontFamily: ar ? 'PlexAr' : 'Roboto'))),
    ),
  );
}

Future<void> frame(WidgetTester t, Widget w, String out, {required double w0, required double scale, required bool ar, required bool device}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
  final key = GlobalKey();
  await t.binding.setSurfaceSize(Size(w0, 900));
  await t.pumpWidget(MaterialApp(
    theme: device ? deviceTheme(ar) : realFontTheme(ar),
    builder: (c, ch) => MediaQuery(
      data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)),
      child: Directionality(textDirection: ar ? TextDirection.rtl : TextDirection.ltr, child: ch!),
    ),
    home: RepaintBoundary(key: key, child: w),
  ));
  await t.pumpAndSettle();
  final b = key.currentContext!.findRenderObject() as RenderRepaintBoundary;
  await t.runAsync(() async {
    final img = await b.toImage(pixelRatio: 2);
    final bytes = await img.toByteData(format: ui.ImageByteFormat.png);
    File(out).writeAsBytesSync(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(loadRealFonts);
  test('what the button label asks for', () {
    for (final ar in [false, true]) {
      final t = buildTheme(ar);
      final st = t.filledButtonTheme.style!.textStyle!.resolve(<WidgetState>{})!;
      print('ar=$ar buttonFamily=${st.fontFamily} size=${st.fontSize} themeFamily=${t.textTheme.labelLarge?.fontFamily} chip=${t.chipTheme.labelStyle?.fontFamily}');
    }
  });
  testWidgets('390 binding', (t) async => frame(t, NewVisitScreen(api: api()), '/downloads/mis-pass/frames/_btn_390_binding.png', w0: 390, scale: 1.0, ar: false, device: false));
  testWidgets('390 device', (t) async => frame(t, NewVisitScreen(api: api()), '/downloads/mis-pass/frames/_btn_390_device.png', w0: 390, scale: 1.0, ar: false, device: true));
  testWidgets('360x1.6 binding', (t) async => frame(t, NewVisitScreen(api: api()), '/downloads/mis-pass/frames/_btn_36016_binding.png', w0: 360, scale: 1.6, ar: false, device: false));
  testWidgets('360x1.6 device', (t) async => frame(t, NewVisitScreen(api: api()), '/downloads/mis-pass/frames/_btn_36016_device.png', w0: 360, scale: 1.6, ar: false, device: true));
  testWidgets('390 arabic device', (t) async => frame(t, NewVisitScreen(api: api()), '/downloads/mis-pass/frames/_btn_390_ar_device.png', w0: 390, scale: 1.0, ar: true, device: true));
}
