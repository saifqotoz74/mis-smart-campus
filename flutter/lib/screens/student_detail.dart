import 'dart:ui' show FontFeature;
import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

const _writeRoles = ['super_admin', 'branch_admin', 'teacher'];

class StudentDetailScreen extends StatelessWidget {
  const StudentDetailScreen({super.key, required this.api, required this.id, this.name});
  final Api api;
  final int id;
  final String? name;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(name ?? t('Students'))),
        body: Loader<Map>(
          load: () async => (await api.call('GET', '/students/$id')) as Map,
          builder: (c, d, reload) {
            final s = d['student'] as Map;
            final att = (d['attendance_30d'] as Map?) ?? {};
            final fees = d['fees'] as Map?;
            final guardians = (d['guardians'] as List?) ?? [];
            final enr = (d['enrollments'] as List?) ?? [];
            final active = s['status'] == 'active';
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Panel(children: [
                  Row(children: [
                    CircleAvatar(radius: 28, backgroundColor: brandTint, child: Text(_initial('${s['full_name']}'), style: const TextStyle(color: brandDark, fontSize: 22, fontWeight: FontWeight.w700))),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${s['full_name']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                        const SizedBox(height: 4),
                        PhraseLine(['${s['student_no']}', s['grade_name'] != null ? '${gradeLabel('${s['grade_name']}')} ${s['class_name']}' : t('no class')], style: const TextStyle(color: ink2)),
                        const SizedBox(height: 8),
                        Pill(t('${s['status']}'.isEmpty ? 'active' : '${s['status']}'), color: active ? okColor : warnColor, icon: active ? Icons.check_circle : Icons.info_outline),
                      ]),
                    ),
                  ]),
                ]),
                SectionTitle(t('Last 30 days')),
                StatRow(tiles: [
                  StatTile('${att['present'] ?? 0}', t('Present'), color: okColor),
                  StatTile('${att['absent'] ?? 0}', t('Absent'), color: badColor),
                  StatTile('${att['late'] ?? 0}', t('Late'), color: warnColor),
                  StatTile('${att['excused'] ?? 0}', t('Excused')),
                ]),
                SectionTitle(t('Guardians')),
                Panel(children: [
                  if (guardians.isEmpty) Text(t('No guardians.'), style: const TextStyle(color: ink2)),
                  for (final g in guardians)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${g['full_name']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        PhraseLine([for (final e in [g['relation'], g['phone'], g['email']]) if (e != null && '$e'.isNotEmpty) '$e'], style: const TextStyle(color: ink2)),
                      ]),
                    ),
                ]),
                if (fees != null && fees['billed'] != null) ...[
                  SectionTitle(t('Fees')),
                  StatRow(tiles: [
                    StatTile(money(fees['billed']), t('Billed')),
                    StatTile(money(fees['paid']), t('Paid'), color: okColor),
                    StatTile(money((fees['billed'] as num) - (fees['paid'] as num)), t('Balance due'), color: (fees['billed'] as num) > (fees['paid'] as num) ? badColor : null),
                  ]),
                ],
                SectionTitle(t('Report card')),
                ReportCard(api: api, studentId: id),
                SectionTitle(t('Behaviour')),
                BehaviourList(api: api, studentId: id),
                SectionTitle(t('Enrollment history')),
                Panel(children: [
                  if (enr.isEmpty) Text(t('No enrollments yet.'), style: const TextStyle(color: ink2)),
                  for (final e in enr) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: PhraseLine(['${e['year_name']}', '${e['class_name']}'])),
                ]),
                const SizedBox(height: 24),
              ]),
            );
          },
        ),
      );
}

String _initial(String n) => n.trim().isEmpty ? '?' : String.fromCharCode(n.trim().runes.first);

class ReportCard extends StatefulWidget {
  const ReportCard({super.key, required this.api, required this.studentId});
  final Api api;
  final int studentId;
  @override
  State<ReportCard> createState() => _ReportCardState();
}

class _ReportCardState extends State<ReportCard> {
  int? termId;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: double.infinity,
        child: Loader<Map>(
          reloadKey: termId,
          load: () async => (await widget.api.call('GET', '/students/${widget.studentId}/report${termId == null ? '' : '?term_id=$termId'}')) as Map,
          builder: (c, d, _) {
            final rep = d['report'] as Map?;
            final terms = (d['terms'] as List?) ?? [];
            if (rep == null) return Panel(children: [Text(t('No grade has been recorded yet.'), style: const TextStyle(color: ink2))]);
            final subjects = (rep['subjects'] as List?) ?? [];
            final term = d['term'] as Map?;
            return Panel(children: [
              if (terms.length > 1)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Pick<int>(
                    label: t('Term'),
                    value: term?['id'] as int?,
                    items: [for (final x in terms) DropdownMenuItem(value: x['id'] as int, child: Text('${x['name']}'))],
                    onChanged: (v) => setState(() => termId = v),
                  ),
                ),
              Row(children: [
                Expanded(child: _kv(t('Overall'), rep['overall'] == null ? '-' : '${rep['overall']}%  ${rep['letter'] ?? ''}')),
                Expanded(child: _kv(t('GPA'), '${rep['gpa'] ?? '-'}')),
                Expanded(child: _kv(t('Rank'), rep['class_rank'] == null ? '-' : tf('{n} of {m}', {'n': '${rep['class_rank']}', 'm': '${rep['ranked_of']}'}))),
              ]),
              const Divider(height: 24),
              if (subjects.isEmpty) Text(t('No grade has been recorded yet.'), style: const TextStyle(color: ink2)),
              for (final x in subjects) _subject(x as Map),
            ]);
          },
        ),
      );

  Widget _kv(String k, String v) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(k, style: const TextStyle(fontSize: 13, color: ink2)),
        Text(v, style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontWeight: FontWeight.w600, fontSize: 19)),
      ]);

  Widget _subject(Map x) {
    final pct = ((x['percent'] as num?) ?? 0).toDouble();
    final color = pct >= 85 ? okColor : (pct >= 60 ? infoColor : badColor);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('${x['subject_name']}', style: const TextStyle(fontWeight: FontWeight.w600))),
          const SizedBox(width: sp12),
          FigureText('$pct%  ${x['letter'] ?? ''}', style: TextStyle(color: color, fontWeight: FontWeight.w700, fontFeatures: const [FontFeature.tabularFigures()])),
        ]),
        const SizedBox(height: 6),
        ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (pct / 100).clamp(0, 1), minHeight: 8, color: color, backgroundColor: lineColor)),
        if (x['class_average'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${t('Class average')}: ${x['class_average']}%', style: const TextStyle(fontSize: 12, color: ink2))),
      ]),
    );
  }
}

class BehaviourList extends StatefulWidget {
  const BehaviourList({super.key, required this.api, required this.studentId});
  final Api api;
  final int studentId;
  @override
  State<BehaviourList> createState() => _BehaviourListState();
}

class _BehaviourListState extends State<BehaviourList> {
  int version = 0;
  bool get canWrite => _writeRoles.contains(widget.api.user?['role']);

  (IconData, Color, String) _style(String kind) => switch (kind) {
        'praise' => (Icons.thumb_up_alt_outlined, okColor, t('Praise')),
        'concern' => (Icons.flag_outlined, warnColor, t('Concern')),
        _ => (Icons.warning_amber_rounded, badColor, t('Incident')),
      };

  Future<void> add() async {
    final done = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => Padding(padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom), child: _AddNote(api: widget.api, studentId: widget.studentId)),
    );
    if (done == true && mounted) {
      setState(() => version++);
      showMsg(context, t('Note saved.'));
    }
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        width: double.infinity,
        child: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/students/${widget.studentId}/behaviour')) as Map,
          builder: (c, d, _) {
            final notes = (d['notes'] as List?) ?? [];
            return Panel(children: [
              Row(children: [
                Expanded(child: Text('${t('Points')}: ${d['total_points'] ?? 0}', style: const TextStyle(fontWeight: FontWeight.w700))),
                if (canWrite) TextButton.icon(onPressed: add, icon: const Icon(Icons.add), label: Text(t('Add note'))),
              ]),
              if (notes.isEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(t('No notes yet.'), style: const TextStyle(color: ink2))),
              for (final n in notes.take(20))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(_style('${n['kind']}').$1, color: _style('${n['kind']}').$2),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${n['title']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        PhraseLine([_style('${n['kind']}').$3, '${n['points']}', niceDay('${n['happened_on']}'), if (n['by_name'] != null) '${n['by_name']}'], style: const TextStyle(fontSize: 12, color: ink2)),
                        if ('${n['details'] ?? ''}'.isNotEmpty) Text('${n['details']}'),
                      ]),
                    ),
                  ]),
                ),
            ]);
          },
        ),
      );
}

class _AddNote extends StatefulWidget {
  const _AddNote({required this.api, required this.studentId});
  final Api api;
  final int studentId;
  @override
  State<_AddNote> createState() => _AddNoteState();
}

class _AddNoteState extends State<_AddNote> {
  String kind = 'praise';
  final title = TextEditingController();
  final details = TextEditingController();
  bool visible = true, busy = false;
  String? err;

  Future<void> save() async {
    if (title.text.trim().isEmpty) {
      setState(() => err = t('Write a short title for the note.'));
      return;
    }
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/students/${widget.studentId}/behaviour', body: {'kind': kind, 'title': title.text.trim(), 'details': details.text.trim(), 'visible_to_parent': visible});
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
          Text(t('Add note'), style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
          const SizedBox(height: gapCard),
          SegmentedButton<String>(
            segments: [
              ButtonSegment(value: 'praise', label: Text(t('Praise')), icon: const Icon(Icons.thumb_up_alt_outlined)),
              ButtonSegment(value: 'concern', label: Text(t('Concern')), icon: const Icon(Icons.flag_outlined)),
              ButtonSegment(value: 'incident', label: Text(t('Incident')), icon: const Icon(Icons.warning_amber_rounded)),
            ],
            selected: {kind},
            onSelectionChanged: (v) => setState(() => kind = v.first),
          ),
          const SizedBox(height: gapCard),
          TextField(controller: title, maxLength: 120, decoration: InputDecoration(labelText: t('Title'))),
          TextField(controller: details, maxLines: 3, maxLength: 1000, decoration: InputDecoration(labelText: t('Details'))),
          SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(t('Visible to parent')), value: visible, onChanged: (v) => setState(() => visible = v)),
          if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: InlineError(err!)),
          FilledButton(onPressed: busy ? null : save, child: busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(t('Save'))),
        ]),
      );
}
