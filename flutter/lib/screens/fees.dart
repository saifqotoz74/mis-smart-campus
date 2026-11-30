import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

(String, Color, IconData) invState(String s) => switch (s) {
      'paid' => ('Paid', okColor, Icons.check_circle),
      'overdue' => ('Overdue', badColor, Icons.warning_amber_rounded),
      'partial' => ('Partly paid', infoColor, Icons.timelapse),
      _ => ('Open', warnColor, Icons.pending_actions),
    };

/// Returns an error text for a payment amount, or null when fine. [balanceCents] is what is still owed.
String? paymentProblem(String raw, num balanceCents) {
  final v = num.tryParse(raw.trim());
  if (v == null || v <= 0) return t('Amount must be above zero');
  if ((v * 100).round() > balanceCents) return tf('More than the balance ({b})', {'b': money(balanceCents)});
  return null;
}

class FeesScreen extends StatefulWidget {
  const FeesScreen({super.key, required this.api});
  final Api api;
  @override
  State<FeesScreen> createState() => _FeesScreenState();
}

class _FeesScreenState extends State<FeesScreen> {
  String state = '';
  String q = '';
  int version = 0;

  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
          child: Loader<Map>(
            reloadKey: version,
            load: () async => (await widget.api.call('GET', '/finance/summary')) as Map,
            builder: (c, d, _) => Row(children: [
              StatTile(money(d['billed_cents'] as num?), t('Billed')),
              StatTile(money(d['collected_cents'] as num?), t('Collected'), color: okColor),
              StatTile(money(d['outstanding_cents'] as num?), t('Outstanding'), color: warnColor),
              StatTile(money(d['overdue_cents'] as num?), t('Overdue'), color: badColor),
            ]),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search student name or number'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
            onChanged: (v) => setState(() => q = v.trim().toLowerCase()),
          ),
        ),
        SizedBox(
          height: 52,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), children: [
            for (final s in const ['', 'open', 'partial', 'overdue', 'paid'])
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(label: Text(s.isEmpty ? t('All') : t(invState(s).$1)), selected: state == s, onSelected: (_) => setState(() => state = s)),
              ),
          ]),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$state-$version',
            load: () async => (await widget.api.call('GET', '/invoices${state.isEmpty ? '' : '?state=$state'}')) as Map,
            builder: (c, d, reload) {
              var l = ((d['invoices'] as List?) ?? []).cast<Map>();
              if (q.isNotEmpty) l = l.where((x) => '${x['student_name']} ${x['student_no']}'.toLowerCase().contains(q)).toList();
              if (l.isEmpty) return EmptyBox(icon: Icons.receipt_long_outlined, text: t('No invoices found.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (c, i) {
                    final x = l[i];
                    final st = invState('${x['state']}');
                    return Card(
                      margin: EdgeInsets.zero,
                      child: ListTile(
                        minVerticalPadding: 12,
                        title: Text('${x['student_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${x['description']} · ${t('Due')} ${x['due_on']}\n${t('Balance')}: ${money(x['balance_cents'] as num?)}'),
                        isThreeLine: true,
                        trailing: Pill(t(st.$1), color: st.$2, icon: st.$3),
                        onTap: () async {
                          await Navigator.push(c, MaterialPageRoute(builder: (_) => InvoiceScreen(api: widget.api, id: x['id'] as int)));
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

class InvoiceScreen extends StatefulWidget {
  const InvoiceScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<InvoiceScreen> createState() => _InvoiceScreenState();
}

class _InvoiceScreenState extends State<InvoiceScreen> {
  int version = 0;
  bool get canPay => const ['super_admin', 'branch_admin', 'finance'].contains(widget.api.user?['role']);

  Future<void> pay(Map inv) async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => Padding(padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom), child: _PaySheet(api: widget.api, inv: inv)),
    );
    if (ok == true && mounted) {
      setState(() => version++);
      showMsg(context, t('Payment recorded.'));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Fees'))),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/invoices/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final i = d['invoice'] as Map;
            final pays = ((d['payments'] as List?) ?? []).cast<Map>();
            final st = invState('${i['state']}');
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Panel(children: [
                  Text('${i['student_name']}', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                  Text('${i['student_no']} · ${i['description']}', style: const TextStyle(color: Colors.black54)),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [Pill(t(st.$1), color: st.$2, icon: st.$3), Text('${t('Due')} ${i['due_on']}')]),
                ]),
                const SizedBox(height: 12),
                Row(children: [
                  StatTile(money(i['amount_cents'] as num?), t('Billed')),
                  StatTile(money(i['discount_cents'] as num?), t('Discount')),
                  StatTile(money(i['paid_cents'] as num?), t('Paid'), color: okColor),
                  StatTile(money(i['balance_cents'] as num?), t('Balance'), color: ((i['balance_cents'] as num?) ?? 0) > 0 ? badColor : null),
                ]),
                if (canPay && ((i['balance_cents'] as num?) ?? 0) > 0) ...[
                  const SizedBox(height: 16),
                  SizedBox(height: 52, child: FilledButton.icon(onPressed: () => pay(i), icon: const Icon(Icons.payments_outlined), label: Text(t('Record a payment')))),
                ],
                SectionTitle(t('Payments')),
                Panel(children: [
                  if (pays.isEmpty) Text(t('No payments yet.'), style: const TextStyle(color: Colors.black54)),
                  for (final p in pays)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(children: [
                        const Icon(Icons.check_circle_outline, color: okColor, size: 20),
                        const SizedBox(width: 10),
                        Expanded(child: Text('${p['paid_on']} · ${t(_cap('${p['method']}'))}${p['received_by_name'] != null ? ' · ${p['received_by_name']}' : ''}')),
                        Text(money(p['amount_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w700)),
                      ]),
                    ),
                ]),
              ]),
            );
          },
        ),
      );
}

class _PaySheet extends StatefulWidget {
  const _PaySheet({required this.api, required this.inv});
  final Api api;
  final Map inv;
  @override
  State<_PaySheet> createState() => _PaySheetState();
}

class _PaySheetState extends State<_PaySheet> {
  late final amount = TextEditingController(text: (((widget.inv['balance_cents'] as num) / 100)).toStringAsFixed(2));
  String method = 'cash';
  DateTime on = DateTime.now();
  String? err;
  bool busy = false;

  Future<void> save() async {
    final p = paymentProblem(amount.text, widget.inv['balance_cents'] as num);
    if (p != null) return setState(() => err = p);
    // Recording a payment cannot be undone in the app, so ask first.
    final sure = await confirm(context, 'Record this payment?', '${money((num.parse(amount.text.trim()) * 100).round())} · ${t(_cap(method))} · ${widget.inv['student_name']}', ok: 'Record');
    if (!sure || !mounted) return;
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/invoices/${widget.inv['id']}/payments', body: {'amount': num.parse(amount.text.trim()), 'method': method, 'paid_on': ymd(on)});
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text(t('Record a payment'), style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          TextField(controller: amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: t('Amount'), helperText: '${t('Balance')}: ${money(widget.inv['balance_cents'] as num?)}', border: const OutlineInputBorder())),
          const SizedBox(height: 12),
          SegmentedButton<String>(
            segments: [for (final m in const ['cash', 'card', 'transfer']) ButtonSegment(value: m, label: Text(t(_cap(m))))],
            selected: {method},
            onSelectionChanged: (v) => setState(() => method = v.first),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () async {
              final d = await showDatePicker(context: context, initialDate: on, firstDate: DateTime.now().subtract(const Duration(days: 365)), lastDate: DateTime.now());
              if (d != null) setState(() => on = d);
            },
            icon: const Icon(Icons.event, size: 18),
            label: Text(ymd(on)),
          ),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
          const SizedBox(height: 12),
          FilledButton(onPressed: busy ? null : save, child: busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(t('Record a payment'))),
        ]),
      );
}

String _cap(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
