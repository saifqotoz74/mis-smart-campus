import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'student_find.dart';

bool canSell(String? role) => role == 'super_admin' || role == 'branch_admin';

/// Total in cents for the chosen quantities (menu id to quantity).
int saleTotal(List<Map> menu, Map<int, int> qty) {
  var sum = 0;
  for (final m in menu) {
    sum += (((m['price_cents'] as num?) ?? 0).toInt()) * (qty[m['id'] as int] ?? 0);
  }
  return sum;
}

/// Daily limit typed in pounds. Empty means no limit. Returns an error text, or null when fine.
String? limitProblem(String s) {
  final v = s.trim();
  if (v.isEmpty) return null;
  final n = double.tryParse(v);
  if (n == null || n < 0 || n > 100000) return t('Enter an amount like 50 or 50.00, or leave empty for no limit.');
  return null;
}

/// Asks for a daily limit. Returns the amount (0 = no limit), or null when cancelled.
Future<num?> askLimit(BuildContext context, num currentCents) async {
  final c = TextEditingController(text: currentCents > 0 ? (currentCents / 100).toStringAsFixed(2) : '');
  String? err;
  final r = await showDialog<num>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, set) => AlertDialog(
        title: Text(t('Daily limit')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(t('The most that can be spent in one day. Leave empty for no limit.')),
          const SizedBox(height: gapCard),
          TextField(controller: c, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: t('Amount'), errorText: err)),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(t('Cancel'))),
          FilledButton(
            onPressed: () {
              final p = limitProblem(c.text);
              if (p != null) return set(() => err = p);
              Navigator.pop(ctx, c.text.trim().isEmpty ? 0 : num.parse(c.text.trim()));
            },
            child: Text(t('Save')),
          ),
        ],
      ),
    ),
  );
  return r;
}

/// Sales, best sellers and the menu. Admins can charge a student's wallet and set a daily limit.
class CafeteriaScreen extends StatefulWidget {
  const CafeteriaScreen({super.key, required this.api});
  final Api api;
  @override
  State<CafeteriaScreen> createState() => _CafeteriaScreenState();
}

class _CafeteriaScreenState extends State<CafeteriaScreen> {
  int rev = 0;
  Api get api => widget.api;

  Future<void> sell() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewSaleScreen(api: api)));
    if (ok == true && mounted) setState(() => rev++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canSell(api.user?['role'] as String?) ? primaryFab(t('New sale'), icon: const Icon(Icons.point_of_sale), onPressed: sell) : null,
        body: _tabs(),
      );

  Widget _tabs() => DefaultTabController(
        length: 2,
        child: Column(children: [
          TabStrip(tabs: [Tab(text: t('Sales')), Tab(text: t('Menu'))]),
          Expanded(
            child: TabBarView(children: [
              Loader<Map>(
                key: ValueKey('a$rev'),
                load: () async => (await api.call('GET', '/cafeteria/analytics')) as Map,
                builder: (c, d, reload) {
                  final daily = ((d['daily'] as List?) ?? []).cast<Map>();
                  final top = ((d['top_items'] as List?) ?? []).cast<Map>();
                  final total = daily.fold<num>(0, (a, x) => a + ((x['sales_cents'] as num?) ?? 0));
                  final tx = daily.fold<num>(0, (a, x) => a + ((x['tx'] as num?) ?? 0));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
                      StatRow(tiles: [
                        StatTile(money(total), t('Sales, 30 days'), color: okColor),
                        StatTile('$tx', t('Purchases')),
                        StatTile(money(d['wallet_liability_cents'] as num?), t('In wallets'), color: warnColor),
                      ]),
                      SectionTitle(t('Best sellers')),
                      if (top.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No sale has been made today.'))),
                      for (final x in top) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.restaurant_outlined, tint: infoTint, iconColor: infoColor, title: '${x['name']}', lines: [money(x['revenue_cents'] as num?)], trailing: Pill('× ${x['qty']}', color: infoColor, icon: Icons.shopping_bag_outlined))),
                      SectionTitle(t('Days')),
                      for (final x in daily.reversed) RowCard(leading: const Icon(Icons.restaurant_outlined), dense: true, title: Text(niceDay('${x['day']}')), trailing: Text(money(x['sales_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w700))),
                    ]),
                  );
                },
              ),
              Loader<Map>(
                key: ValueKey('m$rev'),
                load: () async => (await api.call('GET', '/cafeteria/menu')) as Map,
                builder: (c, d, reload) {
                  final l = ((d['items'] as List?) ?? []).cast<Map>();
                  if (l.isEmpty) return EmptyBox(icon: Icons.restaurant_menu, text: t('The menu has no item yet.'), detail: t('The cafeteria menu is set up on the school website.'));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)),
                      itemCount: l.length,
                      separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                      itemBuilder: (c, i) {
                        final x = l[i];
                        final on = x['active'] == 1 || x['active'] == true;
                        final al = '${x['allergens'] ?? ''}';
                        return Rise(index: i < 6 ? i : 0, child: Panel(children: [
                          Row(children: [
                            Container(width: 44, height: 44, decoration: BoxDecoration(color: on ? saffronTint : paper, borderRadius: BorderRadius.circular(12)), child: Icon(Icons.restaurant_outlined, color: on ? warnColor : ink3)),
                            const SizedBox(width: 12),
                            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${x['name']}', style: Theme.of(c).textTheme.titleMedium),
                              if ('${x['category'] ?? ''}'.isNotEmpty) Text('${x['category']}', style: const TextStyle(color: ink2)),
                            ])),
                            const SizedBox(width: sp12),
                            ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 120),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                                FigureText(money(x['price_cents'] as num?), alignment: AlignmentDirectional.centerEnd, style: const TextStyle(fontFamily: displayFont, fontSize: 20, fontWeight: FontWeight.w600)),
                                if (!on) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(t('Hidden'), icon: Icons.visibility_off_outlined, color: warnColor)),
                              ]),
                            ),
                          ]),
                          if (al.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [const Icon(Icons.warning_amber_rounded, size: 16, color: warnColor), const SizedBox(width: 6), Expanded(child: Text('${t('Allergens')}: $al', style: const TextStyle(color: ink2)))])),
                        ]));
                      },
                    ),
                  );
                },
              ),
            ]),
          ),
        ]),
      );
}

/// Charge a student's wallet: pick the student, pick items, confirm.
class NewSaleScreen extends StatefulWidget {
  const NewSaleScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewSaleScreen> createState() => _NewSaleScreenState();
}

class _NewSaleScreenState extends State<NewSaleScreen> {
  Map? student, wallet;
  List<Map> menu = [];
  final qty = <int, int>{};
  String? err;
  bool busy = false;

  Future<void> pick(Map s) async {
    setState(() {
      student = s;
      err = null;
    });
    try {
      final w = await widget.api.call('GET', '/cafeteria/students/${s['id']}') as Map;
      final m = await widget.api.call('GET', '/cafeteria/menu') as Map;
      if (mounted) setState(() {
        wallet = (w['wallet'] as Map?) ?? {};
        menu = ((m['items'] as List?) ?? []).cast<Map>().where((x) => x['active'] == 1 || x['active'] == true).toList();
      });
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> setLimit() async {
    final v = await askLimit(context, (wallet?['daily_limit_cents'] as num?) ?? 0);
    if (v == null || !mounted) return;
    try {
      await widget.api.call('POST', '/cafeteria/students/${student!['id']}/limit', body: {'daily_limit': v});
      if (!mounted) return;
      showMsg(context, t('Limit saved.'));
      await pick(student!);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  Future<void> charge() async {
    final total = saleTotal(menu, qty);
    if (total <= 0) return setState(() => err = t('Pick at least one item.'));
    final ok = await confirm(context, 'Charge the wallet?', '${student!['full_name']}: ${money(total)}. ${t('This is taken from the wallet now.')}', ok: 'Charge');
    if (!ok) return;
    final items = [for (final e in qty.entries) if (e.value > 0) {'menu_id': e.key, 'qty': e.value}];
    setState(() {
      busy = true;
      err = null;
    });
    try {
      Map r;
      try {
        r = await widget.api.call('POST', '/cafeteria/sale', body: {'student_id': student!['id'], 'items': items}) as Map;
      } on ApiError catch (e) {
        if (e.status == 409 && e.message.startsWith('Allergy warning')) {
          if (!mounted) return;
          final go = await confirm(context, 'Allergy warning', '${e.message}', ok: 'Charge anyway');
          if (!go) return setState(() => busy = false);
          r = await widget.api.call('POST', '/cafeteria/sale', body: {'student_id': student!['id'], 'items': items, 'override_allergy': true}) as Map;
        } else {
          rethrow;
        }
      }
      if (mounted) {
        showMsg(context, '${t('Sale done. Balance')}: ${money(r['balance_cents'] as num?)}');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = saleTotal(menu, qty);
    final limit = (wallet?['daily_limit_cents'] as num?) ?? 0;
    return Scaffold(
      appBar: AppBar(title: Text(t('New sale'))),
      body: ListView(padding: const EdgeInsets.all(gutter), children: [
        if (student == null)
          StudentFinder(api: widget.api, onPick: pick)
        else ...[
          RowCard(leading: const Icon(Icons.restaurant_outlined), title: Text('${student!['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700)), subtitle: Text('${student!['student_no']}'), trailing: TextButton(onPressed: busy ? null : () => setState(() {
                student = null;
                wallet = null;
                menu = [];
                qty.clear();
              }), child: Text(t('Change')))),
          if (wallet != null) ...[
            StatRow(tiles: [
              StatTile(money(wallet!['balance_cents'] as num?), t('Balance')),
              StatTile(money(wallet!['spent_today_cents'] as num?), t('Spent today'), color: warnColor),
              StatTile(limit > 0 ? money(limit) : t('No limit'), t('Daily limit')),
            ]),
            Align(alignment: AlignmentDirectional.centerStart, child: TextButton.icon(onPressed: busy ? null : setLimit, icon: const Icon(Icons.speed), label: Text(t('Set daily limit')))),
            SectionTitle(t('Menu')),
            if (menu.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('The menu has no item yet.'))),
            for (final m in menu)
              RowCard(leading: const Icon(Icons.restaurant_outlined), 
                  title: Text('${m['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: PhraseLine([money(m['price_cents'] as num?), if ('${m['allergens'] ?? ''}'.isNotEmpty) '${t('Allergens')}: ${m['allergens']}']),
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    IconButton(tooltip: t('Less'), onPressed: (qty[m['id']] ?? 0) > 0 ? () => setState(() => qty[m['id'] as int] = qty[m['id']]! - 1) : null, icon: const Icon(Icons.remove_circle_outline)),
                    Text('${qty[m['id']] ?? 0}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    IconButton(tooltip: t('More'), onPressed: (qty[m['id']] ?? 0) < 20 ? () => setState(() => qty[m['id'] as int] = (qty[m['id']] ?? 0) + 1) : null, icon: const Icon(Icons.add_circle_outline)),
                  ]),
                ),
          ],
        ],
        if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
      ]),
      bottomNavigationBar: student != null && wallet != null
          ? SafeArea(child: Padding(padding: const EdgeInsets.all(12), child: PrimaryAction('${t('Charge')} ${money(total)}', onPressed: busy ? null : charge, expand: true)))
          : null,
    );
  }
}
