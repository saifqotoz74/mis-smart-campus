// Two things a parent reads on the fees section: a payment needs a card of its own, and a balance in
// hand is not the same word as what is still owed.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/portal.dart';
import 'screens_test.dart' as s;

void main() {
  testWidgets('portal: a payment sits in its own card, not as a bare line', (tester) async {
    final log = <String>[];
    await s.boot(tester, PortalScreen(api: s.fakePortalReceipt(log)), ar: false);
    await tester.scrollUntilVisible(find.text('Receipt'), 200, scrollable: find.byType(Scrollable).first);
    final card = tester.widget<Container>(find.byKey(const ValueKey('payment-card')));
    expect(card.decoration, isA<BoxDecoration>(), reason: 'the payment has a container of its own');
    expect(find.text('Receipt'), findsOneWidget);
  });

  testWidgets('a balance in hand and what is still owed are different words in Arabic', (tester) async {
    await s.boot(tester, const SizedBox(), ar: true);
    // The wallet tile is a balance the family holds.
    expect(t('Balance'), 'الرصيد');
    // An invoice figure is what is still owed on it.
    expect(t('Balance due'), 'المتبقي');
  });
}
