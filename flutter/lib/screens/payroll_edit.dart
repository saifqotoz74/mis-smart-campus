import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'form_screen.dart';
import 'hr.dart' show canDecideLeave;

/// Payroll: runs, a new draft run, payslip edits on a draft, and finalising (which asks first and cannot be undone).
bool _amount(String s) {
  final n = double.tryParse(s.trim());
  return n != null && n >= 0;
}

// A field the user types in holds the number alone; the currency belongs to figures shown, not typed.
String _pounds(num? cents) => cents == null ? '0' : (cents / 100).toStringAsFixed(2);

Widget payrollRunForm(Api api) {
  final b = branchSpec(api);
  final now = DateTime.now();
  return FormScreen(
    title: 'New payroll run',
    saved: 'Payroll draft created.',
    fields: [if (b != null) b, FieldSpec('month', 'Month (YYYY-MM)', Kind.text, required: true, max: 7, initial: '${now.year}-${now.month.toString().padLeft(2, '0')}')],
    problem: (v) => RegExp(r'^\d{4}-(0[1-9]|1[0-2])$').hasMatch('${v['month']}') ? null : t('Month must look like 2026-09.'),
    submit: (v) => api.call('POST', '/payroll', body: {'month': v['month'], if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget payslipForm(Api api, int runId, Map slip) => FormScreen(
      title: 'Edit payslip',
      saved: 'Payslip saved.',
      fields: [FieldSpec('allowances', 'Allowances', Kind.text, required: true, max: 12, initial: _pounds(slip['allowances_cents'] as num?)), FieldSpec('deductions', 'Deductions', Kind.text, required: true, max: 12, initial: _pounds(slip['deductions_cents'] as num?))],
      problem: (v) {
        if (!_amount('${v['allowances']}') || !_amount('${v['deductions']}')) return t('Amounts must be numbers, zero or more.');
        final net = ((slip['base_cents'] as num?) ?? 0) / 100 + double.parse('${v['allowances']}') - double.parse('${v['deductions']}');
        return net < 0 ? t('Deductions are more than pay.') : null;
      },
      submit: (v) => api.call('PUT', '/payroll/$runId/payslips/${slip['id']}', body: {'allowances': double.parse('${v['allowances']}'.trim()), 'deductions': double.parse('${v['deductions']}'.trim())}),
    );

class PayrollTab extends StatefulWidget {
  const PayrollTab({super.key, required this.api});
  final Api api;
  @override
  State<PayrollTab> createState() => _PayrollTabState();
}

class _PayrollTabState extends State<PayrollTab> {
  int rev = 0;
  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canDecideLeave(widget.api.user?['role'] as String?)
            ? primaryFab(t('New run'), icon: const Icon(Icons.add), onPressed: () async {
                if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => payrollRunForm(widget.api)))) == true && mounted) setState(() => rev++);
              })
            : null,
        body: Loader<Map>(
          reloadKey: rev,
          load: () async => (await widget.api.call('GET', '/payroll')) as Map,
          builder: (c, d, reload) {
            final l = ((d['runs'] as List?) ?? []).cast<Map>();
            if (l.isEmpty) return EmptyBox(icon: Icons.payments_outlined, text: t('No payroll run has been made yet.'), detail: t('A run you make appears here with its payslips.'));
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 18, gutter, 88), children: [
                SectionTitle(t('Payroll')),
                for (final r in l)
                  Padding(padding: const EdgeInsets.only(bottom: 12), child: Material(color: cardColor, borderRadius: BorderRadius.circular(rCard), child: InkWell(
                    borderRadius: BorderRadius.circular(rCard),
                    onTap: () async {
                      await Navigator.push(c, MaterialPageRoute(builder: (_) => PayrollRunScreen(api: widget.api, id: r['id'] as int)));
                      if (mounted) setState(() => rev++);
                    },
                    child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(niceMonth('${r['month']}'), style: const TextStyle(fontFamily: displayFont, fontSize: 25, fontWeight: FontWeight.w600))),
                        const SizedBox(width: sp12),
                        Pill(t('${r['status']}'), icon: r['status'] == 'final' ? Icons.lock_outline : Icons.edit_outlined, color: r['status'] == 'final' ? okColor : warnColor),
                      ]),
                      const SizedBox(height: 16),
                      Text(t('Net'), style: const TextStyle(color: ink2, fontSize: 13)),
                      Text(money(r['total_net_cents'] as num?), style: const TextStyle(fontFamily: displayFont, fontSize: 31, fontWeight: FontWeight.w600)),
                      const Divider(height: 24),
                      Text(countOf((r['slips'] as num?) ?? 0, one: '{n} payslip', two: 'Two payslips', many: '{n} payslips'), style: const TextStyle(color: ink2)),
                    ])),
                  ))),
              ]),
            );
          },
        ),
      );
}

class PayrollRunScreen extends StatefulWidget {
  const PayrollRunScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<PayrollRunScreen> createState() => _PayrollRunScreenState();
}

class _PayrollRunScreenState extends State<PayrollRunScreen> {
  int rev = 0;
  bool get admin => canDecideLeave(widget.api.user?['role'] as String?);

  Future<void> finalize(Map run, num total) async {
    if (!await confirm(context, 'Finalise this payroll?', tf('{m}: net total {n}. It cannot be changed afterwards.', {'m': niceMonth('${run['month']}'), 'n': money(total)}), ok: 'Finalise')) return;
    try {
      await widget.api.call('POST', '/payroll/${widget.id}/finalize', body: {});
      if (mounted) setState(() => rev++);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Payroll'))),
        body: Loader<Map>(
          reloadKey: rev,
          load: () async => (await widget.api.call('GET', '/payroll/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final run = d['run'] as Map;
            final l = ((d['payslips'] as List?) ?? []).cast<Map>();
            final draft = run['status'] == 'draft';
            final total = l.fold<num>(0, (a, p) => a + ((p['net_cents'] as num?) ?? 0));
            return ListView(padding: const EdgeInsets.all(gutter), children: [
              HeroCard(eyebrow: '${niceMonth('${run['month']}')} · ${t('Net')}', figure: money(total), line: tf('{n} payslips', {'n': '${l.length}'})),
              const SizedBox(height: gapCard),
              Align(alignment: AlignmentDirectional.centerStart, child: Pill(t('${run['status']}'), icon: draft ? Icons.edit_outlined : Icons.lock_outline, color: draft ? warnColor : okColor)),
              if (admin && draft) Padding(padding: const EdgeInsets.only(top: 16, bottom: 8), child: PrimaryAction(t('Finalise'), onPressed: () => finalize(run, total), icon: const Icon(Icons.lock_outline), expand: true)),
              const SizedBox(height: 8),
              for (final p in l)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.payments_outlined,
                    title: '${p['full_name']}',
                    // Each figure is one part, so its label and its value are one run: the value can
                    // never be pushed onto its own line away from the label it belongs to. Written as
                    // a joined string it fitted by luck, and a longer label or a narrower screen
                    // would have split the pair, which is the defect the fee card just lost.
                    lines: [
                      ['${t('Base')}: ${money(p['base_cents'] as num?)}'],
                      ['${t('Allowances')}: ${money(p['allowances_cents'] as num?)}'],
                      ['${t('Deductions')}: ${money(p['deductions_cents'] as num?)}'],
                      if (((p['unpaid_days'] as num?) ?? 0) > 0) ['${tf('{n} unpaid days', {'n': '${p['unpaid_days']}'})}'],
                    ],
                    trailing: Text(money(p['net_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                    onTap: admin && draft
                        ? () async {
                            if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => payslipForm(widget.api, widget.id, p)))) == true && mounted) setState(() => rev++);
                          }
                        : null,
                  )),
            ]);
          },
        ),
      );
}
