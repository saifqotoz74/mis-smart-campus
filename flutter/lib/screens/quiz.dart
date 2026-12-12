import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Student: take a quiz. Starts a run, shows the questions, hands in after a confirm, then shows the result.
/// Marking written answers is for the teacher.
int unansweredQuestions(List questions, Map<int, dynamic> answers) => questions.where((q) {
      final a = answers[(q as Map)['id'] as int];
      return a == null || (a is String && a.trim().isEmpty);
    }).length;

String clock(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  return '${(s ~/ 60).toString().padLeft(2, '0')}:${(s % 60).toString().padLeft(2, '0')}';
}

class QuizScreen extends StatefulWidget {
  const QuizScreen({super.key, required this.api, required this.id, required this.title});
  final Api api;
  final int id;
  final String title;
  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  Map? run;
  Map? result;
  String? err;
  bool denied = false;
  bool busy = false, starting = true;
  final answers = <int, dynamic>{};
  final written = <int, TextEditingController>{};
  Timer? timer;
  int left = -1;

  @override
  void initState() {
    super.initState();
    start();
  }

  @override
  void dispose() {
    timer?.cancel();
    for (final c in written.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> start() async {
    setState(() {
      starting = true;
      err = null;
    });
    try {
      final r = await widget.api.call('POST', '/lms/quizzes/${widget.id}/start', body: {}) as Map;
      if (!mounted) return;
      setState(() {
        run = r;
        starting = false;
      });
      if (r['deadline'] != null) {
        final end = DateTime.parse('${r['deadline']}');
        final skew = DateTime.parse('${r['server_time']}').difference(DateTime.now());
        void tick() {
          final s = end.difference(DateTime.now().add(skew)).inSeconds;
          if (!mounted) return;
          setState(() => left = s);
          if (s <= 0 && result == null && !busy) {
            timer?.cancel();
            submit(auto: true);
          }
        }
        tick();
        timer = Timer.periodic(const Duration(seconds: 1), (_) => tick());
      }
    } catch (e) {
      if (mounted) setState(() {
        starting = false;
        err = niceError(e);
        denied = isForbidden(e);
      });
    }
  }

  Future<void> submit({bool auto = false}) async {
    final qs = (run!['questions'] as List);
    for (final q in qs) {
      final id = (q as Map)['id'] as int;
      if (written[id] != null) answers[id] = written[id]!.text;
    }
    if (!auto) {
      final n = unansweredQuestions(qs, answers);
      final ok = await confirm(context, 'Hand in this quiz?', n > 0 ? countOf(n, one: '{n} question is not answered.', two: 'Two questions are not answered.', many: '{n} questions are not answered.') : 'You cannot change your answers after this.', ok: 'Hand in');
      if (!ok) return;
    }
    setState(() {
      busy = true;
      err = null;
    });
    try {
      final r = await widget.api.call('POST', '/lms/quizzes/${widget.id}/attempt', body: {'run_id': run!['run_id'], 'answers': {for (final e in answers.entries) '${e.key}': e.value}}) as Map;
      timer?.cancel();
      if (mounted) setState(() {
        result = r;
        busy = false;
      });
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title), actions: [if (left >= 0 && result == null) Padding(padding: const EdgeInsetsDirectional.only(end: 16), child: Center(child: Text(clock(left), style: TextStyle(fontWeight: FontWeight.w800, color: left < 60 ? badColor : null))))]),
        body: starting
            ? const Skeleton()
            : run == null
                ? ErrorBox(denied: denied, message: err ?? '', onRetry: start)
                : result != null
                    ? _result(result!)
                    : _form(),
      );

  Widget _form() {
    final qs = (run!['questions'] as List).cast<Map>();
    return ListView(padding: const EdgeInsets.all(gutter), children: [
      for (var i = 0; i < qs.length; i++) _question(i, qs[i]),
      if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
      const SizedBox(height: gapCard),
      PrimaryAction(t('Hand in'), onPressed: busy ? null : () => submit(), expand: true),
    ]);
  }

  Widget _question(int i, Map q) {
    final id = q['id'] as int;
    final isWritten = q['kind'] == 'written';
    final opts = ((q['options'] as List?) ?? []).cast<dynamic>();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Panel(children: [
        Text('${i + 1}. ${isoLtr('${q['text']}')}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
        const SizedBox(height: 8),
        if (isWritten)
          TextField(controller: written.putIfAbsent(id, () => TextEditingController()), maxLines: 4, maxLength: 2000, decoration: InputDecoration(hintText: t('Write your answer here')))
        else
          RadioGroup<int>(
            groupValue: answers[id] as int?,
            onChanged: (v) => setState(() => answers[id] = v),
            child: Material(color: Colors.transparent, child: Column(children: [for (var k = 0; k < opts.length; k++) RadioListTile<int>(value: k, title: Text('${opts[k]}'), contentPadding: EdgeInsets.zero)])),
          ),
      ]),
    );
  }

  Widget _result(Map r) {
    final pass = r['passed'] == true;
    final review = ((r['review'] as List?) ?? []).cast<Map>();
    return ListView(padding: const EdgeInsets.all(gutter), children: [
      Panel(children: [
        Text('${r['pct']}%', style: TextStyle(fontSize: 40, fontWeight: FontWeight.w800, color: pass ? okColor : badColor)),
        PhraseLine(['${r['points']} / ${r['total']}', '${t('Pass mark')} ${r['pass_pct']}%']),
        const SizedBox(height: 8),
        if (r['pending'] == true) Pill(t('Waiting for your teacher'), color: warnColor) else Pill(t(pass ? 'Passed' : 'Not passed yet'), color: pass ? okColor : badColor, icon: pass ? Icons.check_circle : Icons.info_outline),
        if ('${r['note'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t('${r['note']}'))),
      ]),
      SectionTitle(t('Your answers')),
      for (final x in review)
        Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
            icon: x['kind'] == 'written' ? Icons.edit_note : (x['right'] == true ? Icons.check_circle : Icons.cancel),
            tint: x['kind'] == 'written' ? infoTint : (x['right'] == true ? brandTint : const Color(0xFFF1E0DC)),
            iconColor: x['kind'] == 'written' ? infoColor : (x['right'] == true ? okColor : badColor),
            title: '${x['text']}',
            lines: x['kind'] == 'written'
                ? ['${x['answer'] ?? ''}']
                : [x['chosen'] == null ? t('Not answered') : '${((x['options'] as List)[x['chosen'] as int])}', if (x['chosen'] != null && x['correct_index'] != null && x['right'] != true) '${t('Correct answer')}: ${(x['options'] as List)[x['correct_index'] as int]}'],
          )),
      const SizedBox(height: gapCard),
      PrimaryAction(t('Done'), onPressed: () => Navigator.pop(context), expand: true),
    ]);
  }
}
