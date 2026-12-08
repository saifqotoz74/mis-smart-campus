import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'export_screen.dart';
import 'cafeteria.dart' show askLimit;
import 'fees.dart' show invState;
import 'timetable.dart' show byDay, weekdays;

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
              SectionTitle(t('Grades')),
              _Report(api: widget.api, id: id, rev: version),
              SectionTitle(t('Fees'), trailing: Pill('${t('Balance due')}: ${money(bal)}', color: bal > 0 ? badColor : okColor, maxLines: 3)),
              if (inv.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No invoices.'))),
              for (final x in inv)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          PhraseLine(invoiceParts('${x['description']}'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
                          Wrap(spacing: 10, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                            MetaLine(t('Due'), niceDay('${x['due_on']}'), valueStyle: const TextStyle(fontSize: 13)),
                            MetaLine(t('Balance due'), money(x['balance_cents'] as num?), valueStyle: const TextStyle(color: ink2, fontSize: 13)),
                          ]),
                        ]),
                      ),
                      const SizedBox(width: sp12),
                      Pill(t(invState('${x['state']}').$1), color: invState('${x['state']}').$2, icon: invState('${x['state']}').$3),
                    ]),
                  ),
                    // A family that has paid can print the paper for it: the same receipt the office prints.
                    for (final p in ((x['payments'] as List?) ?? []).cast<Map>())
                      Container(
                        key: const ValueKey('payment-card'),
                        margin: const EdgeInsets.only(top: 8),
                        padding: const EdgeInsetsDirectional.fromSTEB(14, 6, 8, 6),
                        decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                        child: Row(children: [
                          const Icon(Icons.receipt_long_outlined, size: 18, color: okColor),
                          const SizedBox(width: sp12),
                          Expanded(child: PhraseLine([niceDay('${p['paid_on']}'), money(p['amount_cents'] as num?)], style: const TextStyle(color: ink2, fontSize: 13))),
                          TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ExportView(api: widget.api, path: '/my/receipts/${p['id']}', title: 'Receipt'))), child: Text(t('Receipt'))),
                        ]),
                      ),
                  ]),
                ),
              SectionTitle(t('Cafeteria wallet')),
              _Section(api: widget.api, path: '/my/wallet', id: id, rev: walletRev, show: (k) => _wallet(k, onLimit: widget.api.user?['role'] == 'parent' ? () => setLimit(id, k) : null)),
              SectionTitle(t('School bus')),
              _Section(api: widget.api, path: '/my/transport', id: id, show: _bus),
              SectionTitle(t('Timetable')),
              _Week(api: widget.api, classId: (cur['class_id'] as num?)?.toInt()),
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

/// The child's report card for the term that has just ended: the average, the letter, the rank
/// inside the class and one row per subject. The API has always answered this for a parent; the
/// family page never asked, so a parent could see the fees but not the marks.
class _Report extends StatelessWidget {
  const _Report({required this.api, required this.id, this.rev = 0});
  final Api api;
  final int id;
  final int rev;
  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
        key: ValueKey('report-$id-$rev'),
        future: api.call('GET', '/students/$id/report'),
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) return const Skeleton();
          if (s.hasError) return Panel(children: [Text(niceError(s.error!), style: const TextStyle(color: badColor))]);
          final m = (s.data as Map?) ?? {};
          final rep = m['report'] as Map?;
          final term = (m['term'] as Map?) ?? {};
          if (rep == null || (rep['overall'] as num?) == null) {
            return Panel(children: [
              Text(t('No marks yet for this term.')),
              const SizedBox(height: 4),
              Text(t('The report card appears here once the teachers enter marks.'), style: const TextStyle(color: ink2)),
            ]);
          }
          final subs = ((rep['subjects'] as List?) ?? []).cast<Map>();
          final rank = rep['class_rank'] as num?;
          final of = rep['ranked_of'] as num?;
          return Panel(children: [
            Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${rep['overall']}%', style: const TextStyle(fontSize: 25, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()])),
                  PhraseLine([t('Overall'), '${t('Term')} ${term['name'] ?? ''}'], style: const TextStyle(color: ink2)),
                ]),
              ),
              if ('${rep['letter'] ?? ''}'.isNotEmpty) Pill('${rep['letter']}', color: brand),
            ]),
            // "2 / 8" reads as 8 of 2 in Arabic: the spaces make the slash its own run, so the two
            // numbers land in reading order the wrong way round. The app's own phrasing avoids it.
            if (rank != null && of != null && of > 0) MetaLine(t('Class rank'), tf('{n} of {m}', {'n': '$rank', 'm': '$of'})),
            for (final x in subs)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(children: [
                  Expanded(child: Text('${x['subject_name']}', overflow: TextOverflow.ellipsis)),
                  const SizedBox(width: sp12),
                  Text('${x['percent']}%', style: const TextStyle(fontFeatures: [FontFeature.tabularFigures()])),
                  const SizedBox(width: sp12),
                  Pill('${x['letter']}', color: brand),
                ]),
              ),
          ]);
        },
      );
}

/// The child's own week: the same class timetable the staff screen shows, read for the class the
/// child is in. Before this, a student or a parent had no way to see a single lesson.
class _Week extends StatelessWidget {
  const _Week({required this.api, required this.classId});
  final Api api;
  final int? classId;
  @override
  Widget build(BuildContext context) {
    final id = classId;
    if (id == null) {
      return Panel(children: [Text(t('No class yet')), const SizedBox(height: 4), Text(t('The timetable appears here once the school puts the child in a class.'), style: const TextStyle(color: ink2))]);
    }
    return FutureBuilder<dynamic>(
      key: ValueKey('week-$id'),
      future: api.call('GET', '/classes/$id/timetable'),
      builder: (c, s) {
        if (s.connectionState != ConnectionState.done) return const Skeleton();
        if (s.hasError) return Panel(children: [Text(niceError(s.error!), style: const TextStyle(color: badColor))]);
        final slots = (((s.data as Map?) ?? {})['slots'] as List?) ?? const [];
        if (slots.isEmpty) return Panel(children: [Text(t('No timetable has been set for this week.'))]);
        final days = byDay(slots);
        return Panel(children: [
          for (final d in (days.keys.toList()..sort())) ...[
            Text(t(weekdays[d]), style: const TextStyle(fontWeight: FontWeight.w700)),
            for (final x in days[d]!)
              Padding(
                padding: const EdgeInsets.only(top: 4, bottom: 4),
                child: PhraseLine(['${t('Period')} ${x['period']}', '${x['subject_name']}', if ('${x['teacher_name'] ?? ''}'.isNotEmpty) '${x['teacher_name']}']),
              ),
          ],
        ]);
      },
    );
  }
}
