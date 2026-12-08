import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Which dashboard endpoint a role opens first.
String biPath(String role) => switch (role) {
      'teacher' => '/bi/teacher',
      'finance' || 'accounts' => '/bi/finance',
      'branch_admin' || 'principal' => '/bi/principal',
      _ => '/bi/executive',
    };

String pctText(Object? v) => v == null ? '-' : '$v%';

/// A labelled bar for a 0 to 100 value. Null shows a dash and an empty bar.
class RateRow extends StatelessWidget {
  const RateRow(this.label, this.value, {super.key, this.color = okColor, this.trailing});
  final String label;
  final num? value;
  final Color color;
  final String? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(label, overflow: TextOverflow.ellipsis)),
            const SizedBox(width: sp12),
            FigureText(trailing ?? pctText(value), style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
          const SizedBox(height: 4),
          ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: ((value ?? 0).clamp(0, 100)) / 100, minHeight: 8, color: color, backgroundColor: color.withValues(alpha: 0.12))),
        ]),
      );
}

Color rateColor(num? v) => v == null ? ink3 : (v >= 90 ? okColor : (v >= 75 ? warnColor : badColor));

/// A section's rows, or the sentence that says why it has none. A heading over a blank card, or over
/// nothing at all, leaves the reader wondering whether the school has no data or the screen is broken.
Widget _rowsPanel(List<Widget> rows) => rows.isEmpty
    ? Panel(children: [Text(t('Nothing was recorded in this period.'), style: const TextStyle(color: ink2))])
    : Panel(children: rows);

/// Read-only dashboards, one per role. Numbers come from the server as they are.
class BiScreen extends StatelessWidget {
  const BiScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) {
    final role = '${api.user?['role']}';
    final path = biPath(role);
    return Loader<Map>(
      load: () async => (await api.call('GET', path)) as Map,
      builder: (c, d, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: switch (path) {
          '/bi/executive' => _executive(d),
          '/bi/principal' => _principal(d),
          '/bi/teacher' => _teacher(d),
          _ => _finance(d),
        }),
      ),
    );
  }
}

List<Widget> _executive(Map d) {
  final today = (d['today'] as Map?) ?? {};
  final branches = ((d['by_branch'] as List?) ?? []).cast<Map>();
  // The month arrives as 2026-09: spelled here so no raw date string reaches the chart.
  final coll = ((d['collections_by_month'] as List?) ?? []).cast<Map>().map((m) => {...m, 'month': niceMonth('${m['month']}')}).toList();
  final maxC = coll.fold<num>(1, (a, x) => ((x['cents'] as num?) ?? 0) > a ? x['cents'] as num : a);
  final fc = (d['forecast'] as Map?) ?? {};
  return [
    // The three cards are the same height because StatTile reserves two lines of label in the
    // reader's own text size. Wrapping them in an IntrinsicHeight asked each tile for an intrinsic
    // height, and a tile cannot answer that: its label measures itself in a LayoutBuilder.
    StatRow(crossAxisAlignment: CrossAxisAlignment.start, tiles: [
      StatTile(pctText(today['attendance_rate']), t('Attendance today'), color: rateColor(today['attendance_rate'] as num?), flush: true),
      StatTile(money(today['collections_7d_cents'] as num?), t('Collected, 7 days')),
      StatTile(tf('{n} of {m}', {'n': '${today['bus_boarded_today'] ?? 0}', 'm': '${today['bus_riders'] ?? 0}'}), t('Bus boarded'), flush: true),
    ]),
    SectionTitle(t('Branches')),
    if (branches.isEmpty) Panel(children: [Text(t('Nothing was recorded in this period.'), style: const TextStyle(color: ink2))]),
    for (final b in branches)
      Panel(children: [
        Text('${b['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
        PhraseLine([countOf((b['students'] as num?) ?? 0, one: '{n} student', two: 'Two students', many: '{n} students'), countOf((b['staff'] as num?) ?? 0, one: '{n} staff member', two: 'Two staff members', many: '{n} staff members')], style: const TextStyle(color: ink2)),
        RateRow(t('Attendance, 30 days'), b['attendance_rate'] as num?, color: rateColor(b['attendance_rate'] as num?)),
        RateRow(t('Fees collected'), b['collection_rate'] as num?, color: rateColor(b['collection_rate'] as num?)),
      ]),
    SectionTitle(t('Collections by month')),
    if (coll.isEmpty) Panel(children: [Text(t('Nothing was recorded in this period.'), style: const TextStyle(color: ink2))]),
    if (coll.isNotEmpty) _rowsPanel([for (final m in coll) RateRow('${m['month']}', ((m['cents'] as num?) ?? 0) * 100 / maxC, trailing: money(m['cents'] as num?), color: infoColor)]),
    SectionTitle(t('Forecast')),
    Panel(children: [
      Text('${t('Students next year')}: ${fc['enrollment_next_year'] ?? '-'}'),
      Text('${t('Collections next month')}: ${money(fc['collections_next_month_cents'] as num?)}'),
      const SizedBox(height: 6),
      Text('${fc['method'] ?? ''}', style: const TextStyle(color: ink2, fontSize: 12)),
    ]),
  ];
}

List<Widget> _principal(Map d) {
  final classes = ((d['classes'] as List?) ?? []).cast<Map>();
  final subjects = ((d['subjects'] as List?) ?? []).cast<Map>();
  final work = ((d['teacher_workload'] as List?) ?? []).cast<Map>();
  return [
    SectionTitle(t('Attendance by class, 30 days')),
    _rowsPanel([for (final c in classes) RateRow('${gradeLabel('${c['grade_name']}')} ${c['name']} · ${countOf((c['students'] as num?) ?? 0, one: '{n} student', two: 'Two students', many: '{n} students')}', c['attendance_rate'] as num?, color: rateColor(c['attendance_rate'] as num?))]),
    SectionTitle(t('Average score by subject')),
    _rowsPanel([for (final s in subjects) RateRow('${s['subject']}', s['avg_percent'] as num?, color: rateColor((s['avg_percent'] as num?) == null ? null : (s['avg_percent'] as num) + 10))]),
    SectionTitle(t('Teacher workload')),
    if (work.isEmpty) _rowsPanel(const []),
    for (final w in work) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.insights_outlined, title: '${w['name']}', lines: [tf('{p} periods, {c} classes', {'p': '${w['periods_per_week']}', 'c': '${w['classes']}'})])),
  ];
}

List<Widget> _teacher(Map d) {
  final classes = ((d['classes'] as List?) ?? []).cast<Map>();
  final dist = ((d['grade_distribution'] as List?) ?? []).cast<Map>();
  final risk = ((d['at_risk'] as List?) ?? []).cast<Map>();
  final maxN = dist.fold<num>(1, (a, x) => ((x['students'] as num?) ?? 0) > a ? x['students'] as num : a);
  return [
    SectionTitle(t('My classes')),
    if (classes.isEmpty) _rowsPanel(const []),
    for (final c in classes)
      Panel(children: [
        Text('${gradeLabel('${c['grade_name']}')} ${c['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
        RateRow(t('Attendance, 30 days'), c['attendance_rate'] as num?, color: rateColor(c['attendance_rate'] as num?)),
        RateRow(t('Homework done'), c['homework_completion'] as num?, color: rateColor(c['homework_completion'] as num?)),
      ]),
    SectionTitle(t('Grade spread')),
    _rowsPanel([for (final b in dist) RateRow('${b['band']}', ((b['students'] as num?) ?? 0) * 100 / maxN, trailing: '${b['students']}', color: infoColor)]),
    SectionTitle(t('Students to check on')),
    if (risk.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No student is flagged right now.'))),
    for (final r in risk)
      Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
          icon: Icons.insights_outlined,
          tint: r['level'] == 'high' ? const Color(0xFFF1E0DC) : brandTint,
          iconColor: r['level'] == 'high' ? badColor : brandDark,
          title: '${r['full_name']}',
          lines: ['${r['class_name'] ?? ''}', ((r['reasons'] as List?) ?? []).join(', ')],
          trailing: Pill(t(r['level'] == 'high' ? 'High' : r['level'] == 'medium' ? 'Medium' : 'Low'), color: r['level'] == 'high' ? badColor : warnColor, icon: r['level'] == 'high' ? Icons.error_outline : Icons.warning_amber_rounded),
        )),
  ];
}

List<Widget> _finance(Map d) {
  // Same here: the month is spelled before it becomes a label.
  final months = ((d['months'] as List?) ?? []).cast<Map>().map((m) => {...m, 'month': niceMonth('${m['month']}')}).toList();
  final aging = ((d['aging_cents'] as List?) ?? []).cast<Map>();
  final maxB = months.fold<num>(1, (a, x) => ((x['billed_cents'] as num?) ?? 0) > a ? x['billed_cents'] as num : a);
  final maxA = aging.fold<num>(1, (a, x) => ((x['cents'] as num?) ?? 0) > a ? x['cents'] as num : a);
  return [
    SectionTitle(t('Billed and collected')),
    if (months.isEmpty) _rowsPanel(const []),
    for (final m in months)
      Panel(children: [
        Text('${m['month']}', style: const TextStyle(fontWeight: FontWeight.w800)),
        RateRow(t('Billed'), ((m['billed_cents'] as num?) ?? 0) * 100 / maxB, trailing: money(m['billed_cents'] as num?), color: infoColor),
        RateRow(t('Collected'), ((m['collected_cents'] as num?) ?? 0) * 100 / maxB, trailing: money(m['collected_cents'] as num?)),
      ]),
    SectionTitle(t('Unpaid by age')),
    _rowsPanel([for (final a in aging) RateRow('${a['bucket']}', ((a['cents'] as num?) ?? 0) * 100 / maxA, trailing: money(a['cents'] as num?), color: warnColor)]),
    SectionTitle(t('Forecast')),
    Panel(children: [Text('${t('Collections next month')}: ${money(((d['forecast'] as Map?) ?? {})['next_month_collections_cents'] as num?)}')]),
  ];
                                                                                               }
