import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'class_picker.dart';

const attStatuses = ['present', 'absent', 'late', 'excused'];

/// Pure state of one day's marking, so it can be tested without a screen.
class AttendanceDraft {
  AttendanceDraft(List roster) {
    for (final r in roster) {
      rows.add(r as Map);
      final s = r['status'] as String?;
      saved[r['student_id'] as int] = s;
      current[r['student_id'] as int] = s;
    }
  }
  final List<Map> rows = [];
  final Map<int, String?> saved = {};
  final Map<int, String?> current = {};

  void set(int id, String? s) => current[id] = s;
  void markAllPresent() {
    for (final id in current.keys) {
      current[id] = 'present';
    }
  }

  Set<int> get dirty => {for (final e in current.entries) if (e.value != null && e.value != saved[e.key]) e.key};
  int get unmarked => current.values.where((v) => v == null).length;
  int count(String s) => current.values.where((v) => v == s).length;

  /// Server accepts 1 to 100 marks per call. Only changed rows are sent.
  List<List<Map<String, Object>>> batches() {
    final marks = [for (final id in dirty) {'student_id': id, 'status': current[id]!}];
    return [for (var i = 0; i < marks.length; i += 100) marks.sublist(i, i + 100 > marks.length ? marks.length : i + 100)];
  }

  void commit() => saved..clear()..addAll(current);
}

class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key, required this.api});
  final Api api;
  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  Map? cls;
  DateTime day = DateTime.now();
  AttendanceDraft? draft;
  bool loading = false, saving = false;
  String? error;
  int token = 0;

  Future<bool> _leave() async => draft == null || draft!.dirty.isEmpty || await confirm(context, 'Discard changes?', 'You have marks that are not saved yet.', ok: 'Discard');

  Future<void> loadRoster() async {
    if (cls == null) return;
    final my = ++token;
    setState(() {
      loading = true;
      error = null;
      draft = null;
    });
    try {
      final j = await widget.api.call('GET', '/classes/${cls!['id']}/attendance?day=${ymd(day)}');
      if (my != token || !mounted) return;
      setState(() {
        draft = AttendanceDraft(j['roster'] as List);
        loading = false;
      });
    } catch (e) {
      if (my != token || !mounted) return;
      setState(() {
        error = niceError(e);
        loading = false;
      });
    }
  }

  Future<void> pickClass(Map c) async {
    if (cls != null && cls!['id'] != c['id'] && !await _leave()) {
      setState(() {});
      return;
    }
    cls = c;
    loadRoster();
  }

  Future<void> moveDay(int by) async {
    final n = day.add(Duration(days: by));
    if (n.isAfter(DateTime.now())) return;
    if (!await _leave()) return;
    setState(() => day = n);
    loadRoster();
  }

  Future<void> chooseDay() async {
    final d = await showDatePicker(context: context, initialDate: day, firstDate: DateTime.now().subtract(const Duration(days: 365)), lastDate: DateTime.now());
    if (d == null || !await _leave()) return;
    setState(() => day = d);
    loadRoster();
  }

  Future<void> save() async {
    final d = draft!;
    final batches = d.batches();
    if (batches.isEmpty) return;
    setState(() => saving = true);
    try {
      var alerts = 0;
      for (final b in batches) {
        final j = await widget.api.call('PUT', '/classes/${cls!['id']}/attendance', body: {'day': ymd(day), 'marks': b});
        alerts += ((j['alerts'] ?? 0) as num).toInt();
      }
      d.commit();
      if (mounted) {
        setState(() => saving = false);
        showMsg(context, alerts > 0 ? tf('Saved. {n} parents were told.', {'n': alerts}) : t('Attendance saved.'));
      }
    } catch (e) {
      if (mounted) {
        setState(() => saving = false);
        showMsg(context, niceError(e), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = draft;
    final today = ymd(day) == ymd(DateTime.now());
    final rtl = Directionality.of(context) == TextDirection.rtl;
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 4),
        child: Column(children: [
          ClassPicker(api: widget.api, onPicked: pickClass),
          const SizedBox(height: 8),
          Row(children: [
            IconButton(tooltip: t('Previous day'), onPressed: () => moveDay(-1), icon: Icon(rtl ? Icons.chevron_right : Icons.chevron_left)),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: chooseDay,
                icon: const Icon(Icons.calendar_today_outlined, size: 18),
                label: Text('${ymd(day)}${today ? '  (${t('Today')})' : ''}'),
              ),
            ),
            IconButton(tooltip: t('Next day'), onPressed: today ? null : () => moveDay(1), icon: Icon(rtl ? Icons.chevron_left : Icons.chevron_right)),
          ]),
        ]),
      ),
      if (d != null)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: gutter - 4),
          child: Row(children: [
            StatTile('${d.count('present')}', t('Present'), color: okColor),
            StatTile('${d.count('absent')}', t('Absent'), color: badColor),
            StatTile('${d.count('late')}', t('Late'), color: warnColor),
            StatTile('${d.unmarked}', t('Not marked')),
          ]),
        ),
      if (d != null && d.rows.isNotEmpty)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(onPressed: () => setState(d.markAllPresent), icon: const Icon(Icons.done_all), label: Text(t('Mark all present'))),
        ),
      Expanded(
        child: loading
            ? const Skeleton()
            : error != null
                ? ErrorBox(message: error!, onRetry: loadRoster)
                : d == null
                    ? const SizedBox()
                    : d.rows.isEmpty
                        ? EmptyBox(icon: Icons.group_outlined, text: t('No students in this class.'))
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, 90),
                            itemCount: d.rows.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 8),
                            itemBuilder: (c, i) => Rise(index: i < 8 ? i : 0, child: _Row(row: d.rows[i], value: d.current[d.rows[i]['student_id']], dirty: d.dirty.contains(d.rows[i]['student_id']), onSet: (s) => setState(() => d.set(d.rows[i]['student_id'] as int, s)))),
                          ),
      ),
      if (d != null && d.dirty.isNotEmpty)
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: SizedBox(
              width: double.infinity,
              height: 52,
              child: FilledButton.icon(
                onPressed: saving ? null : save,
                icon: saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.save_outlined),
                label: Text(tf('Save {n} changes', {'n': d.dirty.length})),
              ),
            ),
          ),
        ),
    ]);
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.row, required this.value, required this.dirty, required this.onSet});
  final Map row;
  final String? value;
  final bool dirty;
  final void Function(String?) onSet;

  static const _meta = {
    'present': (Icons.check_circle_outline, okColor),
    'absent': (Icons.cancel_outlined, badColor),
    'late': (Icons.schedule, warnColor),
    'excused': (Icons.event_available_outlined, infoColor),
  };

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: dirty ? brand : lineColor, width: dirty ? 1.5 : 1)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${row['full_name']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
          Text('${row['student_no']}', style: const TextStyle(fontSize: 13, color: ink2)),
          const SizedBox(height: 12),
          Row(children: [
            for (final s in attStatuses)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: Semantics(
                    button: true,
                    selected: value == s,
                    label: '${row['full_name']}: ${t(_cap(s))}',
                    child: InkWell(
                      borderRadius: BorderRadius.circular(rButton),
                      onTap: () => onSet(value == s ? null : s),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 48),
                        decoration: BoxDecoration(
                          color: value == s ? _meta[s]!.$2 : Colors.transparent,
                          borderRadius: BorderRadius.circular(rButton),
                          border: Border.all(color: value == s ? _meta[s]!.$2 : lineColor, width: 1.5),
                        ),
                        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Icon(value == s ? Icons.check : _meta[s]!.$1, size: 18, color: value == s ? Colors.white : _meta[s]!.$2),
                          Text(t(_cap(s)), style: TextStyle(fontSize: 12, color: value == s ? Colors.white : ink)),
                        ]),
                      ),
                    ),
                  ),
                ),
              ),
          ]),
        ]),
      );
}

String _cap(String s) => s[0].toUpperCase() + s.substring(1);
