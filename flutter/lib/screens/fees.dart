import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'export_screen.dart';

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
        // The search and the filter strip are the controls for the list under them, so they stay
        // where the eye leaves them: pinned above it, not scrolled away with the summary. The
        // summary and the invoices share the one scroll view this screen has; a second scroll
        // area stacked above the list is not a layout anyone can find their way around.
        PinnedStrip(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 0),
              child: TextField(
                decoration: InputDecoration(hintText: t('Name or number'), prefixIcon: const Icon(Icons.search)),
                onChanged: (v) => setState(() => q = v.trim().toLowerCase()),
              ),
            ),
            ChipBand(border: false, children: [
              for (final s in const ['', 'open', 'partial', 'overdue', 'paid']) ChoiceChip(showCheckmark: true, label: Text(s.isEmpty ? t('All') : t(invState(s).$1)), selected: state == s, onSelected: (_) => setState(() => state = s)),
            ]),
          ]),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$state-$version',
            load: () async => (await widget.api.call('GET', '/invoices${state.isEmpty ? '' : '?state=$state'}')) as Map,
            builder: (c, d, reload) {
              var l = ((d['invoices'] as List?) ?? []).cast<Map>();
              if (q.isNotEmpty) l = l.where((x) => '${x['student_name']} ${x['student_no']}'.toLowerCase().contains(q)).toList();
              final summary = _summary();
              if (l.isEmpty) {
                return ListView(padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, navBarClearance), children: [
                  summary,
                  Padding(
                    padding: const EdgeInsets.fromLTRB(gutter, gapSection, gutter, 0),
                    child: EmptyBox(icon: q.isEmpty ? Icons.receipt_long_outlined : Icons.search_off, text: q.isEmpty ? t('No invoice has been issued yet.') : t('No invoice matches this search.'), detail: q.isEmpty ? t('Invoices appear here once the finance office issues them.') : t('Clear the search to see every invoice.')),
                  ),
                ]);
              }
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, navBarClearance),
                  itemCount: l.length + 1,
                  separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                  itemBuilder: (c, i) {
                    if (i == 0) return summary;
                    final x = l[i - 1];
                    final st = invState('${x['state']}');
                    return Rise(
                      index: i - 1,
                      child: Material(
                        color: cardColor,
                        borderRadius: BorderRadius.circular(rCard),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(rCard),
                          onTap: () async {
                            await Navigator.push(c, MaterialPageRoute(builder: (_) => InvoiceScreen(api: widget.api, id: x['id'] as int)));
                            if (mounted) setState(() => version++);
                          },
                          child: Container(
                            constraints: const BoxConstraints(minHeight: 72),
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                            child: LayoutBuilder(builder: (c, box) {
                              final name = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                FitLabel('${x['student_name']}', maxLines: 2, minScale: 0.8, textAlign: TextAlign.start, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
                                PhraseLine(invoiceParts('${x['description']}'), style: const TextStyle(color: ink2, fontSize: 13.5)),
                                const SizedBox(height: 2),
                                MetaLine(t('Due'), niceDay('${x['due_on']}'), icon: Icons.calendar_today_outlined, valueStyle: const TextStyle(fontSize: 13.5)),
                              ]);
                              final state = Pill(t(st.$1), color: st.$2, icon: st.$3);
                              Widget amount(AlignmentGeometry a) => MoneyText(x['balance_cents'] as num?, alignment: a, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5, fontFeatures: [FontFeature.tabularFigures()]));
                              // The money and the state keep their words, but they may not take more than
                              // their share: the state reads longer in Arabic, and it used to squeeze the
                              // name into a column narrow enough to cut it. Past 1.25 there is no share to
                              // divide - the name takes 147px of a 360 phone - so the amount and the state
                              // move below it and each gets the width of the card.
                              if (MediaQuery.textScalerOf(c).scale(1) > 1.25) {
                                return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  name,
                                  const SizedBox(height: 12),
                                  amount(AlignmentDirectional.centerStart),
                                  const SizedBox(height: 8),
                                  state,
                                ]);
                              }
                              return Row(children: [
                                Expanded(child: name),
                                const SizedBox(width: 12),
                                ConstrainedBox(
                                  constraints: BoxConstraints(maxWidth: box.maxWidth * 0.45),
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [amount(AlignmentDirectional.centerEnd), const SizedBox(height: 4), state]),
                                ),
                              ]);
                            }),
                          ),
                        ),
                      ),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ]);

  Widget _summary() => Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/finance/summary')) as Map,
        builder: (c, d, _) => Column(children: [
          Rise(child: HeroCard(eyebrow: t('Outstanding'), figure: money(d['outstanding_cents'] as num?), line: '${t('Billed')} ${money(d['billed_cents'] as num?)}')),
          const SizedBox(height: gapCard),
          Rise(index: 1, child: StatRow(tiles: [StatTile(money(d['collected_cents'] as num?), t('Collected'), color: okColor), StatTile(money(d['overdue_cents'] as num?), t('Overdue'), color: badColor)])),
        ]),
      );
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
  /// Recording a payment is what the server asks finance:write for. The role list is only the fallback
  /// for a session that has no permission list yet.
  bool get canPay {
    final p = widget.api.perms;
    if (p.isEmpty) return const ['super_admin', 'branch_admin', 'finance', 'accounts'].contains(widget.api.user?['role']);
    return p.contains('*') || p.contains('finance:write');
  }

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
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Rise(child: FitLabel('${i['student_name']}', maxLines: 3, minScale: 0.8, textAlign: TextAlign.start, style: Theme.of(c).textTheme.headlineSmall)),
                Rise(child: Padding(padding: const EdgeInsets.only(top: 2, bottom: 12), child: PhraseLine(['${i['student_no']}', ...invoiceParts('${i['description']}')], style: const TextStyle(color: ink2)))),
                Rise(index: 1, child: HeroCard(eyebrow: t('Balance due'), figure: money(i['balance_cents'] as num?), line: '${t('Due')} ${niceDay('${i['due_on']}')}')),
                const SizedBox(height: 8),
                Align(alignment: AlignmentDirectional.centerStart, child: Pill(t(st.$1), color: st.$2, icon: st.$3)),
                const SizedBox(height: gapCard),
                Rise(
                  index: 2,
                  child: StatRow(tiles: [
                    StatTile(money(i['amount_cents'] as num?), t('Billed')),
                    StatTile(money(i['discount_cents'] as num?), t('Discount')),
                    StatTile(money(i['paid_cents'] as num?), t('Paid'), color: okColor),
                  ]),
                ),
                if (canPay && ((i['balance_cents'] as num?) ?? 0) > 0) ...[
                  const SizedBox(height: 16),
                  PrimaryAction(t('Record a payment'), onPressed: () => pay(i), icon: const Icon(Icons.payments_outlined), expand: true),
                ],
                SectionTitle(t('Payments')),
                Panel(children: [
                  if (pays.isEmpty) Text(t('No payment has been recorded yet.'), style: const TextStyle(color: ink2)),
                  for (final p in pays)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(children: [
                        const Icon(Icons.check_circle_outline, color: okColor, size: 20),
                        const SizedBox(width: 10),
                        Expanded(child: PhraseLine([niceDay('${p['paid_on']}'), t(_cap('${p['method']}')), if (p['received_by_name'] != null) atomName('${p['received_by_name']}')])),
                        Text(money(p['amount_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w700)),
                        // A family that pays wants the paper for it, so each recorded payment opens its receipt.
                        IconButton(
                          icon: const Icon(Icons.receipt_long_outlined, size: 20),
                          tooltip: t('Receipt'),
                          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ExportView(api: widget.api, path: '/payments/${p['id']}/receipt', title: 'Receipt'))),
                        ),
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
          Text(t('Record a payment'), style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
          const SizedBox(height: gapCard),
          TextField(controller: amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), style: const TextStyle(fontFamily: displayFont, fontSize: 30, fontWeight: FontWeight.w600), decoration: InputDecoration(labelText: t('Amount'), helperText: '${t('Balance due')}: ${money(widget.inv['balance_cents'] as num?)}')),
          const SizedBox(height: gapCard),
          SegmentedButton<String>(
            segments: [for (final m in const ['cash', 'card', 'transfer']) ButtonSegment(value: m, label: Text(t(_cap(m))))],
            selected: {method},
            onSelectionChanged: (v) => setState(() => method = v.first),
          ),
          const SizedBox(height: gapCard),
          OutlinedButton.icon(
            onPressed: () async {
              final d = await showDatePicker(context: context, initialDate: on, firstDate: DateTime.now().subtract(const Duration(days: 365)), lastDate: DateTime.now());
              if (d != null) setState(() => on = d);
            },
            icon: const Icon(Icons.event, size: 18),
            label: Text(niceDay(ymd(on))),
          ),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
          const SizedBox(height: gapCard),
          FilledButton(onPressed: busy ? null : save, child: busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(t('Record a payment'))),
        ]),
      );
}

String _cap(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
