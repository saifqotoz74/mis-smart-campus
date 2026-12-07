import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'new_stock.dart';

/// Stock items and fixed assets. Stock changes ask first. Admins can add items.
class InventoryScreen extends StatelessWidget {
  const InventoryScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Column(children: [
          TabStrip(tabs: [Tab(text: t('Stock')), Tab(text: t('Assets'))]),
          Expanded(child: TabBarView(children: [_Stock(api: api), _Assets(api: api)])),
        ]),
      );
}

class _Stock extends StatefulWidget {
  const _Stock({required this.api});
  final Api api;
  @override
  State<_Stock> createState() => _StockState();
}

class _StockState extends State<_Stock> {
  bool lowOnly = false;
  String q = '';
  int version = 0;

  Future<void> add() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewItemScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => version++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canManageStock(widget.api.user?['role'] as String?) ? primaryFab(t('New item'), icon: const Icon(Icons.add), onPressed: add) : null,
        body: _body(),
      );

  Widget _body() => Column(children: [
        PinnedStrip(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
              child: TextField(
                decoration: InputDecoration(hintText: t('Search name or SKU'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor),
                onChanged: (v) => setState(() => q = v.trim().toLowerCase()),
              ),
            ),
            TabBand(border: false, child: Padding(padding: const EdgeInsets.fromLTRB(12, 4, 12, 8), child: Align(alignment: AlignmentDirectional.centerStart, child: FilterChip(label: Text(t('Low stock only')), selected: lowOnly, onSelected: (v) => setState(() => lowOnly = v))))),
          ]),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: version,
            load: () async => (await widget.api.call('GET', '/inventory/items')) as Map,
            builder: (c, d, reload) {
              var l = ((d['items'] as List?) ?? []).cast<Map>();
              if (lowOnly) l = l.where((x) => x['low'] == true).toList();
              if (q.isNotEmpty) l = l.where((x) => '${x['name']} ${x['sku']}'.toLowerCase().contains(q)).toList();
              if (l.isEmpty) return EmptyBox(icon: q.isEmpty ? Icons.inventory_2_outlined : Icons.search_off, text: q.isEmpty ? t('No item is in stock yet.') : t('No item matches this search.'), detail: q.isEmpty ? t('Items appear here once stock is added.') : t('Clear the search to see every item.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: EdgeInsets.fromLTRB(gutter, 8, gutter, fabClearance(c)),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                  itemBuilder: (c, i) {
                    final x = l[i];
                    final low = x['low'] == true;
                    return Rise(index: i < 6 ? i : 0, child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(rCard),
                        onTap: () async {
                          await Navigator.push(c, MaterialPageRoute(builder: (_) => ItemScreen(api: widget.api, id: x['id'] as int)));
                          if (mounted) setState(() => version++);
                        },
                        child: Panel(children: [
                          Row(children: [
                            Container(width: 44, height: 44, decoration: BoxDecoration(color: low ? badTint : brandTint, borderRadius: BorderRadius.circular(12)), child: Icon(low ? Icons.warning_amber_rounded : Icons.inventory_2_outlined, color: low ? badColor : brandDark)),
                            const SizedBox(width: 12),
                            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${x['name']}', style: Theme.of(c).textTheme.titleMedium),
                              const SizedBox(height: 2),
                              PhraseLine(['${x['sku']}', if ('${x['location'] ?? ''}'.isNotEmpty) '${x['location']}'], style: const TextStyle(color: ink2)),
                            ])),
                            // A figure beside a label keeps a gap and stays on one line, the same
                            // rule as the Home rows: "Pens (box)20 pcs" read as one run-on string.
                            const SizedBox(width: sp12),
                            ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 120),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                                FigureText(isoLtr('${x['qty']} ${x['unit'] ?? ''}'), alignment: AlignmentDirectional.centerEnd, style: const TextStyle(fontFamily: displayFont, fontSize: 20, fontWeight: FontWeight.w600)),
                                if (low) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(t('Low'), icon: Icons.arrow_downward, color: badColor)),
                              ]),
                            ),
                          ]),
                        ]),
                      ),
                    ));
                  },
                ),
              );
            },
          ),
        ),
      ]);
}

/// Returns an error text for a stock change, or null when fine.
String? stockProblem(String delta, String reason, num have) {
  final n = int.tryParse(delta.trim());
  if (n == null || n == 0) return t('Enter a whole number, not zero.');
  if (reason.trim().isEmpty) return t('Say why.');
  if (have + n < 0) return tf('Not enough stock (have {n})', {'n': '$have'});
  return null;
}

class ItemScreen extends StatefulWidget {
  const ItemScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<ItemScreen> createState() => _ItemScreenState();
}

class _ItemScreenState extends State<ItemScreen> {
  int version = 0;
  final delta = TextEditingController(), reason = TextEditingController();
  String? err;
  bool busy = false;

  @override
  void dispose() {
    delta.dispose();
    reason.dispose();
    super.dispose();
  }

  Future<void> change(Map item) async {
    final p = stockProblem(delta.text, reason.text, (item['qty'] as num?) ?? 0);
    if (p != null) return setState(() => err = p);
    final n = int.parse(delta.text.trim());
    final ok = await confirm(context, t('Change the stock?'), '${item['name']}: ${n > 0 ? '+' : ''}$n · ${reason.text.trim()}', ok: t('Change'));
    if (!ok) return;
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/inventory/items/${widget.id}/move', body: {'delta': n, 'reason': reason.text.trim()});
      if (mounted) {
        delta.clear();
        reason.clear();
        setState(() {
          busy = false;
          version++;
        });
        showMsg(context, t('Stock changed.'));
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Inventory'))),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/inventory/items/${widget.id}/moves')) as Map,
          builder: (c, d, reload) {
            final i = d['item'] as Map;
            final moves = ((d['moves'] as List?) ?? []).cast<Map>();
            final canWrite = const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']);
            return ListView(padding: const EdgeInsets.all(gutter), children: [
              Panel(children: [
                Text('${i['name']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                Text('${i['sku']}', style: const TextStyle(color: ink2)),
                const SizedBox(height: 8),
                Row(children: [
                  Flexible(child: Text(isoLtr('${i['qty']} ${i['unit'] ?? ''}'), style: Theme.of(c).textTheme.headlineSmall)),
                  const SizedBox(width: 12),
                  Flexible(child: Text('${t('Reorder at')} ${i['reorder_level']}', textAlign: TextAlign.end)),
                ]),
              ]),
              if (canWrite) ...[
                SectionTitle(t('Change stock')),
                TextField(controller: delta, keyboardType: const TextInputType.numberWithOptions(signed: true), decoration: InputDecoration(labelText: t('Change (use - to take out)'), filled: true, fillColor: cardColor)),
                const SizedBox(height: 8),
                TextField(controller: reason, decoration: InputDecoration(labelText: t('Reason'), filled: true, fillColor: cardColor)),
                if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
                const SizedBox(height: gapCard),
                PrimaryAction(t('Change stock'), onPressed: busy ? null : () => change(i), expand: true),
              ],
              SectionTitle(t('History')),
              if (moves.isEmpty) Text(t('No changes yet.')),
              for (final m in moves)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.inventory_2_outlined,
                    tint: ((m['delta'] as num?) ?? 0) < 0 ? const Color(0xFFF1E0DC) : brandTint,
                    iconColor: ((m['delta'] as num?) ?? 0) < 0 ? badColor : brandDark,
                    title: '${m['reason']}',
                    lines: [['${niceDay('${m['ts']}')}', '${m['by'] ?? ''}']],
                    trailing: Directionality(textDirection: TextDirection.ltr, child: Text('${((m['delta'] as num?) ?? 0) > 0 ? '+' : ''}${m['delta']}', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: ((m['delta'] as num?) ?? 0) < 0 ? badColor : okColor))),
                  )),
            ]);
          },
        ),
      );
}

class _Assets extends StatelessWidget {
  const _Assets({required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/assets')) as Map,
        builder: (c, d, reload) {
          final l = ((d['assets'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.devices_other, text: t('No asset is recorded yet.'), detail: t('Assets the school owns appear here with who holds them.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final a = l[i];
                return Rise(index: i < 6 ? i : 0, child: Panel(children: [
                  Row(children: [
                    Container(width: 44, height: 44, decoration: BoxDecoration(color: infoTint, borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.devices_other, color: infoColor)),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${a['name']}', style: Theme.of(c).textTheme.titleMedium),
                      const SizedBox(height: 2),
                      PhraseLine(['${a['tag']}', if ('${a['location'] ?? ''}'.isNotEmpty) '${a['location']}'], style: const TextStyle(color: ink2)),
                    ])),
                    Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text(money(a['book_value_cents'] as num?), style: const TextStyle(fontFamily: displayFont, fontSize: 20, fontWeight: FontWeight.w600)),
                      Text(t('Book value'), style: const TextStyle(fontSize: 11, color: ink2)),
                    ]),
                  ]),
                  const Divider(height: 28),
                  Row(children: [const Icon(Icons.shopping_bag_outlined, size: 16, color: ink3), const SizedBox(width: 6), Expanded(child: PhraseLine(['${t('Bought')} ${niceDay('${a['purchased_on']}')}', money(a['cost_cents'] as num?)], style: const TextStyle(color: ink2)))]),
                ]));
              },
            ),
          );
        },
      );
}
