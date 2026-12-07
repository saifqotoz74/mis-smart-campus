import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import '../files.dart';
import 'class_picker.dart';

(String, Color, IconData) hwState(String s) => switch (s) {
      'graded' => ('Graded', okColor, Icons.grading),
      'submitted' => ('Handed in', infoColor, Icons.upload_file),
      'overdue' => ('Overdue', badColor, Icons.warning_amber_rounded),
      _ => ('To do', warnColor, Icons.pending_actions),
    };

/// Student: own homework and hand-in.
class MyHomeworkScreen extends StatefulWidget {
  const MyHomeworkScreen({super.key, required this.api});
  final Api api;
  @override
  State<MyHomeworkScreen> createState() => _MyHomeworkScreenState();
}

class _MyHomeworkScreenState extends State<MyHomeworkScreen> {
  int version = 0;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/my/homework')) as Map,
        builder: (c, d, reload) {
          final l = (d['homework'] as List?) ?? [];
          if (l.isEmpty) return EmptyBox(icon: Icons.assignment_turned_in_outlined, text: t('No homework is set for you.'), detail: t('Homework your teachers set appears here with its due date.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final h = l[i] as Map;
                final st = hwState('${h['state']}');
                return Rise(index: i < 8 ? i : 0, child: Material(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(rCard),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(rCard),
                    onTap: () async {
                      final ok = await Navigator.push<bool>(c, MaterialPageRoute(builder: (_) => _HandIn(api: widget.api, hw: h)));
                      if (ok == true && mounted) setState(() => version++);
                    },
                    child: Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [Expanded(child: Text('${h['title']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5))), Pill(t(st.$1), color: st.$2, icon: st.$3)]),
                        const SizedBox(height: 4),
                        Wrap(spacing: 8, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                          Text('${h['subject_name']}', style: const TextStyle(fontSize: 13, color: ink2)),
                          MetaLine(t('Due'), niceDay('${h['due_on']}'), valueStyle: const TextStyle(fontSize: 13)),
                        ]),
                        if (h['score'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${t('Score')}: ${h['score']} / ${h['max_score']}', style: const TextStyle(fontWeight: FontWeight.w700, color: okColor))),
                      ]),
                    ),
                  ),
                ));
              },
            ),
          );
        },
      );
}

class _HandIn extends StatefulWidget {
  const _HandIn({required this.api, required this.hw});
  final Api api;
  final Map hw;
  @override
  State<_HandIn> createState() => _HandInState();
}

class _HandInState extends State<_HandIn> {
  late final ctl = TextEditingController(text: '${widget.hw['body'] ?? ''}');
  bool busy = false;
  Map<String, String>? file;
  bool get graded => widget.hw['graded_at'] != null;

  Future<void> send() async {
    if (ctl.text.trim().isEmpty && file == null) {
      showMsg(context, t('Write an answer first.'), error: true);
      return;
    }
    setState(() => busy = true);
    try {
      final j = await widget.api.call('POST', '/my/homework/${widget.hw['id']}/submit', body: {'body': ctl.text.trim(), if (file != null) ...file!});
      if (!mounted) return;
      showMsg(context, j['late'] == true ? t('Handed in. It is marked late.') : t('Handed in.'));
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        showMsg(context, niceError(e), error: true);
      }
    }
  }

  Future<void> attach() async {
    try {
      final f = await attachmentPicker();
      if (f != null && mounted) setState(() => file = f);
    } catch (e) {
      if (mounted) showMsg(context, t('$e'), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final h = widget.hw;
    return Scaffold(
      appBar: AppBar(title: Text('${h['title']}')),
      body: ListView(padding: const EdgeInsets.all(gutter), children: [
        Panel(children: [
          Wrap(spacing: 8, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('${h['subject_name']}', style: const TextStyle(color: ink2)),
            MetaLine(t('Due'), niceDay('${h['due_on']}')),
          ]),
          if ('${h['details'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${h['details']}')),
          if ('${h['rubric'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${t('Rubric')}: ${h['rubric']}')),
        ]),
        if (h['score'] != null) ...[
          SectionTitle(t('Result')),
          Panel(children: [
            Text('${h['score']} / ${h['max_score']}', style: const TextStyle(fontFamily: displayFont, fontSize: 25, fontWeight: FontWeight.w600, color: okColor)),
            if ('${h['feedback'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${h['feedback']}')),
          ]),
        ],
        SectionTitle(t('Your answer')),
        TextField(controller: ctl, enabled: !graded, maxLines: 8, maxLength: 3000, decoration: InputDecoration(filled: true, fillColor: cardColor, hintText: t('Write your answer here'))),
        if (graded) Text(t('This was graded, so it cannot be changed.'), style: const TextStyle(color: ink2)),
        if (!graded) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: busy ? null : attach, icon: const Icon(Icons.attach_file), label: Text(file == null ? t('Attach a file') : '${file!['file_name']}')),
          if (file != null) Align(alignment: AlignmentDirectional.centerStart, child: DestructiveAction(t('Remove the file'), icon: Icons.close, onPressed: () => setState(() => file = null))),
          const SizedBox(height: 8),
          PrimaryAction(h['submitted_at'] != null ? t('Hand in again') : t('Hand in'), onPressed: busy ? null : send, icon: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const DirectionalIcon(Icons.send), expand: true),
          const SizedBox(height: 8),
          Text(t('JPG, PNG, PDF or text, up to 300 KB.'), style: const TextStyle(fontSize: 12, color: ink2)),
        ],
      ]),
    );
  }
}

/// Staff: homework per class, create, see hand-ins, grade.
class HomeworkScreen extends StatefulWidget {
  const HomeworkScreen({super.key, required this.api});
  final Api api;
  @override
  State<HomeworkScreen> createState() => _HomeworkScreenState();
}

class _HomeworkScreenState extends State<HomeworkScreen> {
  Map? cls;
  int version = 0;

  Future<void> create() async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => Padding(padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom), child: _NewHomework(api: widget.api, cls: cls!)),
    );
    if (ok == true && mounted) {
      setState(() => version++);
      showMsg(context, t('Homework created. Parents were told.'));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: cls != null ? primaryFab(t('New homework'), icon: const Icon(Icons.add), onPressed: create) : null,
        body: Column(children: [
          Padding(padding: const EdgeInsets.all(gutter), child: ClassPicker(api: widget.api, onPicked: (c) => setState(() => cls = c))),
          Expanded(
            child: cls == null
                ? const SizedBox()
                : Loader<Map>(
                    reloadKey: '${cls!['id']}-$version',
                    load: () async => (await widget.api.call('GET', '/classes/${cls!['id']}/homework')) as Map,
                    builder: (c, d, reload) {
                      final l = (d['homework'] as List?) ?? [];
                      if (l.isEmpty) return EmptyBox(icon: Icons.assignment_outlined, text: t('No homework is set for this class yet.'), detail: t('Set one and it appears here with who has handed in.'));
                      return RefreshIndicator(
                        onRefresh: reload,
                        child: ListView.separated(
                          padding: EdgeInsets.fromLTRB(gutter, bandGap, gutter, fabClearance(c)),
                          itemCount: l.length,
                          separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                          itemBuilder: (c, i) {
                            final h = l[i] as Map;
                            return Rise(
                              index: i < 8 ? i : 0,
                              child: Material(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(rCard),
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(rCard),
                                  onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => SubmissionsScreen(api: widget.api, id: h['id'] as int, title: '${h['title']}'))),
                                  child: Container(
                                    constraints: const BoxConstraints(minHeight: 72),
                                    padding: const EdgeInsets.all(16),
                                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                                    child: Row(children: [
                                      Expanded(
                                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                          Text('${h['title']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5)),
                                          Wrap(spacing: 8, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                                            Text('${h['subject_name']}', style: const TextStyle(fontSize: 13, color: ink2)),
                                            MetaLine(t('Due'), niceDay('${h['due_on']}'), valueStyle: const TextStyle(fontSize: 13)),
                                          ]),
                                        ]),
                                      ),
                                      const Icon(forwardChevron, color: ink3),
                                    ]),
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
        ]),
      );
}

class _NewHomework extends StatefulWidget {
  const _NewHomework({required this.api, required this.cls});
  final Api api;
  final Map cls;
  @override
  State<_NewHomework> createState() => _NewHomeworkState();
}

class _NewHomeworkState extends State<_NewHomework> {
  late final Future<Map> f = widget.api.call('GET', '/subjects').then((j) => j as Map);
  int? subject;
  DateTime due = DateTime.now().add(const Duration(days: 3));
  final title = TextEditingController(), details = TextEditingController();
  String? err;
  bool busy = false;

  Future<void> save() async {
    if (title.text.trim().isEmpty) return setState(() => err = t('Write a title.'));
    if (subject == null) return setState(() => err = t('Pick a subject and a term.'));
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/classes/${widget.cls['id']}/homework', body: {'subject_id': subject, 'title': title.text.trim(), 'details': details.text.trim(), 'due_on': ymd(due)});
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map>(
        future: f,
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) return const SizedBox(height: 200, child: Skeleton());
          if (s.hasError) return SizedBox(height: 220, child: ErrorBox(message: niceError(s.error!)));
          final subs = (s.data!['subjects'] as List);
          return SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
              Text(t('New homework'), style: const TextStyle(fontFamily: displayFont, fontSize: 25, fontWeight: FontWeight.w600)),
              const SizedBox(height: gapCard),
              TextField(controller: title, maxLength: 80, decoration: InputDecoration(labelText: t('Title'))),
              Pick<int>(label: t('Subject'), value: subject, items: [for (final x in subs) DropdownMenuItem(value: x['id'] as int, child: Text('${x['name']}'))], onChanged: (v) => setState(() => subject = v)),
              const SizedBox(height: gapCard),
              TextField(controller: details, maxLines: 3, maxLength: 1000, decoration: InputDecoration(labelText: t('Details'))),
              OutlinedButton.icon(
                onPressed: () async {
                  final d = await showDatePicker(context: context, initialDate: due, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 365)));
                  if (d != null) setState(() => due = d);
                },
                icon: const Icon(Icons.event, size: 18),
                label: Text('${t('Due')}: ${niceDay(ymd(due))}'),
              ),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
              const SizedBox(height: gapCard),
              FilledButton(onPressed: busy ? null : save, child: busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(t('Save'))),
            ]),
          );
        },
      );
}

class SubmissionsScreen extends StatefulWidget {
  const SubmissionsScreen({super.key, required this.api, required this.id, required this.title});
  final Api api;
  final int id;
  final String title;
  @override
  State<SubmissionsScreen> createState() => _SubmissionsScreenState();
}

class _SubmissionsScreenState extends State<SubmissionsScreen> {
  int version = 0;

  Future<void> grade(Map hw, Map s) async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => Padding(padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom), child: _Grade(api: widget.api, hwId: widget.id, max: hw['max_score'] as num, s: s)),
    );
    if (ok == true && mounted) {
      setState(() => version++);
      showMsg(context, t('Grade saved.'));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/homework/${widget.id}/submissions')) as Map,
          builder: (c, d, reload) {
            final hw = d['homework'] as Map;
            final l = (d['submissions'] as List?) ?? [];
            final done = l.where((x) => x['submitted_at'] != null).length;
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                StatRow(tiles: [StatTile('$done / ${l.length}', t('Handed in')), StatTile('${l.where((x) => x['graded_at'] != null).length}', t('Graded'), color: okColor), StatTile('${l.where((x) => x['late'] == 1 || x['late'] == true).length}', t('Late'), color: warnColor)]),
                const SizedBox(height: gapCard),
                for (final x in l)
                  Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                      icon: x['submitted_at'] == null ? Icons.hourglass_empty : (x['graded_at'] != null ? Icons.check_circle : Icons.edit_outlined),
                      tint: x['graded_at'] != null ? brandTint : const Color(0xFFEFEBE2),
                      iconColor: x['graded_at'] != null ? okColor : ink3,
                      title: '${x['full_name']}',
                      lines: [x['submitted_at'] == null ? [t('Not handed in')] : [t('Handed in'), if (x['late'] == 1 || x['late'] == true) t('Late'), if (x['score'] != null) '${x['score']} / ${hw['max_score']}']],
                      onTap: x['submitted_at'] == null ? null : () => grade(hw, x as Map),
                    )),
              ]),
            );
          },
        ),
      );
}

class _Grade extends StatefulWidget {
  const _Grade({required this.api, required this.hwId, required this.max, required this.s});
  final Api api;
  final int hwId;
  final num max;
  final Map s;
  @override
  State<_Grade> createState() => _GradeState();
}

class _GradeState extends State<_Grade> {
  late final score = TextEditingController(text: widget.s['score'] == null ? '' : '${widget.s['score']}');
  late final fb = TextEditingController(text: '${widget.s['feedback'] ?? ''}');
  String? err;
  bool busy = false;

  Future<void> save() async {
    final v = num.tryParse(score.text.trim());
    if (v == null || v < 0 || v > widget.max) return setState(() => err = tf('Between 0 and {max}', {'max': widget.max}));
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('PUT', '/homework/${widget.hwId}/submissions/${widget.s['student_id']}', body: {'score': v, 'feedback': fb.text.trim()});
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
          Text('${widget.s['full_name']}', style: const TextStyle(fontFamily: displayFont, fontSize: 25, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          if ('${widget.s['body'] ?? ''}'.isNotEmpty) Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: paper, borderRadius: BorderRadius.circular(10)), child: SelectableText('${widget.s['body']}')),
          if ('${widget.s['file_name'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${t('File')}: ${widget.s['file_name']} (${t('open it on the website')})', style: const TextStyle(color: ink2))),
          const SizedBox(height: gapCard),
          TextField(controller: score, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: t('Score'), suffixText: '/ ${widget.max}')),
          const SizedBox(height: gapCard),
          TextField(controller: fb, maxLines: 3, maxLength: 500, decoration: InputDecoration(labelText: t('Feedback'))),
          if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: InlineError(err!)),
          FilledButton(onPressed: busy ? null : save, child: busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(t('Save'))),
        ]),
      );
}
