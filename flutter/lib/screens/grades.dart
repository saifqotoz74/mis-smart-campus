import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'class_picker.dart';

const assessmentKinds = ['quiz', 'assignment', 'midterm', 'final', 'project'];

/// Returns an error text for a score field, or null when it is empty or valid.
String? scoreProblem(String raw, num max) {
  final s = raw.trim();
  if (s.isEmpty) return null;
  final v = num.tryParse(s);
  if (v == null) return t('Enter a number.');
  if (v < 0 || v > max) return tf('Between 0 and {max}', {'max': max});
  return null;
}

class GradesScreen extends StatefulWidget {
  const GradesScreen({super.key, required this.api});
  final Api api;
  @override
  State<GradesScreen> createState() => _GradesScreenState();
}

class _GradesScreenState extends State<GradesScreen> {
  Map? cls;
  int version = 0;

  bool get canWrite => const ['super_admin', 'branch_admin', 'teacher'].contains(widget.api.user?['role']);

  Future<void> create() async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => Padding(padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom), child: _NewAssessment(api: widget.api, cls: cls!)),
    );
    if (ok == true && mounted) {
      setState(() => version++);
      showMsg(context, t('Assessment created.'));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canWrite && cls != null ? primaryFab(t('New assessment'), icon: const Icon(Icons.add), onPressed: create) : null,
        body: Column(children: [
          // The class picker is the control for the list under it, exactly like a search field, so
          // it is pinned and it gets the strip's rule and gap.
          PinnedStrip(child: Padding(padding: const EdgeInsets.all(gutter), child: ClassPicker(api: widget.api, onPicked: (c) => setState(() => cls = c)))),
          Expanded(
            child: cls == null
                ? const SizedBox()
                : Loader<Map>(
                    reloadKey: '${cls!['id']}-$version',
                    load: () async => (await widget.api.call('GET', '/classes/${cls!['id']}/assessments')) as Map,
                    builder: (c, d, reload) {
                      final l = (d['assessments'] as List?) ?? [];
                      if (l.isEmpty) return EmptyBox(icon: Icons.fact_check_outlined, text: t('This class has no assessment yet.'), detail: t('An assessment you add appears here with its scores.'));
                      return RefreshIndicator(
                        onRefresh: reload,
                        child: ListView.separated(
                          padding: EdgeInsets.fromLTRB(gutter, bandGap, gutter, fabClearance(c)),
                          itemCount: l.length,
                          separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                          itemBuilder: (c, i) {
                            final a = l[i] as Map;
                            final enrolled = (cls!['enrolled'] ?? 0) as num;
                            final done = ((a['scored'] ?? 0) as num) >= enrolled && enrolled > 0;
                            return Rise(index: i < 8 ? i : 0, child: Material(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(rCard),
                              child: InkWell(
                                borderRadius: BorderRadius.circular(rCard),
                                onTap: () async {
                                  await Navigator.push(context, MaterialPageRoute(builder: (_) => ScoresScreen(api: widget.api, assessmentId: a['id'] as int, title: '${a['title']}')));
                                  if (mounted) setState(() => version++);
                                },
                                child: Container(
                                  padding: const EdgeInsets.all(16),
                                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                                  child: Row(children: [
                                    Expanded(
                                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                        Text('${a['title']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5)),
                                        const SizedBox(height: 2),
                                        PhraseLine(['${a['subject_name']}', t(_cap('${a['kind']}')), niceDay('${a['held_on']}')], style: const TextStyle(fontSize: 12, color: ink2)),
                                        const SizedBox(height: 6),
                                        Row(children: [
                                          // The pill now carries its words, so it needs a share of
                                          // the row rather than its full width: at 1.6 the bare count
                                          // plus "entered" overflowed the row by 96 pixels.
                                          Flexible(flex: 3, child: Pill('${tf('{n} of {m}', {'n': '${a['scored'] ?? 0}', 'm': '${cls!['enrolled']}'})} ${t('entered')}', color: done ? okColor : warnColor, icon: done ? Icons.check_circle : Icons.edit_note)),
                                          const SizedBox(width: 8),
                                          Expanded(flex: 2,
                                            child: PhraseLine(['${t('Max')} ${a['max_score']}', '${t('Weight')} ${a['weight']}'], style: const TextStyle(fontSize: 12, color: ink2)),
                                          ),
                                        ]),
                                      ]),
                                    ),
                                    const Icon(forwardChevron, color: ink3),
                                  ]),
                                ),
                              ),
                            ));
                          },
                        ),
                      );
                    },
                  ),
          ),
        ]),
      );
}

String _cap(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);

class ScoresScreen extends StatefulWidget {
  const ScoresScreen({super.key, required this.api, required this.assessmentId, required this.title});
  final Api api;
  final int assessmentId;
  final String title;
  @override
  State<ScoresScreen> createState() => _ScoresScreenState();
}

class _ScoresScreenState extends State<ScoresScreen> {
  Map? a;
  List roster = [];
  final ctl = <int, TextEditingController>{};
  final saved = <int, String>{};
  Object? err;
  bool loading = true, saving = false;

  num get max => (a!['max_score'] as num);
  bool get canWrite => const ['super_admin', 'branch_admin', 'teacher'].contains(widget.api.user?['role']);

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    for (final c in ctl.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> load() async {
    setState(() {
      loading = true;
      err = null;
    });
    try {
      final j = await widget.api.call('GET', '/assessments/${widget.assessmentId}') as Map;
      a = j['assessment'] as Map;
      roster = j['roster'] as List;
      for (final r in roster) {
        final id = r['student_id'] as int;
        final v = r['score'] == null ? '' : _fmt(r['score'] as num);
        saved[id] = v;
        (ctl[id] ??= TextEditingController()).text = v;
      }
      if (mounted) setState(() => loading = false);
    } catch (e) {
      if (mounted) {
        setState(() {
          err = e;
          loading = false;
        });
      }
    }
  }

  String _fmt(num v) => v == v.roundToDouble() ? '${v.toInt()}' : '$v';

  List<int> get changed => [for (final e in ctl.entries) if (e.value.text.trim().isNotEmpty && e.value.text.trim() != saved[e.key]) e.key];
  bool get hasProblem => ctl.values.any((c) => scoreProblem(c.text, max) != null);

  Future<void> save() async {
    final ids = changed;
    if (ids.isEmpty) return;
    setState(() => saving = true);
    try {
      for (var i = 0; i < ids.length; i += 100) {
        final part = ids.sublist(i, i + 100 > ids.length ? ids.length : i + 100);
        await widget.api.call('PUT', '/assessments/${widget.assessmentId}/scores', body: {
          'scores': [for (final id in part) {'student_id': id, 'score': num.parse(ctl[id]!.text.trim())}]
        });
      }
      for (final id in ids) {
        saved[id] = ctl[id]!.text.trim();
      }
      if (mounted) {
        setState(() => saving = false);
        showMsg(context, t('Scores saved.'));
      }
    } catch (e) {
      if (mounted) {
        setState(() => saving = false);
        showMsg(context, niceError(e), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: changed.isEmpty,
        onPopInvokedWithResult: (didPop, _) async {
          if (didPop) return;
          if (await confirm(context, 'Discard changes?', 'You have scores that are not saved yet.', ok: 'Discard') && context.mounted) Navigator.pop(context);
        },
        child: Scaffold(
          appBar: AppBar(title: Text(widget.title)),
          body: loading
              ? const Skeleton()
              : err != null
                  ? ErrorBox(denied: isForbidden(err), message: niceError(err!), onRetry: load)
                  : Column(children: [
                      Padding(
                        padding: const EdgeInsets.all(12),
                        child: Row(children: [
                          Expanded(child: PhraseLine(['${a!['subject_name']}', '${t('Max')} ${_fmt(max)}', '${t('Weight')} ${a!['weight']}'], style: const TextStyle(color: ink2))),
                        ]),
                      ),
                      Expanded(
                        child: roster.isEmpty
                            ? EmptyBox(icon: Icons.group_outlined, text: t('This class has no student enrolled yet.'), detail: t('Students appear here once they are enrolled in a class.'))
                            : ListView.separated(
                                padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, 90),
                                itemCount: roster.length,
                                separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                                itemBuilder: (c, i) {
                                  final r = roster[i] as Map;
                                  final id = r['student_id'] as int;
                                  final ct = ctl[id]!;
                                  final p = scoreProblem(ct.text, max);
                                  return Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                                    decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                                    child: Row(children: [
                                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${r['full_name']}', style: const TextStyle(fontWeight: FontWeight.w600)), Text('${r['student_no']}', style: const TextStyle(fontSize: 12, color: ink2))])),
                                      SizedBox(
                                        width: 110,
                                        child: TextField(
                                          controller: ct,
                                          enabled: canWrite,
                                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                          textAlign: TextAlign.center,
                                          style: const TextStyle(fontFamily: displayFont, fontSize: 19, fontWeight: FontWeight.w600),
                                          onChanged: (_) => setState(() {}),
                                          decoration: InputDecoration(isDense: true, suffixText: '/ ${_fmt(max)}', errorText: p, errorMaxLines: 2),
                                        ),
                                      ),
                                    ]),
                                  );
                                },
                              ),
                      ),
                      if (canWrite && changed.isNotEmpty)
                        SafeArea(
                          top: false,
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: PrimaryAction(
                              tf('Save {n} scores', {'n': changed.length}),
                              onPressed: saving || hasProblem ? null : save,
                              expand: true,
                              icon: saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.save_outlined),
                            ),
                          ),
                        ),
                    ]),
        ),
      );
}

class _NewAssessment extends StatefulWidget {
  const _NewAssessment({required this.api, required this.cls});
  final Api api;
  final Map cls;
  @override
  State<_NewAssessment> createState() => _NewAssessmentState();
}

class _NewAssessmentState extends State<_NewAssessment> {
  late Future<List<Map>> f = _load();
  List subjects = [];
  List terms = [];
  int? subject, term;
  String kind = 'quiz';
  DateTime on = DateTime.now();
  final title = TextEditingController();
  final max = TextEditingController(text: '10');
  final weight = TextEditingController(text: '10');
  String? err;
  bool busy = false;

  Future<List<Map>> _load() async {
    final s = await widget.api.call('GET', '/subjects');
    final y = await widget.api.call('GET', '/years');
    subjects = s['subjects'] as List;
    final yr = (y['years'] as List).where((x) => x['id'] == widget.cls['year_id']);
    terms = yr.isEmpty ? [] : (yr.first['terms'] as List);
    if (subjects.isNotEmpty) subject = subjects.first['id'] as int;
    if (terms.isNotEmpty) term = terms.last['id'] as int;
    return [];
  }

  Future<void> save() async {
    final m = num.tryParse(max.text.trim()), w = num.tryParse(weight.text.trim());
    if (title.text.trim().isEmpty) return setState(() => err = t('Write a title.'));
    if (subject == null || term == null) return setState(() => err = t('Pick a subject and a term.'));
    if (m == null || m <= 0 || m > 1000) return setState(() => err = t('Max score must be between 0 and 1000'));
    if (w == null || w <= 0 || w > 100) return setState(() => err = t('Weight must be between 0 and 100'));
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/classes/${widget.cls['id']}/assessments', body: {'subject_id': subject, 'term_id': term, 'title': title.text.trim(), 'kind': kind, 'max_score': m, 'weight': w, 'held_on': ymd(on)});
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
        future: f,
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) return const SizedBox(height: 200, child: Skeleton());
          if (s.hasError) return SizedBox(height: 220, child: ErrorBox(message: niceError(s.error!)));
          return SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
              Text(t('New assessment'), style: const TextStyle(fontFamily: displayFont, fontSize: 25, fontWeight: FontWeight.w600)),
              const SizedBox(height: gapCard),
              TextField(controller: title, maxLength: 80, decoration: InputDecoration(labelText: t('Title'))),
              Pick<int>(label: t('Subject'), value: subject, items: [for (final x in subjects) DropdownMenuItem(value: x['id'] as int, child: Text('${x['name']}'))], onChanged: (v) => setState(() => subject = v)),
              const SizedBox(height: gapCard),
              Pick<int>(label: t('Term'), value: term, items: [for (final x in terms) DropdownMenuItem(value: x['id'] as int, child: Text('${x['name']}'))], onChanged: (v) => setState(() => term = v)),
              const SizedBox(height: gapCard),
              Pick<String>(label: t('Type'), value: kind, items: [for (final k in assessmentKinds) DropdownMenuItem(value: k, child: Text(t(_cap(k))))], onChanged: (v) => setState(() => kind = v ?? 'quiz')),
              const SizedBox(height: gapCard),
              FieldPair(
                first: TextField(controller: max, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: t('Max score'))),
                second: TextField(controller: weight, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: t('Weight'))),
              ),
              const SizedBox(height: gapCard),
              OutlinedButton.icon(
                onPressed: () async {
                  final d = await showDatePicker(context: context, initialDate: on, firstDate: DateTime(2020), lastDate: DateTime.now().add(const Duration(days: 365)));
                  if (d != null) setState(() => on = d);
                },
                icon: const Icon(Icons.calendar_today_outlined, size: 18),
                label: Text(niceDay(ymd(on))),
              ),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
              const SizedBox(height: gapCard),
              FilledButton(onPressed: busy ? null : save, child: busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(t('Save'))),
            ]),
          );
        },
      );
}
