// Three defects the owner read off the deployed build at 1.6, each reproduced here with the data it
// failed on: the fees filter chips, an Arabic student name on a fee card, and a cafeteria purchase
// in the wallet. None of them throws: a chip sits off the screen edge, a name is cut with an
// ellipsis, a description is squeezed to three characters. So each one is measured, not eyeballed.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/clinic.dart';
import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/screens/notifications.dart';
import 'package:mis_campus/screens/portal.dart';
import 'package:mis_campus/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'cut_short.dart';
import 'real_fonts.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

/// The names are the ones the owner read: an Arabic name that has to wrap whole, and a purchase
/// whose description has to survive next to a date and an amount.
const arabicName = 'عبد الرحمن محمد إبراهيم';
const purchase = '1 x Sandwich with cheese and tomato';

/// The name and the amount the owner read off the fee card at 1.6: the name cut inside its last word
/// ("Abdelrahman Mohamed Sall…") and the amount split from its unit, and at eight digits split
/// inside the number itself.
const longName = 'Abdelrahman Mohamed Sallam';
const bigBalanceCents = 1234567890;

Api rigApi(String role) {
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    switch (p) {
      case '/invoices':
        return j({'invoices': [
          {'id': 1, 'student_name': arabicName, 'student_no': 'ST-2026-0142', 'description': 'Term 1 tuition - Grade 1', 'due_on': '2026-12-01', 'balance_cents': 6525000, 'state': 'partial', 'total_cents': 6525000},
          {'id': 2, 'student_name': longName, 'student_no': 'ST-2026-0143', 'description': 'Term 1 tuition - Grade 4', 'due_on': '2026-12-01', 'balance_cents': bigBalanceCents, 'state': 'overdue', 'total_cents': bigBalanceCents},
        ]});
      case '/invoices/1':
        return j({'invoice': {'id': 1, 'student_name': arabicName, 'student_no': 'ST-2026-0142', 'description': 'Term 1 tuition - Grade 1', 'due_on': '2026-12-01', 'amount_cents': 6525000, 'discount_cents': 0, 'paid_cents': 3000000, 'balance_cents': 3525000, 'state': 'partial'}, 'payments': []});
      case '/finance/summary':
        return j({'billed_cents': 6525000, 'collected_cents': 3000000, 'outstanding_cents': 3525000});
      case '/portal':
        return j({'children': [
          {'id': 7, 'full_name': arabicName, 'student_no': 'SHO-00001', 'class_name': '1A', 'grade_name': 'Grade 1', 'attendance_30d': {'present': 18, 'absent': 2}, 'recent_attendance': [{'day': '2026-11-29', 'status': 'absent'}], 'invoices': [], 'balance_cents': 0}
        ]});
      case '/my/wallet':
        return j({'children': [
          {'student': {'id': 7, 'full_name': arabicName}, 'wallet': {'balance_cents': 12000, 'daily_limit_cents': 0, 'spent_today_cents': 500}, 'transactions': [
            {'kind': 'purchase', 'amount_cents': -500, 'day': '2026-11-30', 'note': purchase},
          ]}
        ]});
      case '/my/transport':
        return j({'children': [{'student': {'id': 7}, 'route': {'name': 'Route A', 'stop': 'Gate', 'pickup_time': '07:00'}, 'today': []}]});
      case '/notifications':
        return j({'unread': 0, 'notifications': []});
      case '/my/alerts':
        return j({'alerts': []});
      case '/my/health':
        return j({'children': [{'student': {'id': 7}, 'profile': {}, 'overdue': 0}]});
    }
    return j({'error': 'Not found'}, 404);
  }));
  api.token = 'x';
  api.user = {'role': role, 'name': 'U', 'id': 1};
  return api;
}

Future<void> boot(WidgetTester t, Widget w, {required bool ar, required double scale}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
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

void main() {
  setUpAll(loadRealFonts);

  // The filter band scrolls sideways. At a large text size the last chips sit past the edge, and
  // with nothing to say the band moves, a chip cut at the screen edge reads as a broken layout.
  // So: a band with more chips past the edge carries the cue, and a band that fits stays quiet.
  testWidgets('the fees filters: a band with more past the edge says so, at 1.0x, 1.3x and 1.6x', (t) async {
    for (final scale in [1.0, 1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, FeesScreen(api: rigApi('finance')), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the fees screen at ${scale}x (ar=$ar)');
        final chips = find.byType(ChoiceChip);
        expect(chips, findsWidgets, reason: 'the filter chips are not on the fees screen at ${scale}x (ar=$ar)');
        final band = t.getRect(find.byType(ChipBand));
        final last = t.getRect(chips.last);
        final past = last.right > band.right + 0.5 || last.left < band.left - 0.5;
        expect(find.byKey(bandMoreKey), past ? findsOneWidget : findsNothing,
            reason: 'the cue and the band disagree at ${scale}x (ar=$ar): band $band, last chip $last, cue ${find.byKey(bandMoreKey).evaluate().length}');
        expect(find.byKey(bandStartKey), findsNothing, reason: 'a band at its start shows a leading cue at ${scale}x (ar=$ar)');
        if (past) {
          // Scrolled to the far end, the cue swaps sides: the chips that scrolled off now have the
          // fade and the chevron, and the far edge has neither.
          final bandScroll = t.state<ScrollableState>(find.descendant(of: find.byType(ChipBand), matching: find.byType(Scrollable)));
          bandScroll.position.jumpTo(bandScroll.position.maxScrollExtent);
          await t.pumpAndSettle();
          expect(t.takeException(), isNull, reason: 'dragging the band at ${scale}x (ar=$ar)');
          expect(find.byKey(bandStartKey), findsOneWidget, reason: 'no leading cue after scrolling at ${scale}x (ar=$ar)');
          expect(find.byKey(bandMoreKey), findsNothing, reason: 'the trailing cue is still there at the end of the band at ${scale}x (ar=$ar)');
        }
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // «عبد الرحمن محمد إبراهيم» was cut to «عبد الرحمن / محمد إبراهـ…» on the fee card while the same
  // name in English wrapped whole, because the state pill is wider in Arabic and took the name's room.
  testWidgets('a fee card: an Arabic name wraps whole at 1.3x and 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      await boot(t, FeesScreen(api: rigApi('finance')), ar: true, scale: scale);
      expect(t.takeException(), isNull, reason: 'the fees screen at ${scale}x');
      expect(find.text(arabicName), findsOneWidget, reason: 'the name is not on the card at ${scale}x');
      final cut = cutShort(t);
      expect(cut, isEmpty, reason: 'a fee card cut a name short at ${scale}x: ${cut.join('; ')}');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  // A money figure is one string. The card used to print the amount and leave "EGP" alone on the
  // next line, and at eight digits it broke inside the number: "12345678." over "90 EGP". An amount
  // now shrinks to the room it has rather than wrapping.
  testWidgets('a fee card: an amount stays on one line with its unit at 1.3x and 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, FeesScreen(api: rigApi('finance')), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the fees screen at ${scale}x (ar=$ar)');
        for (final cents in [6525000, bigBalanceCents]) {
          final want = money(cents);
          final f = find.byWidgetPredicate((w) => w is Text && w.data == want);
          expect(f, findsOneWidget, reason: 'the amount $want is not on the card as one string at ${scale}x (ar=$ar)');
          // It cannot wrap: the figure is laid out on one line and scaled down to the room it has,
          // rather than broken between the number and its unit.
          final w = t.widget<Text>(f);
          expect(w.maxLines, 1, reason: 'the amount $want may wrap at ${scale}x (ar=$ar)');
          expect(w.softWrap, isFalse, reason: 'the amount $want may wrap at ${scale}x (ar=$ar)');
          expect(find.ancestor(of: f, matching: find.byType(FittedBox)), findsWidgets, reason: 'the amount $want has nothing to shrink it into its room at ${scale}x (ar=$ar)');
        }
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // At 1.6 the two columns cannot both keep their words on a 360 phone: the amount and the state took
  // 45% of the card and left the name 147px, which cut "Abdelrahman Mohamed Sallam" inside a word.
  // Past 1.25 the amount moves below the name and the name gets the card.
  testWidgets('a fee card: past 1.25 the amount sits below the name, and the name is whole at 1.6x', (t) async {
    for (final ar in [false, true]) {
      await boot(t, FeesScreen(api: rigApi('finance')), ar: ar, scale: 1.6);
      expect(t.takeException(), isNull, reason: 'the fees screen at 1.6x (ar=$ar)');
      final name = t.getRect(find.text(longName));
      final amt = t.getRect(find.text(money(bigBalanceCents)));
      expect(amt.top >= name.bottom - 1, isTrue, reason: 'the amount still sits beside the name at 1.6x (ar=$ar): name $name, amount $amt');
      final cut = cutShort(t);
      expect(cut, isEmpty, reason: 'a fee card cut a name short at 1.6x (ar=$ar): ${cut.join('; ')}');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  // The invoice header holds the same name at headline size, where two lines are not enough at 1.6.
  testWidgets('an invoice header: the name is set whole at 1.3x and 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [true, false]) {
        await boot(t, InvoiceScreen(api: rigApi('finance'), id: 1), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the invoice header at ${scale}x (ar=$ar)');
        final cut = cutShort(t);
        expect(cut, isEmpty, reason: 'the invoice header cut something short at ${scale}x (ar=$ar): ${cut.join('; ')}');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // The card's meta line joined two phrases with a middot that trailed the first one, so when Arabic
  // wrapped between them the line ended with a separator and nothing after it.
  testWidgets('a fee card never ends a line with the separator, at 1.3x and 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [true, false]) {
        await boot(t, FeesScreen(api: rigApi('finance')), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the fees screen at ${scale}x (ar=$ar)');
        for (final w in t.widgetList<Text>(find.byType(Text, skipOffstage: false))) {
          final data = (w.data ?? '').trim();
          expect(data.length > 1 && data.endsWith('·'), isFalse, reason: 'a line ends with a separator at ${scale}x (ar=$ar): "$data"');
        }
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // An empty state says what is missing and what to do about it. "You have no notification yet."
  // was one bare sentence with a plural nobody says, and the screen has no action to offer, so the
  // second line is where the thing comes from.
  testWidgets('the notifications empty state says what is missing and where it comes from', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, NotificationsScreen(api: rigApi('parent')), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the notifications empty state at ${scale}x (ar=$ar)');
        expect(find.text(I18n.i.tr('No notifications yet.')), findsOneWidget, reason: 'the first line is missing at ${scale}x (ar=$ar)');
        expect(find.text(I18n.i.tr('Announcements, fee reminders and messages from the school appear here.')), findsOneWidget,
            reason: 'the second line is missing at ${scale}x (ar=$ar)');
        final cut = cutShort(t);
        expect(cut, isEmpty, reason: 'the empty state cut something short at ${scale}x (ar=$ar): ${cut.join('; ')}');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // The wallet row is a date, a description and an amount. The date and the amount are fixed, so the
  // description takes what is left and wraps; ellipsized it read "1 x Sand…" and, in Arabic, "· d…".
  testWidgets('a cafeteria purchase in the wallet keeps its description at 1.3x and 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, PortalScreen(api: rigApi('parent')), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the portal at ${scale}x (ar=$ar)');
        // The wallet sits below the attendance and fees sections, so walk the page down to it.
        await t.scrollUntilVisible(find.textContaining(purchase), 300, scrollable: find.byType(Scrollable).first);
        await t.pumpAndSettle();
        expect(find.textContaining(purchase), findsOneWidget, reason: 'the purchase is not in the wallet at ${scale}x (ar=$ar)');
        final cut = cutShort(t);
        expect(cut, isEmpty, reason: 'the wallet row cut something short at ${scale}x (ar=$ar): ${cut.join('; ')}');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });
  // The reviewer read these three off the deployed build at 360 wide and 1.6. Each is measured here
  // with the fonts a person sees, so the next one of its kind fails here instead of on a phone.
  testWidgets('a clinic visit form at 1.6: nothing overflows and no field label is cut', (t) async {
    for (final ar in [false, true]) {
      await boot(t, NewVisitScreen(api: rigApi('nurse')), ar: ar, scale: 1.6);
      expect(t.takeException(), isNull, reason: 'the new-visit form at 1.6 (ar=$ar)');
      // A field label is the one string on this form that cannot wrap and cannot grow: it is cut at
      // the field edge ("Medica...") unless something measures it. So each label is measured here.
      for (final label in ['Name or number', 'Complaint', 'Action', 'Medication', 'Dose']) {
        final found = find.text(label);
        if (found.evaluate().isEmpty) continue;
        final text = t.widget<Text>(found.first);
        final para = t.renderObject<RenderParagraph>(found.first);
        final need = _naturalWidth(label, text.style, text.textScaler ?? TextScaler.noScaling);
        expect(para.size.width + 1.0, greaterThanOrEqualTo(need),
            reason: 'the field label "$label" is cut at 1.6 (ar=$ar): ${para.size.width} of the $need it needs');
      }
    }
  });

  testWidgets('the family portal at 1.6 never prints a raw null where a date belongs', (t) async {
    for (final ar in [false, true]) {
      await boot(t, PortalScreen(api: rigApi('parent')), ar: ar, scale: 1.6);
      expect(t.takeException(), isNull, reason: 'the family portal at 1.6 (ar=$ar)');
      final nulls = t.widgetList<Text>(find.byType(Text)).map((x) => x.data ?? '').where((s) => s.trim().toLowerCase() == 'null' || s.contains(' null')).toList();
      expect(nulls, isEmpty, reason: 'the portal printed $nulls at 1.6 (ar=$ar)');
    }
  });

  testWidgets('the Fees pill on the family portal at 1.6 shows the whole balance, in both languages', (t) async {
    for (final ar in [false, true]) {
      await boot(t, PortalScreen(api: rigApi('parent')), ar: ar, scale: 1.6);
      expect(t.takeException(), isNull, reason: 'the family portal at 1.6 (ar=$ar)');
      final word = ar ? 'المتبقي' : 'Balance due';
      await t.scrollUntilVisible(find.textContaining(word, findRichText: true), 200, scrollable: find.byType(Scrollable).first);
      final pill = find.ancestor(of: find.textContaining(word, findRichText: true), matching: find.byType(Pill));
      final text = find.descendant(of: pill.first, matching: find.byType(Text));
      expect(text, findsOneWidget, reason: 'the balance pill is not on the portal (ar=$ar)');
      final para = t.renderObject<RenderParagraph>(text);
      expect(para.didExceedMaxLines, isFalse, reason: 'the pill is cut with an ellipsis at 1.6 (ar=$ar): "${t.widget<Text>(text).data}"');
      final lines = para.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: t.widget<Text>(text).data!.length));
      expect(lines, isNotEmpty);
    }
  });

  testWidgets('a fee card at 1.6 keeps a name whole: no word is split across two lines', (t) async {
    await boot(t, FeesScreen(api: rigApi('finance')), ar: false, scale: 1.6);
    expect(t.takeException(), isNull, reason: 'the fees list at 1.6');
    final name = find.text(arabicName);
    expect(name, findsWidgets, reason: 'the name is on the card');
    final para = t.renderObject<RenderParagraph>(name.first);
    final longest = _longestWordWidth(arabicName, para.text.style, para.textScaler);
    expect(para.size.width + 1.0, greaterThanOrEqualTo(longest),
        reason: 'the name is squeezed to ${para.size.width} and its longest word needs $longest, so it splits mid-word');
  });
}

double _longestWordWidth(String text, TextStyle? style, TextScaler scaler) {
  var widest = 0.0;
  for (final w in text.split(' ')) {
    final need = _naturalWidth(w, style, scaler);
    if (need > widest) widest = need;
  }
  return widest;
}

double _naturalWidth(String text, TextStyle? style, TextScaler scaler) {
  final painter = TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr, textScaler: scaler, maxLines: 1)..layout();
  return painter.width;
}
