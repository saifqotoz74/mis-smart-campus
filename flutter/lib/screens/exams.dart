import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// How many questions have no answer yet. [answers] maps question id to option index.
int unanswered(List questions, Map<int, int> answers) => questions.where((q) => !answers.containsKey((q as Map)['id'] as int)).length;

/// Student: open exams for my class, sit one, see the result. One try only; the server refuses a second.
class MyExamsScreen extends StatefulWidget {
  const MyExamsScreen({super.key, required this.api});
  final Api api;
  @override
  State<MyExamsScreen> createState() => _MyExamsScreenState();
}

class _MyExamsScreenState extends State<MyExamsScreen> {
  int version = 0;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/my/exams')) as Map,
        builder: (c, d, reload) {
          final l = ((d['exams'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.quiz_outlined, text: t('No exam is open right now.'), detail: t('An exam appears here while it is open for your class.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final e = l[i];
                final done = e['points'] != null;
                return Rise(index: i < 6 ? i : 0, child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(rCard),
                    onTap: () async {
                      await Navigator.push(c, MaterialPageRoute(builder: (_) => ExamScreen(api: widget.api, id: e['id'] as int)));
                      if (mounted) setState(() => version++);
                    },
                    child: Panel(children: [
                      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Container(width: 44, height: 44, decoration: BoxDecoration(color: done ? okTint : infoTint, borderRadius: BorderRadius.circular(12)), child: Icon(done ? Icons.fact_check_outlined : Icons.quiz_outlined, color: done ? okColor : infoColor)),
                        const SizedBox(width: 12),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${e['title']}', style: Theme.of(c).textTheme.titleMedium),
                          const SizedBox(height: 2),
                          PhraseLine(['${e['subject_name']}', niceDay('${e['held_on']}')], style: const TextStyle(color: ink2)),
                        ])),
                      ]),
                      const Divider(height: 28),
                      Row(children: [
                        const Icon(Icons.help_outline, size: 16, color: ink3),
                        const SizedBox(width: 6),
                        Expanded(child: Text(countOf((e['questions'] as num?) ?? 0, one: '{n} question', two: 'Two questions', many: '{n} questions'), style: const TextStyle(fontWeight: FontWeight.w600))),
                        done ? Pill(t('Done'), color: okColor, icon: Icons.check_circle) : Pill(t('Start'), color: infoColor, icon: Icons.play_arrow_rounded),
                      ]),
                    ]),
                  ),
                ));
              },
            ),
          );
        },
      );
}

class ExamScreen extends StatefulWidget {
  const ExamScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<ExamScreen> createState() => _ExamScreenState();
}

class _ExamScreenState extends State<ExamScreen> {
  final answers = <int, int>{};
  bool busy = false;
  Map? result;
  late final Future<Map> paper = widget.api.call('GET', '/my/exams/${widget.id}').then((v) => v as Map);

  Future<void> submit(List qs) async {
    final left = unanswered(qs, answers);
    final ok = await confirm(
      context,
      t('Hand in the exam?'),
      left == 0 ? t('You can only do this once.') : '${countOf(left, one: '{n} question has no answer.', two: 'Two questions have no answer.', many: '{n} questions have no answer.')} ${t('You can only do this once.')}',
      ok: t('Hand in'),
    );
    if (!ok) return;
    setState(() => busy = true);
    try {
      final r = await widget.api.call('POST', '/my/exams/${widget.id}/submit', body: {'answers': {for (final e in answers.entries) '${e.key}': e.value}}) as Map;
      if (mounted) setState(() {
        busy = false;
        result = r;
      });
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        showMsg(context, niceError(e), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: result != null || answers.isEmpty,
        onPopInvokedWithResult: (didPop, _) async {
          if (didPop) return;
          final leave = await confirm(context, t('Leave the exam?'), t('Your answers are not saved until you hand in.'), ok: t('Leave'));
          if (leave && mounted) Navigator.pop(context);
        },
        child: Scaffold(
          appBar: AppBar(title: Text(t('My exams'))),
          body: FutureBuilder<Map>(
            future: paper,
            builder: (c, s) {
              if (s.connectionState != ConnectionState.done) return const Skeleton();
              if (s.hasError) return ErrorBox(denied: isForbidden(s.error), message: niceError(s.error!), onRetry: () => Navigator.pop(context));
              final d = s.data!;
              if (result != null) {
                return EmptyBox(icon: Icons.check_circle_outline, text: '${t('Handed in.')}\n${tf('Score {s} of {m}', {'s': '${result!['score']}', 'm': '${result!['max_score']}'})}\n${tf('{p} of {t} points', {'p': '${result!['points']}', 't': '${result!['total']}'})}');
              }
              if (d['submitted'] == true) {
                final r = (d['result'] as Map?) ?? {};
                return EmptyBox(icon: Icons.check_circle_outline, text: '${t('You already handed this in.')}\n${tf('{p} of {t} points', {'p': '${r['points']}', 't': '${r['total']}'})}');
              }
              final qs = ((d['questions'] as List?) ?? []).cast<Map>();
              return ListView(padding: const EdgeInsets.all(gutter), children: [
                Text('${d['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text(tf('{a} of {n} answered', {'a': '${answers.length}', 'n': '${qs.length}'}), style: const TextStyle(color: ink2)),
                const SizedBox(height: gapCard),
                for (var i = 0; i < qs.length; i++)
                  Panel(children: [
                    Text('${i + 1}. ${qs[i]['text']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    const SizedBox(height: 4),
                    RadioGroup<int>(
                      groupValue: answers[qs[i]['id'] as int],
                      onChanged: (v) => setState(() => answers[qs[i]['id'] as int] = v!),
                      child: Material(type: MaterialType.transparency, child: Column(children: [
                        for (var o = 0; o < (qs[i]['options'] as List).length; o++) RadioListTile<int>(value: o, title: Text('${(qs[i]['options'] as List)[o]}'), contentPadding: EdgeInsets.zero),
                      ])),
                    ),
                  ]),
                const SizedBox(height: 16),
                PrimaryAction(t('Hand in'), onPressed: busy ? null : () => submit(qs), expand: true),
              ]);
            },
          ),
        ),
      );
              }
