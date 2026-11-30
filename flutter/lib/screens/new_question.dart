import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

bool canAddQuestion(String? role) => const ['super_admin', 'branch_admin', 'teacher'].contains(role);

/// Error text for a new multiple-choice question, or null when fine. Options are the non-empty ones.
String? questionProblem(int? subject, String text, List<String> options, int? correct, String points) {
  if (subject == null) return t('Pick a subject.');
  if (text.trim().isEmpty) return t('Write the question.');
  final o = options.map((x) => x.trim()).where((x) => x.isNotEmpty).toList();
  if (o.length < 2) return t('Give at least 2 answer options.');
  if (o.map((x) => x.toLowerCase()).toSet().length != o.length) return t('Options must be different.');
  if (correct == null) return t('Mark the correct answer.');
  final p = points.trim().isEmpty ? 1 : double.tryParse(points.trim());
  if (p == null || p <= 0 || p > 100) return t('Points must be between 0 and 100.');
  return null;
}

class NewQuestionScreen extends StatefulWidget {
  const NewQuestionScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewQuestionScreen> createState() => _NewQuestionScreenState();
}

class _NewQuestionScreenState extends State<NewQuestionScreen> {
  late final Future<List<Map>> subjects = widget.api.call('GET', '/subjects').then((r) => (((r as Map)['subjects'] as List?) ?? []).cast<Map>());
  final text = TextEditingController(), points = TextEditingController(text: '1');
  final opts = [TextEditingController(), TextEditingController()];
  int? subject, correct;
  String difficulty = 'medium';
  String? err;
  bool busy = false;

  @override
  void dispose() {
    text.dispose();
    points.dispose();
    for (final o in opts) {
      o.dispose();
    }
    super.dispose();
  }

  Future<void> save(List<Map> subs) async {
    // Empty options are dropped, so the correct index is counted among the filled ones.
    final filled = <int>[for (var i = 0; i < opts.length; i++) if (opts[i].text.trim().isNotEmpty) i];
    final ci = correct == null ? null : filled.indexOf(correct!);
    final p = questionProblem(subject, text.text, [for (final o in opts) o.text], ci != null && ci >= 0 ? ci : null, points.text);
    if (p != null) return setState(() => err = p);
    final sub = subs.firstWhere((s) => s['id'] == subject);
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/questions', body: {
        'subject_id': subject,
        'branch_id': sub['branch_id'],
        'text': text.text.trim(),
        'options': [for (final i in filled) opts[i].text.trim()],
        'correct_index': ci,
        'points': points.text.trim().isEmpty ? 1 : num.parse(points.text.trim()),
        'difficulty': difficulty,
      });
      if (mounted) {
        showMsg(context, t('Question saved.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  InputDecoration deco(String l) => InputDecoration(labelText: t(l), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('New question'))),
        body: FutureBuilder<List<Map>>(
          future: subjects,
          builder: (c, s) {
            if (s.hasError) return Center(child: Text(niceError(s.error!), style: const TextStyle(color: badColor)));
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            final subs = s.data!;
            return ListView(padding: const EdgeInsets.all(16), children: [
              Pick<int>(label: t('Subject'), value: subject, items: [for (final x in subs) DropdownMenuItem(value: x['id'] as int, child: Text('${x['name']}'))], onChanged: (v) => setState(() => subject = v)),
              const SizedBox(height: 12),
              TextField(controller: text, maxLines: 3, maxLength: 500, decoration: deco('Question')),
              Text(t('Answer options. Tap the circle next to the right one.'), style: const TextStyle(color: Colors.black54)),
              RadioGroup<int>(
                groupValue: correct,
                onChanged: (v) => setState(() => correct = v),
                child: Column(children: [
                  for (var i = 0; i < opts.length; i++)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Row(children: [
                        Radio<int>(value: i),
                        Expanded(child: TextField(controller: opts[i], maxLength: 200, decoration: InputDecoration(labelText: '${t('Option')} ${i + 1}', border: const OutlineInputBorder(), filled: true, fillColor: Colors.white, counterText: ''))),
                        if (opts.length > 2)
                          IconButton(
                            tooltip: t('Remove'),
                            icon: const Icon(Icons.close),
                            onPressed: () => setState(() {
                              opts.removeAt(i).dispose();
                              if (correct == i) {
                                correct = null;
                              } else if (correct != null && correct! > i) {
                                correct = correct! - 1;
                              }
                            }),
                          ),
                      ]),
                    ),
                ]),
              ),
              if (opts.length < 6) Align(alignment: AlignmentDirectional.centerStart, child: TextButton.icon(onPressed: () => setState(() => opts.add(TextEditingController())), icon: const Icon(Icons.add), label: Text(t('Add an option')))),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: TextField(controller: points, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: deco('Points'))),
                const SizedBox(width: 12),
                Expanded(child: Pick<String>(label: t('Difficulty'), value: difficulty, items: [for (final d in const ['easy', 'medium', 'hard']) DropdownMenuItem(value: d, child: Text(t(d == 'easy' ? 'Easy' : d == 'medium' ? 'Medium' : 'Hard')))], onChanged: (v) => setState(() => difficulty = v ?? 'medium'))),
              ]),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(err!, style: const TextStyle(color: badColor))),
              const SizedBox(height: 16),
              SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : () => save(subs), child: Text(t('Save question')))),
            ]);
          },
        ),
      );
}
