import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Staff: the question bank, read only. The correct answer is marked. Adding questions is not in the app yet.
class QuestionsScreen extends StatefulWidget {
  const QuestionsScreen({super.key, required this.api});
  final Api api;
  @override
  State<QuestionsScreen> createState() => _QuestionsScreenState();
}

class _QuestionsScreenState extends State<QuestionsScreen> {
  String q = '';
  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search questions'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
            onChanged: (v) => setState(() => q = v.trim().toLowerCase()),
          ),
        ),
        Expanded(
          child: Loader<Map>(
            load: () async => (await widget.api.call('GET', '/questions')) as Map,
            builder: (c, d, reload) {
              var l = ((d['questions'] as List?) ?? []).cast<Map>();
              if (q.isNotEmpty) l = l.where((x) => '${x['text']}'.toLowerCase().contains(q)).toList();
              if (l.isEmpty) return EmptyBox(icon: Icons.help_outline, text: t('No questions found.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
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
                            Icon(o == x['correct_index'] ? Icons.check_circle : Icons.circle_outlined, size: 18, color: o == x['correct_index'] ? okColor : Colors.black38),
                            const SizedBox(width: 8),
                            Expanded(child: Text('${opts[o]}')),
                          ]),
                        ),
                      const SizedBox(height: 6),
                      Text('${tf('{n} points', {'n': '${x['points']}'})}', style: const TextStyle(color: Colors.black54, fontSize: 12)),
                    ]);
                  },
                ),
              );
            },
          ),
        ),
      ]);
                  }
