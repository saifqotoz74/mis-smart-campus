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
import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'real_fonts.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

Api rig() {
  final a = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    if (p == '/invoices') return j({'invoices': [{'id': 1, 'student_name': 'Abdelrahman Mohamed Sallam', 'student_no': 'S1', 'description': 'Term 1 tuition - Grade 1', 'due_on': '2026-12-01', 'balance_cents': 6525000, 'state': 'partial'}]});
    if (p == '/finance/summary') return j({'billed_cents': 6525000, 'collected_cents': 3000000, 'outstanding_cents': 3525000, 'overdue_cents': 240000});
    return j({'error': 'Not found'}, 404);
  }));
  a.token = 'x';
  a.user = {'role': 'finance', 'name': 'U', 'id': 1};
  return a;
}

Future<void> frame(WidgetTester t, String out, {required bool ar, required double scale}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
  final key = GlobalKey();
  await t.binding.setSurfaceSize(const Size(360, 1400));
  await t.pumpWidget(MaterialApp(
    theme: realFontTheme(ar),
    builder: (c, ch) => MediaQuery(
      data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)),
      child: Directionality(textDirection: ar ? TextDirection.rtl : TextDirection.ltr, child: realFontScope(ch!, ar: ar)),
    ),
    home: RepaintBoundary(key: key, child: FeesScreen(api: rig())),
  ));
  await t.pumpAndSettle();
  for (final w in t.widgetList<Text>(find.byType(Text))) {
    final d = (w.data ?? '');
    if (!d.contains('65250') && !d.contains('35250') && !d.contains('30000')) continue;
    final p = t.renderObject<RenderParagraph>(find.byWidget(w));
    print('scale=$scale ar=$ar data="$d" decoration=${w.style?.decoration} color=${w.style?.color} maxLines=${w.maxLines} didExceed=${p.debugHasOverflowShader}');
  }
  final b = key.currentContext!.findRenderObject() as RenderRepaintBoundary;
  await t.runAsync(() async {
    final img = await b.toImage(pixelRatio: 2);
    final bytes = await img.toByteData(format: ui.ImageByteFormat.png);
    File(out).writeAsBytesSync(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(loadRealFonts);
  testWidgets('fees 1.0 en', (t) async => frame(t, '/downloads/mis-pass/frames/_fees_10_en.png', ar: false, scale: 1.0));
  testWidgets('fees 1.6 en', (t) async => frame(t, '/downloads/mis-pass/frames/_fees_16_en.png', ar: false, scale: 1.6));
}
