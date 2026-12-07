import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'cafeteria.dart' show askLimit;
import 'fees.dart' show invState;

/// Child for [id] from a "children" list shaped like {student: {id}} or {id}.
Map? childById(List kids, int id) {
  for (final k in kids) {
    final m = k as Map;
    final sid = (m['student'] is Map ? (m['student'] as Map)['id'] : m['id']) as int?;
    if (sid == id) return m;
  }
  return null;
}

/// Parent and student home: attendance, fees, wallet, bus and health for each child. A parent can set the wallet daily limit.
class PortalScreen extends StatefulWidget {
  const PortalScreen({super.key, required this.api});
  final Api api;
  @override
  State<PortalScreen> createState() => _PortalScreenState();
}

class _PortalScreenState extends State<PortalScreen> {
  int? sel;
  int version = 0;
  int walletRev = 0;

  Future<void> setLimit(int id, Map k) async {
    final v = await askLimit(context, (((k['wallet'] as Map?) ?? {})['daily_limit_cents'] as num?) ?? 0);
    if (v == null || !mounted) return;
    try {
      await widget.api.call('POST', '/my/wallet/limit', body: {'student_id': id, 'daily_limit': v});
      if (!mounted) return;
      showMsg(context, t('Limit saved.'));
      setState(() => walletRev++);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/portal')) as Map,
        builder: (c, d, reload) {
          final kids = ((d['children'] as List?) ?? []).cast<Map>();
          if (kids.isEmpty) return EmptyBox(icon: Icons.family_restroom, text: t('No student is linked to this account yet.'), detail: t('The school links your children to this account. Ask the office if one is missing.'));
          final cur = kids.firstWhere((k) => k['id'] == sel, orElse: () => kids.first);
          final id = cur['id'] as int;
          final att = (cur['attendance_30d'] as Map?) ?? {};
          final recent = ((cur['recent_attendance'] as List?) ?? []).cast<Map>();
          final inv = ((cur['invoices'] as List?) ?? []).cast<Map>();
          final bal = (cur['balance_cents'] as num?) ?? 0;
          return RefreshIndicator(
            onRefresh: () async {
              setState(() => version++);
            },
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
              if (kids.length > 1)
                SizedBox(
                  height: 48,
                  child: ListView(scrollDirection: Axis.horizontal, children: [
                    for (final k in kids)
                      Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(label: Text('${k['full_name']}'), selected: k['id'] == id, onSelected: (_) => setState(() => sel = k['id'] as int))),
                  ]),
                ),
              Rise(
                child: Panel(children: [
                  Text('${cur['full_name']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                  PhraseLine([gradeLabel('${cur['grade_name'] ?? ''}'), '${cur['class_name'] ?? ''}', '${cur['student_no']}'], style: const TextStyle(color: ink2)),
                ]),
              ),
              const SizedBox(height: 4),
              SectionTitle(t('Attendance, last 30 days')),
              StatRow(tiles: [
                StatTile('${att['present'] ?? 0}', t('Present'), color: okColor),
                StatTile('${att['late'] ?? 0}', t('Late'), color: warnColor),
                StatTile('${att['absent'] ?? 0}', t('Absent'), color: badColor),
                StatTile('${att['excused'] ?? 0}', t('Excused'), color: infoColor),
              ]),
              if (recent.isNotEmpty)
                Panel(children: [
                  for (final r in recent)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 3),
                      child: Row(children: [
                        Expanded(child: Text(niceDay('${r['day']}'), overflow: TextOverflow.ellipsis)),
                        const SizedBox(width: sp12),
                        Text(t(switch ('${r['status']}') { 'present' => 'Present', 'late' => 'Late', 'absent' => 'Absent', _ => 'Excused' }), style: TextStyle(color: switch ('${r['status']}') { 'present' => okColor, 'absent' => badColor, 'late' => warnColor, _ => infoColor }, fontWeight: FontWeight.w600)),
                      ]),
                    ),
                ]),
              SectionTitle(t('Fees'), trailing: Pill('${t('Balance')}: ${money(bal)}', color: bal > 0 ? badColor : okColor)),
              if (inv.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No invoices.'))),
              for (final x in inv)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          PhraseLine(invoiceParts('${x['description']}'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
                          Wrap(spacing: 10, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                            MetaLine(t('Due'), niceDay('${x['due_on']}'), valueStyle: const TextStyle(fontSize: 13)),
                            MetaLine(t('Balance'), money(x['balance_cents'] as num?), valueStyle: const TextStyle(color: ink2, fontSize: 13)),
                          ]),
                        ]),
                      ),
                      const SizedBox(width: sp12),
                      Pill(t(invState('${x['state']}').$1), color: invState('${x['state']}').$2, icon: invState('${x['state']}').$3),
                    ]),
                  ),
                ),
              SectionTitle(t('Cafeteria wallet')),
              _Section(api: widget.api, path: '/my/wallet', id: id, rev: walletRev, show: (k) => _wallet(k, onLimit: widget.api.user?['role'] == 'parent' ? () => setLimit(id, k) : null)),
              SectionTitle(t('School bus')),
              _Section(api: widget.api, path: '/my/transport', id: id, show: _bus),
              SectionTitle(t('Health')),
              _Section(api: widget.api, path: '/my/health', id: id, show: _health),
            ]),
          );
        },
      );
}

class _Section extends StatelessWidget {
  const _Section({required this.api, required this.path, required this.id, required this.show, this.rev = 0});
  final Api api;
  final String path;
  final int id;
  final int rev;
  final Widget Function(Map child) show;
  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
        key: ValueKey('$path-$id-$rev'),
        future: api.call('GET', path),
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) return const Skeleton();
          if (s.hasError) return Panel(children: [Text(niceError(s.error!), style: const TextStyle(color: badColor))]);
          final m = childById(((s.data as Map)['children'] as List?) ?? [], id);
          return m == null ? Panel(children: [Text(t('There is nothing to show for this child yet.'))]) : show(m);
        },
      );
}

Widget _wallet(Map k, {VoidCallback? onLimit}) {
  final w = (k['wallet'] as Map?) ?? {};
  final tx = ((k['transactions'] as List?) ?? []).cast<Map>();
  final limit = (w['daily_limit_cents'] as num?) ?? 0;
  return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    StatRow(tiles: [
      StatTile(money(w['balance_cents'] as num?), t('Balance')),
      StatTile(money(w['spent_today_cents'] as num?), t('Spent today'), color: warnColor),
      StatTile(limit > 0 ? money(limit) : t('No limit'), t('Daily limit')),
    ]),
    if (onLimit != null) Align(alignment: AlignmentDirectional.centerStart, child: TextButton.icon(onPressed: onLimit, icon: const Icon(Icons.speed), label: Text(t('Set daily limit')))),
    if (tx.isNotEmpty)
      Panel(children: [
        for (final x in tx.take(8))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              // The date is one unbreakable run and the amount is a figure: what is left belongs to
              // the description, which wraps. Ellipsized, "1 x Sandwich" read as "1 x Sand…". The two
              // are on their own lines rather than joined by a middot, which would have been left
              // hanging at the end of the date whenever the description moved down.
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(niceDay('${x['day']}')),
                Text('${x['note'] ?? x['kind']}'),
              ])),
              const SizedBox(width: sp12),
              FigureText(money(x['amount_cents'] as num?), style: TextStyle(fontWeight: FontWeight.w700, color: ((x['amount_cents'] as num?) ?? 0) < 0 ? badColor : okColor)),
            ]),
          ),
      ]),
  ]);
}

Widget _bus(Map k) {
  final r = k['route'] as Map?;
  if (r == null) return Panel(children: [Text(t('Not on a school bus.'))]);
  final today = ((k['today'] as List?) ?? []).cast<Map>();
  return Panel(children: [
    Text('${r['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
    PhraseLine(['${t('Stop')}: ${r['stop']}', '${r['pickup_time']}']),
    if ('${r['driver_name'] ?? ''}'.isNotEmpty) PhraseLine(['${t('Driver')}: ${r['driver_name']}', if ('${r['driver_phone'] ?? ''}'.isNotEmpty) '${r['driver_phone']}']),
    if (today.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(t('Boarded today'), color: okColor, icon: Icons.check_circle)),
  ]);
}

Widget _health(Map k) {
  final p = (k['profile'] as Map?) ?? {};
  final overdue = (k['overdue'] as num?) ?? 0;
  String v(String key) => '${p[key] ?? ''}';
  return Panel(children: [
    if (v('blood_type').isNotEmpty) Text('${t('Blood type')}: ${v('blood_type')}'),
    if (v('allergies').isNotEmpty) Text('${t('Allergies')}: ${v('allergies')}'),
    if (v('conditions').isNotEmpty) Text('${t('Conditions')}: ${v('conditions')}'),
    if (v('blood_type').isEmpty && v('allergies').isEmpty && v('conditions').isEmpty) Text(t('No health notes recorded.')),
    const SizedBox(height: 6),
    overdue > 0 ? Pill(countOf(overdue, one: '{n} vaccine overdue', two: 'Two vaccines overdue', many: '{n} vaccines overdue'), color: warnColor, icon: Icons.vaccines_outlined) : Pill(t('Vaccines up to date'), color: okColor, icon: Icons.check_circle),
  ]);
}
