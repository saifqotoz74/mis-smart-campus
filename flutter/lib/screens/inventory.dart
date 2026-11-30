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
          Material(color: Colors.white, child: TabBar(tabs: [Tab(text: t('Stock')), Tab(text: t('Assets'))])),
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
        floatingActionButton: canManageStock(widget.api.user?['role'] as String?) ? FloatingActionButton.extended(onPressed: add, icon: const Icon(Icons.add), label: Text(t('New item'))) : null,
        body: _body(),
      );

  Widget _body() => Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search name or SKU'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
            onChanged: (v) => setState(() => q = v.trim().toLowerCase()),
          ),
        ),
        Align(alignment: AlignmentDirectional.centerStart, child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: FilterChip(label: Text(t('Low stock only')), selected: lowOnly, onSelected: (v) => setState(() => lowOnly = v)))),
        Expanded(
          child: Loader<Map>(
            reloadKey: version,
            load: () async => (await widget.api.call('GET', '/inventory/items')) as Map,
            builder: (c, d, reload) {
              var l = ((d['items'] as List?) ?? []).cast<Map>();
              if (lowOnly) l = l.where((x) => x['low'] == true).toList();
              if (q.isNotEmpty) l = l.where((x) => '${x['name']} ${x['sku']}'.toLowerCase().contains(q)).toList();
              if (l.isEmpty) return EmptyBox(icon: Icons.inventory_2_outlined, text: t('No items found.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (c, i) {
                    final x = l[i];
                    return Card(
                      margin: EdgeInsets.zero,
                      child: ListTile(
                        minVerticalPadding: 12,
                        title: Text('${x['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${x['sku']}${'${x['location'] ?? ''}'.isEmpty ? '' : ' · ${x['location']}'}'),
                        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                          Text('${x['qty']} ${x['unit'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w800)),
                          if (x['low'] == true) Pill(t('Low'), color: badColor),
                        ]),
                        onTap: () async {
                          await Navigator.push(c, MaterialPageRoute(builder: (_) => ItemScreen(api: widget.api, id: x['id'] as int)));
                          if (mounted) setState(() => version++);
                        },
                      ),
                    );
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
            return ListView(padding: const EdgeInsets.all(16), children: [
              Panel(children: [
                Text('${i['name']}', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                Text('${i['sku']}', style: const TextStyle(color: Colors.black54)),
                const SizedBox(height: 8),
                Row(children: [Text('${i['qty']} ${i['unit'] ?? ''}', style: Theme.of(c).textTheme.headlineSmall), const Spacer(), Text('${t('Reorder at')} ${i['reorder_level']}')]),
              ]),
              if (canWrite) ...[
                SectionTitle(t('Change stock')),
                TextField(controller: delta, keyboardType: const TextInputType.numberWithOptions(signed: true), decoration: InputDecoration(labelText: t('Change (use - to take out)'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
                const SizedBox(height: 8),
                TextField(controller: reason, decoration: InputDecoration(labelText: t('Reason'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
                if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
                const SizedBox(height: 12),
                SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : () => change(i), child: Text(t('Change stock')))),
              ],
              SectionTitle(t('History')),
              if (moves.isEmpty) Text(t('No changes yet.')),
              for (final m in moves)
                Card(
                  child: ListTile(
                    dense: true,
                    title: Text('${m['reason']}'),
                    subtitle: Text('${'${m['ts']}'.split('T').first} · ${m['by'] ?? ''}'),
                    trailing: Text('${((m['delta'] as num?) ?? 0) > 0 ? '+' : ''}${m['delta']}', style: TextStyle(fontWeight: FontWeight.w800, color: ((m['delta'] as num?) ?? 0) < 0 ? badColor : okColor)),
                  ),
                ),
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
          if (l.isEmpty) return EmptyBox(icon: Icons.devices_other, text: t('No assets yet.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.all(12),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (c, i) {
                final a = l[i];
                return Card(
                  margin: EdgeInsets.zero,
                  child: ListTile(
                    title: Text('${a['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${a['tag']}${'${a['location'] ?? ''}'.isEmpty ? '' : ' · ${a['location']}'}\n${t('Bought')} ${a['purchased_on']} · ${money(a['cost_cents'] as num?)}'),
                    isThreeLine: true,
                    trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text(money(a['book_value_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w800)),
                      Text(t('Book value'), style: const TextStyle(fontSize: 11, color: Colors.black54)),
                    ]),
                  ),
                );
              },
            ),
          );
        },
      );
}
