// 1.6: nothing clipped, nothing broken mid-word, and a badge never takes width from the text.
//
// Three things the rig caught at 1.6 on the way in: a tab reading "Approva" because the strip
// shared its width between fixed tabs, "Fees outstanding" broken as "Fees out / standing", and a
// status pill on an approvals card squeezing the description to one word a line. These are the
// checks that keep them fixed.
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/theme.dart';
import 'package:mis_campus/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'real_fonts.dart';

import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/screens/home.dart';
import 'package:mis_campus/screens/hr.dart';
import 'package:mis_campus/screens/inventory.dart';
import 'package:mis_campus/screens/library.dart';
import 'package:mis_campus/screens/office.dart';

Api apiWith(String role, Map<String, Object?> Function(String path) body) {
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    return http.Response(jsonEncode(body(p)), 200, headers: {'content-type': 'application/json'});
  }));
  api.token = 'x';
  api.user = {'role': role, 'name': 'Nour', 'id': 1, 'branch_id': 2};
  return api;
}

Future<void> boot(WidgetTester t, Widget w, {required bool ar, required double scale}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
  await loadRealFonts();
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
  await t.binding.setSurfaceSize(const Size(360, 800));
  await t.pumpWidget(MaterialApp(
    theme: realFontTheme(I18n.i.ar),
    builder: (c, ch) => MediaQuery(
      data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)),
      child: Directionality(textDirection: I18n.i.ar ? TextDirection.rtl : TextDirection.ltr, child: realFontScope(ch!, ar: I18n.i.ar)),
    ),
    home: Scaffold(body: w),
  ));
  await t.pumpAndSettle();
}

/// Fails if a label breaks inside a word. A single line cannot break anything; past that, every
/// line has to end at a space.
void expectWordBreaks(WidgetTester t, Finder f, String what) {
  final p = t.renderObject<RenderParagraph>(f);
  final text = p.text.toPlainText();
  final boxes = p.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: text.length));
  // Distinct line tops: an ellipsized single line can report more than one box.
  final lines = boxes.map((b) => b.top.roundToDouble()).toSet().length;
  if (lines < 2) return;
  for (final box in boxes) {
    final at = p.getPositionForOffset(Offset(box.right - 1, (box.top + box.bottom) / 2)).offset;
    if (at >= text.length - 1) continue;
    final ch = text[at];
    expect(ch == ' ' || ch == '\n', isTrue, reason: '$what breaks a word after "${text.substring(0, at + 1)}"');
  }
}

void main() {
  // The real fonts are loaded once, before any tree is built: loading them inside a test schedules
  // a system-fonts relayout after the tree is gone.
  setUpAll(loadRealFonts);

  for (final scale in [1.0, 1.3, 1.6]) {
    testWidgets('a row of stat tiles keeps its labels whole at ${scale}x', (t) async {
      SharedPreferences.setMockInitialValues({'lang': 'en'});
      await loadRealFonts();
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
      await t.binding.setSurfaceSize(const Size(360, 800));
      await t.pumpWidget(MaterialApp(
        theme: buildTheme(false),
        builder: (c, ch) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)), child: realFontScope(ch!, ar: I18n.i.ar)),
        home: Scaffold(
          body: ListView(padding: const EdgeInsets.all(12), children: [
            const StatRow(tiles: [
              StatTile('312', 'Applications', color: okColor),
              StatTile('28', 'Accepted', color: infoColor),
              StatTile('9', 'Waitlisted', color: warnColor),
              StatTile('1200.00', 'Outstanding', color: badColor),
            ]),
          ]),
        ),
      ));
      await t.pumpAndSettle();
      for (final label in ['Applications', 'Accepted', 'Waitlisted', 'Outstanding']) {
        expectWordBreaks(t, find.text(label), 'the tile label "$label"');
      }
      // A tile under the readable minimum drops the row to two per line: at 360 a four-across row
      // would give each tile 84, which is where a label starts breaking.
      final first = t.getRect(find.text('312'));
      final third = t.getRect(find.text('9'));
      expect(third.top > first.bottom, isTrue, reason: 'the tiles are still four across at ${scale}x');
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('a list under a floating primary can scroll its last card clear at 1.6', (t) async {
    SharedPreferences.setMockInitialValues({'lang': 'en'});
    await loadRealFonts();
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
    await t.binding.setSurfaceSize(const Size(360, 800));
    await t.pumpWidget(MaterialApp(
      theme: buildTheme(false),
      builder: (c, ch) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: const TextScaler.linear(1.6)), child: realFontScope(ch!, ar: I18n.i.ar)),
      home: Scaffold(
        floatingActionButton: primaryFab('New application', icon: const Icon(Icons.add), onPressed: () {}),
        body: Builder(builder: (c) => ListView.separated(
              padding: EdgeInsets.fromLTRB(12, 12, 12, fabClearance(c)),
              itemCount: 12,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (_, i) => SizedBox(height: 90, child: Card(child: Center(child: Text('Card $i')))),
            )),
      ),
    ));
    await t.pumpAndSettle();
    await t.drag(find.byType(ListView), const Offset(0, -2000));
    await t.pumpAndSettle();
    final card = t.getRect(find.text('Card 11'));
    final fab = t.getRect(find.byType(FloatingActionButton));
    expect(card.bottom <= fab.top, isTrue, reason: 'the last card is still under the floating primary: card $card, button $fab');
  });

  final tabs = <String, Widget Function(Api)>{
    'office': (a) => OfficeScreen(api: a),
    'hr': (a) => HrScreen(api: a),
    'inventory': (a) => InventoryScreen(api: a),
    'library': (a) => LibraryScreen(api: a),
  };
  for (final ar in [false, true]) {
    for (final e in tabs.entries) {
      testWidgets('${e.key} tabs read in full at 1.6 in ${ar ? 'Arabic' : 'English'}', (t) async {
        await boot(t, e.value(apiWith('super_admin', (_) => {})), ar: ar, scale: 1.6);
        final labels = find.descendant(of: find.byType(Tab), matching: find.byType(RichText));
        expect(labels, findsWidgets);
        for (final el in labels.evaluate()) {
          final p = el.renderObject! as RenderParagraph;
          expect(p.didExceedMaxLines, isFalse, reason: 'a tab label is cut off: "${p.text.toPlainText()}"');
        }
        expect(t.takeException(), isNull);
      });
    }

    testWidgets('the home figures keep their labels on word boundaries at 1.6 in ${ar ? 'Arabic' : 'English'}', (t) async {
      final api = apiWith('super_admin', (p) => p == '/dashboard'
          ? {'students': 312, 'attendance_today': {'present': 280, 'late': 4}, 'open_applications': 12, 'fees_outstanding_cents': 1240000}
          : {});
      await boot(t, HomeScreen(api: api), ar: ar, scale: 1.6);
      // The label goes through FitLabel, which never splits a word: it wraps between words and
      // shrinks the type only when a single word is wider than the space it has.
      expect(find.byType(FitLabel), findsWidgets, reason: 'the row labels are plain text again, so a word can be split');
      expect(t.takeException(), isNull);
    });

    testWidgets('a label and its figure keep a gap at 1.6 in ${ar ? 'Arabic' : 'English'}', (t) async {
      // A figure hard against the last letter of its label reads as part of the word.
      final api = apiWith('super_admin', (p) => p == '/dashboard'
          ? {'students': 312, 'attendance_today': {'present': 280, 'late': 4}, 'open_applications': 4, 'fees_outstanding_cents': 6525000}
          : {});
      await boot(t, HomeScreen(api: api), ar: ar, scale: 1.6);
      final label = t.getRect(find.text(I18n.i.tr('Open applications')));
      final figure = t.getRect(find.text('4'));
      final gap = ar ? (label.left - figure.right).abs() : (figure.left - label.right).abs();
      expect(gap >= 12, isTrue, reason: 'the figure sits ${gap.toStringAsFixed(1)} from its label');
      expect(t.takeException(), isNull);
    });

    testWidgets('a money figure is one line at 1.6 in ${ar ? 'Arabic' : 'English'}', (t) async {
      // A money value that breaks at the decimal point reads as two numbers: "65250." over "00".
      // Every figure renders on one line and shrinks to the width it has.
      final api = apiWith('super_admin', (p) => p == '/finance/summary'
          ? {'outstanding_cents': 6525000, 'billed_cents': 7525000, 'collected_cents': 1760000, 'overdue_cents': 240000}
          : {'invoices': []});
      await boot(t, FeesScreen(api: api), ar: ar, scale: 1.6);
      // The amount carries its unit now, so the figure is read inside the string rather than as the
      // whole string, and the unit is read with it: "65250.00" alone would pass with the currency
      // left behind on the next line.
      final unit = ar ? 'ج.م' : 'EGP';
      for (final figure in ['65250.00', '17600.00', '2400.00']) {
        // An amount is wrapped in an LTR isolate in Arabic so the sign stays before the digits,
        // which puts two invisible marks in the string; the figure itself is what is asserted.
        String plain(String x) => x.replaceAll('\u2066', '').replaceAll('\u2069', '');
        final f = find.byWidgetPredicate((w) => w is Text && plain(w.data ?? '').contains(figure));
        expect(f, findsOneWidget, reason: 'the figure $figure is not on the page');
        final w = t.widget<Text>(f);
        final full = w.data ?? '';
        expect(plain(full).contains(unit), isTrue, reason: 'the figure $figure does not carry its unit: "$full"');
        // It cannot wrap: one line, scaled down to the room it has.
        expect(w.maxLines, 1, reason: 'the figure $figure may wrap');
        expect(w.softWrap, isFalse, reason: 'the figure $figure may wrap');
      }
      expect(t.takeException(), isNull);
    });

    testWidgets('an approvals badge sits under the title at 1.6 in ${ar ? 'Arabic' : 'English'}', (t) async {
      final api = apiWith('super_admin', (p) => p == '/approvals'
          ? {
              'requests': [
                {'id': 1, 'kind': 'grade_change', 'old_value': 7, 'amount': 8, 'student': 'عمر خالد', 'status': 'pending', 'reason': 'The answer was marked wrong by mistake and the head of department agreed.', 'requested_name': 'Sara Adel'}
              ]
            }
          : {});
      await boot(t, OfficeScreen(api: api), ar: ar, scale: 1.6);
      final pill = t.getRect(find.byType(Pill).last);
      final title = t.getRect(find.textContaining(ar ? 'الدرجة' : 'Score').first);
      expect(pill.top >= title.bottom, isTrue, reason: 'the badge is still beside the title at 1.6');
      expect(t.takeException(), isNull);
    });
  }
}
