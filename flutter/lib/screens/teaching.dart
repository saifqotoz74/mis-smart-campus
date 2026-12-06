import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'homework.dart';

/// Teaching: what waits to be marked, and weekly lesson plans.
/// Homework opens the marking screen. Written quiz answers are marked on the website.
bool isReviewer(String? role) => role == 'super_admin' || role == 'branch_admin' || role == 'principal';

/// Error text for a lesson plan form, or null when fine.
String? planProblem(int? cls, int? subject, String week, String topic) {
  if (cls == null || subject == null) return t('Pick a class and a subject.');
  if (DateTime.tryParse(week.trim()) == null || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(week.trim())) return t('Enter a date like 2026-12-15.');
  if (topic.trim().isEmpty) return t('Write the topic.');
  return null;
}

class TeachingScreen extends StatelessWidget {
  const TeachingScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Column(children: [
          TabBand(child: TabBar(tabs: [Tab(text: t('To mark')), Tab(text: t('Lesson plans'))])),
          Expanded(child: TabBarView(children: [_Queue(api: api), _Plans(api: api)])),
        ]),
      );
}

class _Queue extends StatefulWidget {
  const _Queue({required this.api});
  final Api api;
  @override
  State<_Queue> createState() => _QueueState();
}

class _QueueState extends State<_Queue> {
  int v = 0;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: v,
        load: () async => (await widget.api.call('GET', '/teacher/queue')) as Map,
        builder: (c, d, reload) {
          final hw = ((d['homework'] as List?) ?? []).cast<Map>();
          final wr = ((d['written'] as List?) ?? []).cast<Map>();
          final total = (d['total'] as num?) ?? 0;
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
              Text(total > 0 ? tf('{n} waiting to be marked.', {'n': '$total'}) : t('Nothing waiting. All marked.'), style: const TextStyle(fontWeight: FontWeight.w700)),
              SectionTitle(tf('Homework hand-ins ({n})', {'n': '${hw.length}'})),
              for (final x in hw)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.cast_for_education_outlined,
                    title: '${x['full_name']}',
                    lines: [[x['title'], x['class_name'], x['subject_name'], if (x['late'] == 1 || x['late'] == true) t('late')].where((e) => e != null && '$e'.isNotEmpty).join(' · ')],
                    trailing: const Icon(forwardChevron, color: ink3),
                    onTap: () async {
                      await Navigator.push(c, MaterialPageRoute(builder: (_) => SubmissionsScreen(api: widget.api, id: x['homework_id'] as int, title: '${x['title']}')));
                      if (mounted) setState(() => v++);
                    },
                  )),
              SectionTitle(tf('Written quiz answers ({n})', {'n': '${wr.length}'})),
              if (wr.isNotEmpty) Text(t('Mark these on the website.'), style: const TextStyle(color: ink2, fontSize: 13)),
              for (final x in wr) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.edit_note, tint: infoTint, iconColor: infoColor, title: '${x['full_name']}', lines: [[x['title'], x['course_title'], x['class_name']].where((e) => e != null && '$e'.isNotEmpty).join(' · ')])),
            ]),
          );
        },
      );
}

class _Plans extends StatefulWidget {
  const _Plans({required this.api});
  final Api api;
  @override
  State<_Plans> createState() => _PlansState();
}

class _PlansState extends State<_Plans> {
  int v = 0;
  String? err;

  Future<void> run(Future<dynamic> Function() f, String done) async {
    try {
      await f();
      if (mounted) {
        showMsg(context, t(done));
        setState(() {
          err = null;
          v++;
        });
      }
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> edit([Map? p]) async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => PlanForm(api: widget.api, plan: p)));
    if (ok == true && mounted) setState(() => v++);
  }

  Future<void> submit(Map p) async {
    if (!await confirm(context, 'Send this plan for review?', '${p['topic']}', ok: 'Submit')) return;
    await run(() => widget.api.call('POST', '/lesson-plans/${p['id']}/submit', body: {}), 'Sent for review.');
  }

  Future<void> delete(Map p) async {
    if (!await confirm(context, 'Delete this plan?', '${p['topic']}', ok: 'Delete')) return;
    await run(() => widget.api.call('DELETE', '/lesson-plans/${p['id']}'), 'Deleted.');
  }

  Future<void> approve(Map p) async {
    if (!await confirm(context, 'Approve this plan?', '${p['topic']} · ${p['teacher_name'] ?? ''}', ok: 'Approve')) return;
    await run(() => widget.api.call('POST', '/lesson-plans/${p['id']}/review', body: {'decision': 'approved'}), 'Approved.');
  }

  Future<void> giveBack(Map p) async {
    final note = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(t('Return the plan')),
        content: TextField(controller: note, decoration: InputDecoration(labelText: t('What should change?'))),
        actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, note.text.trim().isNotEmpty), child: Text(t('Return')))],
      ),
    );
    final text = note.text.trim();
    note.dispose();
    if (ok != true) return setState(() => err = t('Say what should change.'));
    await run(() => widget.api.call('POST', '/lesson-plans/${p['id']}/review', body: {'decision': 'returned', 'note': text}), 'Returned.');
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.api.user?['role'] as String?;
    final teacher = role == 'teacher', rev = isReviewer(role);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: teacher ? FloatingActionButton.extended(backgroundColor: brand, foregroundColor: Colors.white, onPressed: () => edit(), icon: const Icon(Icons.add), label: Text(t('New lesson plan'))) : null,
      body: Loader<Map>(
        reloadKey: v,
        load: () async => (await widget.api.call('GET', '/lesson-plans')) as Map,
        builder: (c, d, reload) {
          final l = ((d['plans'] as List?) ?? []).cast<Map>();
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, navBarClearance), children: [
              if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: InlineError(err!)),
              if (l.isEmpty) Padding(padding: const EdgeInsets.only(top: 40), child: EmptyBox(icon: Icons.menu_book_outlined, text: t('No lesson plans yet.'))),
              for (final p in l)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text('${p['topic']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                        Pill(t('${p['status']}'), color: p['status'] == 'approved' ? okColor : p['status'] == 'returned' ? badColor : p['status'] == 'submitted' ? warnColor : ink2),
                      ]),
                      Text([tf('Week of {d}', {'d': niceDate('${p['week_of']}')}), '${p['grade_name']} ${p['class_name']}', p['subject_name'], if (rev) atomName('${p['teacher_name']}')].where((e) => e != null && '$e'.isNotEmpty).join(' · '), style: const TextStyle(color: ink2)),
                      if ('${p['objectives'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${p['objectives']}')),
                      if ('${p['review_note'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${t('Reviewer')}: ${p['review_note']}', style: const TextStyle(color: warnColor))),
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Wrap(spacing: 8, runSpacing: gapCard, children: [
                          if (teacher && (p['status'] == 'draft' || p['status'] == 'returned')) ...[
                            FilledButton(onPressed: () => submit(p), child: Text(t('Submit'))),
                            OutlinedButton(onPressed: () => edit(p), child: Text(t('Edit'))),
                            OutlinedButton(onPressed: () => delete(p), child: Text(t('Delete'))),
                          ],
                          if (rev && p['status'] == 'submitted') ...[
                            FilledButton(onPressed: () => approve(p), child: Text(t('Approve'))),
                            OutlinedButton(onPressed: () => giveBack(p), child: Text(t('Return'))),
                          ],
                        ]),
                      ),
                    ]),
                  ),
                ),
            ]),
          );
        },
      ),
    );
  }
}

class PlanForm extends StatefulWidget {
  const PlanForm({super.key, required this.api, this.plan});
  final Api api;
  final Map? plan;
  @override
  State<PlanForm> createState() => _PlanFormState();
}

class _PlanFormState extends State<PlanForm> {
  late final topic = TextEditingController(text: '${widget.plan?['topic'] ?? ''}');
  late final obj = TextEditingController(text: '${widget.plan?['objectives'] ?? ''}');
  late final act = TextEditingController(text: '${widget.plan?['activities'] ?? ''}');
  late final res = TextEditingController(text: '${widget.plan?['resources'] ?? ''}');
  late final hw = TextEditingController(text: '${widget.plan?['homework_note'] ?? ''}');
  late final week = TextEditingController(text: ymd(DateTime.now()));
  int? cls, subj;
  String? err;
  bool busy = false;
  late final Future<Map> opts = Future.wait([widget.api.call('GET', '/classes'), widget.api.call('GET', '/subjects')]).then((r) => {'classes': (r[0] as Map)['classes'], 'subjects': (r[1] as Map)['subjects']});

  @override
  void dispose() {
    for (final x in [topic, obj, act, res, hw, week]) {
      x.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    final editing = widget.plan != null;
    if (editing ? topic.text.trim().isEmpty : planProblem(cls, subj, week.text, topic.text) != null) {
      return setState(() => err = editing ? t('Write the topic.') : planProblem(cls, subj, week.text, topic.text));
    }
    setState(() {
      busy = true;
      err = null;
    });
    final body = {'topic': topic.text.trim(), 'objectives': obj.text.trim(), 'activities': act.text.trim(), 'resources': res.text.trim(), 'homework_note': hw.text.trim()};
    try {
      if (editing) {
        await widget.api.call('PUT', '/lesson-plans/${widget.plan!['id']}', body: body);
      } else {
        await widget.api.call('POST', '/lesson-plans', body: {...body, 'class_id': cls, 'subject_id': subj, 'week_of': week.text.trim()});
      }
      if (mounted) {
        showMsg(context, t('Saved.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  InputDecoration deco(String l) => InputDecoration(labelText: t(l), filled: true, fillColor: cardColor);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t(widget.plan == null ? 'New lesson plan' : 'Edit lesson plan'))),
        body: ListView(padding: const EdgeInsets.all(gutter), children: [
          if (widget.plan == null)
            FutureBuilder<Map>(
              future: opts,
              builder: (c, s) {
                if (!s.hasData) return s.hasError ? Text(niceError(s.error!), style: const TextStyle(color: badColor)) : const LinearProgressIndicator();
                final cl = (s.data!['classes'] as List).cast<Map>(), su = (s.data!['subjects'] as List).cast<Map>();
                return Column(children: [
                  Pick<int>(label: t('Class'), value: cls, items: [for (final x in cl) DropdownMenuItem(value: x['id'] as int, child: Text('${x['grade_name']} ${x['name']}'))], onChanged: (v) => setState(() => cls = v)),
                  const SizedBox(height: gapCard),
                  Pick<int>(label: t('Subject'), value: subj, items: [for (final x in su) DropdownMenuItem(value: x['id'] as int, child: Text('${x['name']}'))], onChanged: (v) => setState(() => subj = v)),
                  const SizedBox(height: gapCard),
                  TextField(controller: week, decoration: deco('Any day in the week (YYYY-MM-DD)')),
                  const SizedBox(height: gapCard),
                ]);
              },
            ),
          TextField(controller: topic, decoration: deco('Topic')),
          const SizedBox(height: gapCard),
          TextField(controller: obj, maxLines: 3, decoration: deco('Objectives')),
          const SizedBox(height: gapCard),
          TextField(controller: act, maxLines: 3, decoration: deco('Activities')),
          const SizedBox(height: gapCard),
          TextField(controller: res, decoration: deco('Resources')),
          const SizedBox(height: gapCard),
          TextField(controller: hw, decoration: deco('Homework')),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: InlineError(err!)),
          const SizedBox(height: 16),
          SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : save, child: Text(t('Save')))),
        ]),
      );
}
