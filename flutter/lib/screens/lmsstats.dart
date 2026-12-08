import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Read-only learning statistics. Teachers see their own classes.
String pctText(dynamic v) => v == null ? '-' : '$v%';

class LmsStatsScreen extends StatelessWidget {
  const LmsStatsScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/lms/stats')) as Map,
        builder: (c, d, reload) {
          Map m(String k) => (d[k] as Map?) ?? const {};
          List<Map> ls(String k) => ((d[k] as List?) ?? []).cast<Map>();
          final content = m('content'), learners = m('learners'), comp = m('completion'), quiz = m('quizzes_stats'), hw = m('homework'), forum = m('forum');
          final risk = ls('at_risk'), byClass = ls('by_class'), teachers = ls('teachers');
          final noCourse = ((d['classes_without_course'] as List?) ?? []).cast<dynamic>();
          Widget row(String label, String value) => Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(children: [Expanded(child: Text(t(label))), Text(value, style: const TextStyle(fontWeight: FontWeight.w700))]));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
              StatRow(tiles: [StatTile(pctText(learners['active_7d_rate']), t('Active this week')), StatTile(pctText(comp['avg_progress']), t('Average progress')), StatTile(pctText(comp['completion_rate']), t('Courses completed'))]),
              SectionTitle(t('Courses')),
              Panel(children: [
                row('Published', '${content['courses_published'] ?? 0}'),
                row('Drafts', '${content['courses_draft'] ?? 0}'),
                row('Lessons', '${content['lessons'] ?? 0}'),
                row('Quizzes', '${content['quizzes'] ?? 0}'),
                row('Classes with a course', tf('{n} of {m}', {'n': '${content['classes_with_course'] ?? 0}', 'm': '${content['classes_total'] ?? 0}'})),
                row('Certificates', '${comp['certificates'] ?? 0}'),
              ]),
              SectionTitle(t('Learners')),
              Panel(children: [
                row('Eligible students', '${learners['eligible'] ?? 0}'),
                row('Active, 7 days', '${learners['active_7d'] ?? 0}'),
                row('Active, 30 days', '${learners['active_30d'] ?? 0}'),
                row('Never started', '${learners['never_started'] ?? 0}'),
              ]),
              SectionTitle(t('Quizzes')),
              Panel(children: [
                row('Attempts', '${quiz['attempts'] ?? 0}'),
                row('Average best score', pctText(quiz['avg_best_score'])),
                row('Pass rate', pctText(quiz['pass_rate'])),
              ]),
              SectionTitle(t('Homework (60 days)')),
              Panel(children: [
                row('On time', '${hw['on_time'] ?? 0}'),
                row('Late', '${hw['late'] ?? 0}'),
                row('Missing', '${hw['missing'] ?? 0}'),
                row('Waiting to be graded', '${hw['ungraded'] ?? 0}'),
                row('Days to grade', '${hw['avg_days_to_grade'] ?? '-'}'),
              ]),
              SectionTitle(t('Forum')),
              Panel(children: [row('Threads', '${forum['threads'] ?? 0}'), row('Replies', '${forum['replies'] ?? 0}'), row('Unanswered for 2 days', '${forum['unanswered_2d'] ?? 0}')]),
              if (byClass.isNotEmpty) SectionTitle(t('Progress by class')),
              for (final k in byClass) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: Panel(children: [
                Row(children: [Expanded(child: Text('${k['class_name']}', style: Theme.of(context).textTheme.titleMedium)), Text('${k['avg_progress']}%', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18))]),
                const SizedBox(height: 10),
                ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(minHeight: 8, value: ((k['avg_progress'] as num?) ?? 0) / 100)),
              ])),
              if (noCourse.isNotEmpty) ...[SectionTitle(t('Classes without a course')), Text(noCourse.join(', '))],
              SectionTitle(t('Students to check on')),
              if (risk.isEmpty) Text(t('Nobody is flagged right now.')),
              for (final r in risk) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.insights_outlined, tint: infoTint, iconColor: infoColor, title: '${r['full_name'] ?? r['name'] ?? ''}', lines: ['${r['class_name'] ?? ''}', ((r['reasons'] as List?) ?? []).join(', ')], trailing: Pill('${r['progress'] ?? 0}%', color: warnColor, icon: Icons.trending_down))),
              if (teachers.isNotEmpty) SectionTitle(t('Teacher workload')),
              for (final k in teachers) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.cast_for_education_outlined, title: '${k['teacher']}', lines: [tf('{p} published, {b} waiting to be graded', {'p': '${k['published'] ?? 0}', 'b': '${k['backlog'] ?? 0}'})])),
            ]),
          );
        },
      );
}
