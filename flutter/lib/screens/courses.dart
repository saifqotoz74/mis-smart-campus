import 'grading.dart';
import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'quiz.dart';

num pct(Object? p) => p is Map ? ((p['percent'] ?? 0) as num) : (p is num ? p : 0);

class CoursesScreen extends StatelessWidget {
  const CoursesScreen({super.key, required this.api});
  final Api api;

  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/lms/courses')) as Map,
        builder: (c, d, reload) {
          final l = (d['courses'] as List?) ?? [];
          final staff = !['student', 'parent'].contains(api.user?['role']);
          if (l.isEmpty) return EmptyBox(icon: Icons.menu_book_outlined, text: t('No course has been published yet.'), detail: t('A course appears here once a teacher publishes it.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, navBarClearance),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final x = l[i] as Map;
                final p = staff ? (x['avg_progress'] as num?) : pct(x['progress']);
                return Material(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => CourseScreen(api: api, id: x['id'] as int, studentId: x['student_id'] as int?))),
                    child: Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: lineColor)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text('${x['title']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
                          if (x['status'] == 'draft') Pill(t('Draft'), color: warnColor, icon: Icons.edit_note),
                          if (x['certificate'] == true) Pill(t('Certificate'), color: okColor, icon: Icons.workspace_premium_outlined),
                        ]),
                        const SizedBox(height: 4),
                        PhraseLine(['${x['subject_name']}', '${x['class_name']}', if (x['student_name'] != null) atomName('${x['student_name']}')], style: const TextStyle(color: ink2, fontSize: 12)),
                        if (p != null) ...[
                          const SizedBox(height: 10),
                          ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (p / 100).clamp(0, 1).toDouble(), minHeight: 8, color: okColor, backgroundColor: const Color(0xFFEAE6DD))),
                          const SizedBox(height: 4),
                          PhraseLine(['${p.round()}%', if (staff) '${x['learners'] ?? 0} ${t('learners')}'], style: const TextStyle(fontSize: 12, color: ink2)),
                        ],
                      ]),
                    ),
                  ),
                );
              },
            ),
          );
        },
      );
}

class CourseScreen extends StatefulWidget {
  const CourseScreen({super.key, required this.api, required this.id, this.studentId});
  final Api api;
  final int id;
  final int? studentId;
  @override
  State<CourseScreen> createState() => _CourseScreenState();
}

class _CourseScreenState extends State<CourseScreen> {
  int version = 0;
  bool get isStudent => widget.api.user?['role'] == 'student';

  Future<void> complete(int lessonId) async {
    try {
      await widget.api.call('POST', '/lms/lessons/$lessonId/complete', body: {});
      if (mounted) {
        setState(() => version++);
        showMsg(context, t('Lesson marked as done.'));
      }
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  void open(Map l) => showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (_) => DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.7,
          maxChildSize: 0.95,
          builder: (c, sc) => ListView(controller: sc, padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), children: [
            Text('${l['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            PhraseLine([t(_cap('${l['kind']}')), if (l['minutes'] != null && l['minutes'] != 0) '${l['minutes']} ${t('min')}'], style: const TextStyle(color: ink2)),
            const SizedBox(height: 16),
            if ('${l['body'] ?? ''}'.isNotEmpty) SelectableText('${l['body']}', style: const TextStyle(height: 1.6)),
            if ('${l['url'] ?? ''}'.isNotEmpty) ...[const SizedBox(height: gapCard), Text(t('Link'), style: const TextStyle(fontWeight: FontWeight.w700)), SelectableText('${l['url']}', style: const TextStyle(color: infoColor))],
            if (isStudent && l['done'] != true) ...[
              const SizedBox(height: 20),
              FilledButton.icon(onPressed: () { Navigator.pop(c); complete(l['id'] as int); }, icon: const Icon(Icons.check), label: Text(t('Mark as done'))),
            ],
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Courses'))),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/lms/courses/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final co = d['course'] as Map;
            final lessons = (d['lessons'] as List?) ?? [];
            final quizzes = (d['quizzes'] as List?) ?? [];
            final prog = d['progress'];
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Panel(children: [
                  Text('${co['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  PhraseLine(['${co['subject_name']}', '${co['class_name']}'], style: const TextStyle(color: ink2)),
                  if ('${co['description'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${co['description']}')),
                  if (prog != null) ...[
                    const SizedBox(height: gapCard),
                    ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (pct(prog) / 100).clamp(0, 1).toDouble(), minHeight: 8, color: okColor, backgroundColor: const Color(0xFFEAE6DD))),
                    const SizedBox(height: 4),
                    Text('${pct(prog).round()}%', style: const TextStyle(fontSize: 12, color: ink2)),
                  ],
                  if (d['certificate'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Pill('${t('Certificate')}: ${(d['certificate'] as Map)['code']}', color: okColor, icon: Icons.workspace_premium_outlined)),
                ]),
                SectionTitle(t('Lessons')),
                if (lessons.isEmpty) Panel(children: [Text(t('This course has no lesson yet.'), style: const TextStyle(color: ink2))]),
                for (final l in lessons)
                  Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                      icon: l['done'] == true ? Icons.check_circle : Icons.radio_button_unchecked,
                      tint: l['done'] == true ? brandTint : const Color(0xFFEFEBE2),
                      iconColor: l['done'] == true ? okColor : ink3,
                      title: '${l['title']}',
                      lines: [[t(_cap('${l['kind']}')), if (l['minutes'] != null && l['minutes'] != 0) '${l['minutes']} ${t('min')}']],
                      trailing: const Icon(Icons.keyboard_arrow_down, color: ink3),
                      onTap: () => open(l as Map),
                    )),
                SectionTitle(t('Quizzes')),
                if (quizzes.isEmpty) Panel(children: [Text(t('This course has no quiz yet.'), style: const TextStyle(color: ink2))]),
                for (final z in quizzes)
                  Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                      icon: Icons.quiz_outlined,
                      tint: infoTint,
                      iconColor: infoColor,
                      title: '${z['title']}',
                      lines: [['${z['questions']} ${t('questions')}', '${t('Pass mark')} ${z['pass_pct']}%', if (z['best'] != null) '${t('Best')} ${z['best']}%']],
                      trailing: z['passed'] == true ? Pill(t('Passed'), color: okColor, icon: Icons.check_circle) : (isStudent || canGradeQuiz(widget.api.user?['role'] as String?) ? const Icon(forwardChevron, color: ink3) : null),
                      onTap: isStudent ? () async {
                        await Navigator.push(c, MaterialPageRoute(builder: (_) => QuizScreen(api: widget.api, id: z['id'] as int, title: '${z['title']}')));
                        if (mounted) setState(() => version++);
                      } : (canGradeQuiz(widget.api.user?['role'] as String?) ? () => Navigator.push(c, MaterialPageRoute(builder: (_) => GradingScreen(api: widget.api, id: z['id'] as int, title: '${z['title']}'))) : null),
                    )),
                const SizedBox(height: 24),
              ]),
            );
          },
        ),
      );
}

String _cap(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
