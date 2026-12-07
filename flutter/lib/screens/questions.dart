import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'new_question.dart';

/// Staff: the question bank. The correct answer is marked. Teachers and admins can add questions.
class QuestionsScreen extends StatefulWidget {
  const QuestionsScreen({super.key, required this.api});
  final Api api;
  @override
  State<QuestionsScreen> createState() => _QuestionsScreenState();
}

class _QuestionsScreenState extends State<QuestionsScreen> {
  String q = '';
  int rev = 0;

  Future<void> add() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewQuestionScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => rev++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canAddQuestion(widget.api.user?['role'] as String?) ? primaryFab(t('New question'), icon: const Icon(Icons.add), onPressed: add) : null,
        body: _body(),
      );

  Widget _body() => Column(children: [
        PinnedStrip(child: Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search questions'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor),
            onChanged: (v) => setState(() => q = v.trim().toLowerCase()),
          ),
        )),
        Expanded(
          child: Loader<Map>(
            key: ValueKey(rev),
            load: () async => (await widget.api.call('GET', '/questions')) as Map,
            builder: (c, d, reload) {
              var l = ((d['questions'] as List?) ?? []).cast<Map>();
              if (q.isNotEmpty) l = l.where((x) => '${x['text']}'.toLowerCase().contains(q)).toList();
              if (l.isEmpty) return EmptyBox(icon: q.isEmpty ? Icons.help_outline : Icons.search_off, text: q.isEmpty ? t('No question is in the bank yet.') : t('No question matches this search.'), detail: q.isEmpty ? t('Questions you add appear here for use in assessments.') : t('Clear the search to see every question.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: EdgeInsets.fromLTRB(12, bandGap, 12, fabClearance(c)),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                  itemBuilder: (c, i) {
                    final x = l[i];
                    final opts = (x['options'] as List?) ?? [];
                    return Panel(children: [
                      Text('${x['text']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      const SizedBox(height: 6),
                      for (var o = 0; o < opts.length; o++)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 2),
                          child: Row(children: [
                            Icon(o == x['correct_index'] ? Icons.check_circle : Icons.circle_outlined, size: 18, color: o == x['correct_index'] ? okColor : ink3),
                            const SizedBox(width: 8),
                            Expanded(child: Text('${opts[o]}')),
                          ]),
                        ),
                      const SizedBox(height: 6),
                      Text(countOf((x['points'] as num?) ?? 0, one: '{n} point', two: 'Two points', many: '{n} points'), style: const TextStyle(color: ink2, fontSize: 12)),
                    ]);
                  },
                ),
              );
            },
          ),
        ),
      ]);
                  }
