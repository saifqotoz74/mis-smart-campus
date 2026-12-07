import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'form_screen.dart';

/// Marking written quiz answers. Teachers and admins; the server checks the course.
bool canGradeQuiz(String? role) => const ['super_admin', 'branch_admin', 'teacher'].contains(role);

Widget gradeForm(Api api, Map a) => FormScreen(
      title: 'Mark answer',
      saved: 'Mark saved.',
      fields: [FieldSpec('score', 'Score', Kind.int, required: true, minInt: 0, maxInt: (a['points'] as num).toInt(), initial: a['score']), FieldSpec('feedback', 'Feedback', Kind.multiline, max: 500, initial: a['feedback'])],
      submit: (v) => api.call('PUT', '/lms/attempts/${a['attempt_id']}/written/${a['question_id']}', body: {'score': v['score'], 'feedback': v['feedback'] ?? ''}),
    );

class GradingScreen extends StatefulWidget {
  const GradingScreen({super.key, required this.api, required this.id, required this.title});
  final Api api;
  final int id;
  final String title;
  @override
  State<GradingScreen> createState() => _GradingScreenState();
}

class _GradingScreenState extends State<GradingScreen> {
  int rev = 0;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Loader<Map>(
          reloadKey: rev,
          load: () async => (await widget.api.call('GET', '/lms/quizzes/${widget.id}/grading')) as Map,
          builder: (c, d, reload) {
            final l = ((d['answers'] as List?) ?? []).cast<Map>();
            if (l.isEmpty) return EmptyBox(icon: Icons.rate_review_outlined, text: t('No student has answered in writing yet.'), detail: t('Answers appear here as students hand in.'));
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Text(tf('{n} waiting for a mark', {'n': '${d['pending'] ?? 0}'}), style: const TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                for (final a in l)
                  Padding(
                    padding: const EdgeInsets.only(bottom: gapCard),
                    child: InfoCard(
                      icon: Icons.rate_review_outlined,
                      tint: a['score'] == null ? saffronTint : brandTint,
                      iconColor: a['score'] == null ? warnColor : brandDark,
                      title: '${a['full_name']}',
                      trailing: a['score'] == null ? Pill(t('To mark'), color: warnColor) : Pill(isoLtr('${a['score']} / ${a['points']}'), color: okColor),
                      lines: [
                        '${a['text']}',
                        '${a['answer']}',
                        if ('${a['model_answer'] ?? ''}'.isNotEmpty) '${t('Model answer')}: ${a['model_answer']}',
                        if ('${a['feedback'] ?? ''}'.isNotEmpty) '${t('Feedback')}: ${a['feedback']}',
                      ],
                      footer: SizedBox(
                        width: double.infinity,
                        child: OutlinedButton(
                          onPressed: () async {
                            if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => gradeForm(widget.api, a)))) == true && mounted) setState(() => rev++);
                          },
                          child: Text(t(a['score'] == null ? 'Mark' : 'Change mark')),
                        ),
                      ),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}
