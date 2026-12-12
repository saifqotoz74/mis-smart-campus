import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'new_stock.dart';

/// Purchasing: requests, orders and suppliers. Approving, ordering and receiving ask first.
/// Adding suppliers is not in the app yet.
bool canApprove(String? role) => role == 'super_admin' || role == 'branch_admin';
bool canRequest(String? role) => role == 'teacher' || role == 'branch_admin' || role == 'finance';

Color statusColor(String s) => s == 'approved' || s == 'received' ? okColor : s == 'rejected' ? badColor : s == 'ordered' ? infoColor : warnColor;

/// Returns an error text for a new request, or null when fine.
String? requestProblem(String title, String what, String qty, String cost) {
  if (title.trim().isEmpty || what.trim().isEmpty) return t('Fill in the title and what you need.');
  final q = int.tryParse(qty.trim());
  if (q == null || q < 1) return t('Quantity must be 1 or more.');
  final c = double.tryParse(cost.trim());
  if (c == null || c <= 0) return t('Enter the cost of one unit.');
  return null;
}

bool validDay(String s) => RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(s.trim()) && DateTime.tryParse(s.trim()) != null;

class ProcureScreen extends StatefulWidget {
  const ProcureScreen({super.key, required this.api});
  final Api api;
  @override
  State<ProcureScreen> createState() => _ProcureScreenState();
}

class _ProcureScreenState extends State<ProcureScreen> {
  int version = 0;

  Future<void> newRequest() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewRequestScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => version++);
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.api.user?['role'] as String?;
    final showMore = canApprove(role) || const ['executive', 'principal', 'finance'].contains(role);
    return DefaultTabController(
      length: showMore ? 3 : 1,
      child: Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canRequest(role) ? primaryFab(t('New request'), icon: const Icon(Icons.add), onPressed: newRequest) : null,
        body: Column(children: [
          if (showMore) TabStrip(tabs: [Tab(text: t('Requests')), Tab(text: t('Orders')), Tab(text: t('Suppliers'))]),
          Expanded(
            child: showMore
                ? TabBarView(children: [_Requests(api: widget.api, version: version), _Orders(api: widget.api), _Suppliers(api: widget.api)])
                : _Requests(api: widget.api, version: version),
          ),
        ]),
      ),
    );
  }
}

class _Requests extends StatefulWidget {
  const _Requests({required this.api, required this.version});
  final Api api;
  final int version;
  @override
  State<_Requests> createState() => _RequestsState();
}

class _RequestsState extends State<_Requests> {
  int v = 0;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: '${widget.version}-$v',
        load: () async => (await widget.api.call('GET', '/requests')) as Map,
        builder: (c, d, reload) {
          final l = ((d['requests'] as List?) ?? []).cast<Map>();
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(12, 12, 12, fabClearance(c)), children: [
              Text(tf('Requests above {n} need a second approval from a super admin. Nobody approves their own request.', {'n': '${d['level2_over'] ?? ''}'}), style: const TextStyle(color: ink2, fontSize: 13)),
              const SizedBox(height: 8),
              if (l.isEmpty) Padding(padding: const EdgeInsets.only(top: 40), child: EmptyBox(icon: Icons.shopping_cart_outlined, text: t('No purchase request has been made yet.'), detail: t('A request you raise appears here for approval.'))),
              for (final p in l)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.shopping_cart_outlined,
                    title: '${p['title']}',
                    lines: ['${p['requester']}'],
                    trailing: Pill(t('${p['status']}'.replaceAll('_', ' ')), color: statusColor('${p['status']}')),
                    footer: Text(money(p['total_cents'] as num?), style: Theme.of(context).textTheme.titleMedium),
                    onTap: () async {
                      await Navigator.push(c, MaterialPageRoute(builder: (_) => RequestScreen(api: widget.api, id: p['id'] as int)));
                      if (mounted) setState(() => v++);
                    },
                  )),
            ]),
          );
        },
      );
}

class NewRequestScreen extends StatefulWidget {
  const NewRequestScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewRequestScreen> createState() => _NewRequestScreenState();
}

class _NewRequestScreenState extends State<NewRequestScreen> {
  final title = TextEditingController(), what = TextEditingController(), qty = TextEditingController(text: '1'), cost = TextEditingController(), reason = TextEditingController();
  String? err;
  bool busy = false;

  @override
  void dispose() {
    for (final x in [title, what, qty, cost, reason]) {
      x.dispose();
    }
    super.dispose();
  }

  Future<void> submit() async {
    final p = requestProblem(title.text, what.text, qty.text, cost.text);
    if (p != null) return setState(() => err = p);
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/requests', body: {
        'title': title.text.trim(),
        'reason': reason.text.trim(),
        'lines': [
          {'description': what.text.trim(), 'qty': int.parse(qty.text.trim()), 'unit_cost': double.parse(cost.text.trim())}
        ],
      });
      if (mounted) {
        showMsg(context, t('Request sent.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  InputDecoration deco(String l) => InputDecoration(labelText: t(l), filled: true, fillColor: cardColor);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('New request'))),
        body: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, 96), children: [
          TextField(controller: title, decoration: deco('Title')),
          const SizedBox(height: gapCard),
          TextField(controller: what, decoration: deco('What do you need?')),
          const SizedBox(height: gapCard),
          FieldPair(
            first: TextField(controller: qty, keyboardType: TextInputType.number, decoration: deco('Quantity')),
            second: TextField(controller: cost, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: deco('Cost of one unit')),
          ),
          const SizedBox(height: gapCard),
          TextField(controller: reason, decoration: deco('Reason')),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: InlineError(err!)),
          const SizedBox(height: 16),
          PrimaryAction(t('Send request'), onPressed: busy ? null : submit, expand: true),
        ]),
      );
}

class RequestScreen extends StatefulWidget {
  const RequestScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<RequestScreen> createState() => _RequestScreenState();
}

class _RequestScreenState extends State<RequestScreen> {
  int version = 0;
  String? err;
  bool busy = false;

  Future<void> run(Future<dynamic> Function() f, String done) async {
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await f();
      if (mounted) {
        setState(() {
          busy = false;
          version++;
        });
        showMsg(context, t(done));
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  Future<void> approve(Map p) async {
    if (!await confirm(context, 'Approve this request?', '${p['title']} · ${money(p['total_cents'] as num?)}', ok: 'Approve')) return;
    await run(() => widget.api.call('POST', '/requests/${widget.id}/decide', body: {'decision': 'approved'}), 'Approved.');
  }

  Future<void> reject() async {
    final note = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(t('Reject this request?')),
        content: TextField(controller: note, decoration: InputDecoration(labelText: t('Reason'))),
        actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(t('Reject')))],
      ),
    );
    final text = note.text.trim();
    note.dispose();
    if (ok != true) return;
    await run(() => widget.api.call('POST', '/requests/${widget.id}/decide', body: {'decision': 'rejected', 'note': text}), 'Rejected.');
  }

  Future<void> order() async {
    final sup = ((await widget.api.call('GET', '/suppliers')) as Map)['suppliers'] as List? ?? [];
    if (!mounted) return;
    if (sup.isEmpty) return setState(() => err = t('Add a supplier on the website first.'));
    int? pick = (sup.first as Map)['id'] as int;
    final day = TextEditingController(text: ymd(DateTime.now().add(const Duration(days: 7))));
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => StatefulBuilder(
        builder: (d, set) => AlertDialog(
          title: Text(t('Place the order?')),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            Pick<int>(label: t('Supplier'), value: pick, items: [for (final s in sup.cast<Map>()) DropdownMenuItem(value: s['id'] as int, child: Text('${s['name']}'))], onChanged: (v) => set(() => pick = v)),
            const SizedBox(height: gapCard),
            TextField(controller: day, decoration: InputDecoration(labelText: t('Expected on (YYYY-MM-DD)'))),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, validDay(day.text)), child: Text(t('Order')))],
        ),
      ),
    );
    final when = day.text.trim();
    day.dispose();
    if (ok != true) return setState(() => err = t('Enter a date like 2026-12-15.'));
    await run(() => widget.api.call('POST', '/requests/${widget.id}/order', body: {'supplier_id': pick, 'expected_on': when}), 'Order placed.');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Request'))),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/requests/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final p = d['request'] as Map;
            final lines = ((d['lines'] as List?) ?? []).cast<Map>();
            final apps = ((d['approvals'] as List?) ?? []).cast<Map>();
            final o = d['order'] as Map?;
            final adm = canApprove(widget.api.user?['role'] as String?);
            final st = '${p['status']}';
            return ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, 96), children: [
              Panel(children: [
                Row(children: [
                  Expanded(child: Text('${p['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600))),
                  const SizedBox(width: sp12),
                  Pill(t(st.replaceAll('_', ' ')), color: statusColor(st)),
                ]),
                const SizedBox(height: 4),
                PhraseLine(['${p['requester']}', money(p['total_cents'] as num?)], style: const TextStyle(color: ink2)),
                if ('${p['reason'] ?? ''}'.isNotEmpty) Text('${p['reason']}'),
              ]),
              SectionTitle(t('Items')),
              for (final l in lines) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.shopping_cart_outlined, title: '${l['description']}', lines: [isoLtr('${l['qty']} x ${money(l['unit_cost_cents'] as num?)}')], trailing: Text(money(((l['qty'] as num?) ?? 0) * ((l['unit_cost_cents'] as num?) ?? 0)), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)))),
              if (apps.isNotEmpty) SectionTitle(t('Decisions')),
              for (final a in apps) ...[
                PhraseLine(['${t('Level')} ${a['level']}: ${t('${a['decision']}')}', '${a['by']}']),
                if ('${a['note'] ?? ''}'.isNotEmpty) Text('(${a['note']})'),
              ],
              if (o != null) ...[
                SectionTitle(t('Order')),
                Wrap(spacing: 10, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Text('${o['supplier']}'),
                  MetaLine(t('Expected on'), niceDay('${o['expected_on']}')),
                  Text(t('${o['status']}')),
                ]),
              ],
              if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: InlineError(err!)),
              const SizedBox(height: 16),
              if (adm && (st == 'pending' || st == 'pending_l2')) Row(children: [
                Expanded(child: PrimaryAction(t('Approve'), onPressed: busy ? null : () => approve(p), expand: true)),
                const SizedBox(width: 12),
                Expanded(child: SecondaryAction(t('Reject'), onPressed: busy ? null : reject, expand: true)),
              ]),
              if (adm && st == 'approved') PrimaryAction(t('Create order'), onPressed: busy ? null : order, expand: true),
            ]);
          },
        ),
      );
}

class _Orders extends StatefulWidget {
  const _Orders({required this.api});
  final Api api;
  @override
  State<_Orders> createState() => _OrdersState();
}

class _OrdersState extends State<_Orders> {
  int v = 0;
  String? err;

  Future<void> receive(Map o) async {
    if (!await confirm(context, 'Mark as received?', '${o['title']} · ${o['supplier']}', ok: 'Receive')) return;
    try {
      final r = await widget.api.call('POST', '/orders/${o['id']}/receive', body: {}) as Map;
      if (mounted) {
        showMsg(context, tf('Received, {n} units stocked', {'n': '${r['units_stocked'] ?? 0}'}));
        setState(() => v++);
      }
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: v,
        load: () async => (await widget.api.call('GET', '/orders')) as Map,
        builder: (c, d, reload) {
          final l = ((d['orders'] as List?) ?? []).cast<Map>();
          final role = widget.api.user?['role'] as String?;
          if (l.isEmpty) return EmptyBox(icon: Icons.local_shipping_outlined, text: t('No purchase order has been placed yet.'), detail: t('An approved request becomes an order and appears here.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
              if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: InlineError(err!)),
              for (final o in l)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.local_shipping_outlined,
                    tint: infoTint,
                    iconColor: infoColor,
                    title: '${o['title']}',
                    lines: ['${o['supplier']}'],
                    meta: MetaLine(t('Expected on'), niceDay('${o['expected_on']}'), icon: Icons.event_outlined),
                    trailing: o['status'] == 'ordered' && canApprove(role)
                        ? FilledButton(onPressed: () => receive(o), child: Text(t('Receive')))
                        : Pill(t('${o['status']}'), color: statusColor('${o['status']}')),
                    footer: Text(money(o['total_cents'] as num?), style: Theme.of(context).textTheme.titleMedium),
                  )),
            ]),
          );
        },
      );
}

class _Suppliers extends StatefulWidget {
  const _Suppliers({required this.api});
  final Api api;
  @override
  State<_Suppliers> createState() => _SuppliersState();
}

class _SuppliersState extends State<_Suppliers> {
  int rev = 0;
  Api get api => widget.api;

  Future<void> add() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewSupplierScreen(api: api)));
    if (ok == true && mounted) setState(() => rev++);
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        if (canManageStock(api.user?['role'] as String?)) Align(alignment: AlignmentDirectional.centerStart, child: Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: FilledButton.tonalIcon(onPressed: add, icon: const Icon(Icons.add), label: Text(t('New supplier'))))),
        Expanded(child: _list()),
      ]);

  Widget _list() => Loader<Map>(
        key: ValueKey(rev),
        load: () async => (await api.call('GET', '/suppliers')) as Map,
        builder: (c, d, reload) {
          final l = ((d['suppliers'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.storefront_outlined, text: t('No supplier is recorded yet.'), detail: t('Suppliers appear here once they are added.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
              for (final s in l)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.storefront_outlined,
                    tint: infoTint,
                    iconColor: infoColor,
                    title: '${s['name']}',
                    lines: [[for (final x in [atomName('${s['contact'] ?? ''}'), s['phone'], s['email']]) if (x != null && '$x'.isNotEmpty) '$x'], tf('{n} orders', {'n': '${s['orders'] ?? 0}'})],
                    trailing: s['on_time_percent'] == null ? Text(t('No delivery has arrived yet.'), style: const TextStyle(fontSize: 12, color: ink2)) : Pill('${s['on_time_percent']}% ${t('on time')}', color: ((s['on_time_percent'] as num) >= 80) ? okColor : warnColor, icon: ((s['on_time_percent'] as num) >= 80) ? Icons.check_circle : Icons.schedule),
                  )),
            ]),
          );
        },
      );
                                   }
