import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'class_picker.dart';

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/// Groups slots by weekday (0 = Sunday), each day sorted by period.
Map<int, List<Map>> byDay(List slots) {
  final m = <int, List<Map>>{};
  for (final s in slots) {
    (m[(s['weekday'] as num).toInt()] ??= []).add(s as Map);
  }
  for (final l in m.values) {
    l.sort((a, b) => (a['period'] as num).compareTo(b['period'] as num));
  }
  return m;
}

class TimetableScreen extends StatefulWidget {
  const TimetableScreen({super.key, required this.api});
  final Api api;
  @override
  State<TimetableScreen> createState() => _TimetableScreenState();
}

class _TimetableScreenState extends State<TimetableScreen> {
  bool mine = false;
  Map? cls;
  bool get isTeacher => widget.api.user?['role'] == 'teacher';

  @override
  void initState() {
    super.initState();
    mine = isTeacher;
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        if (isTeacher)
          Padding(
            padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 0),
            child: SegmentedButton<bool>(
              segments: [ButtonSegment(value: true, label: Text(t('My schedule')), icon: const Icon(Icons.person_outline)), ButtonSegment(value: false, label: Text(t('By class')), icon: const Icon(Icons.groups_outlined))],
              selected: {mine},
              onSelectionChanged: (v) => setState(() => mine = v.first),
            ),
          ),
        if (!mine) Padding(padding: const EdgeInsets.all(gutter), child: ClassPicker(api: widget.api, onPicked: (c) => setState(() => cls = c))),
        Expanded(
          child: mine
              ? Loader<Map>(load: () async => (await widget.api.call('GET', '/my/timetable')) as Map, builder: (c, d, r) => _Week(slots: (d['slots'] as List?) ?? [], showClass: true, onRefresh: r))
              : cls == null
                  ? const SizedBox()
                  : Loader<Map>(reloadKey: cls!['id'], load: () async => (await widget.api.call('GET', '/classes/${cls!['id']}/timetable')) as Map, builder: (c, d, r) => _Week(slots: (d['slots'] as List?) ?? [], showClass: false, onRefresh: r)),
        ),
      ]);
}

class _Week extends StatelessWidget {
  const _Week({required this.slots, required this.showClass, required this.onRefresh});
  final List slots;
  final bool showClass;
  final Future<void> Function() onRefresh;
  @override
  Widget build(BuildContext context) {
    if (slots.isEmpty) return EmptyBox(icon: Icons.calendar_month_outlined, text: t('No timetable has been set for this week.'), detail: t('The timetable appears here once the school sets it for this week.'));
    final days = byDay(slots);
    final today = DateTime.now().weekday % 7;
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, navBarClearance), children: [
        for (final d in (days.keys.toList()..sort())) ...[
          SectionTitle(t(weekdays[d]), trailing: d == today ? Pill(t('Today'), color: brand, icon: Icons.today) : null),
          Rise(index: d, child: Panel(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6), children: [
            for (final s in days[d]!)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  CircleAvatar(radius: 20, backgroundColor: d == today ? brand : brandTint, child: Text('${s['period']}', style: TextStyle(color: d == today ? Colors.white : brandDark, fontFamily: displayFont, fontWeight: FontWeight.w700))),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${s['subject_name']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
                      PhraseLine([if (showClass) '${gradeLabel('${s['grade_name'] ?? ''}')} ${s['class_name'] ?? ''}'.trim(), if (!showClass && s['teacher_name'] != null) '${s['teacher_name']}', if ('${s['room'] ?? ''}'.isNotEmpty) '${t('Room')} ${s['room']}'], style: const TextStyle(fontSize: 13, color: ink2)),
                    ]),
                  ),
                ]),
              ),
          ])),
        ],
      ]),
    );
  }
}
