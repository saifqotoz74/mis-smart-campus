import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'forms.dart';

/// Academic years, grade levels, subjects and classes to read. Making a year current asks first.
/// Admins can add years, terms, grades, subjects and classes.
class AcademicsScreen extends StatefulWidget {
  const AcademicsScreen({super.key, required this.api});
  final Api api;
  @override
  State<AcademicsScreen> createState() => _AcademicsScreenState();
}

class _AcademicsScreenState extends State<AcademicsScreen> {
  int v = 0;
  String? err;

  Future<Map> load() async {
    final r = await Future.wait([widget.api.call('GET', '/years'), widget.api.call('GET', '/grades'), widget.api.call('GET', '/subjects'), widget.api.call('GET', '/classes')]);
    return {'years': (r[0] as Map)['years'], 'grades': (r[1] as Map)['grades'], 'subjects': (r[2] as Map)['subjects'], 'classes': (r[3] as Map)['classes']};
  }

  Future<void> makeCurrent(Map y) async {
    if (!await confirm(context, 'Make this the current year?', '${y['name']}', ok: 'Make current')) return;
    try {
      await widget.api.call('POST', '/years/${y['id']}/current', body: {});
      if (mounted) {
        showMsg(context, t('Saved.'));
        setState(() {
          err = null;
          v++;
        });
      }
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> add() async {
    final a = widget.api;
    final ok = await pickAndAdd(context, [
      ('School year', Icons.event, () => yearForm(a)),
      ('Term', Icons.date_range, () => termForm(a)),
      ('Grade', Icons.stairs, () => gradeForm(a)),
      ('Subject', Icons.menu_book, () => subjectForm(a)),
      ('Class', Icons.groups, () => classForm(a)),
    ]);
    if (ok && mounted) setState(() => v++);
  }

  @override
  Widget build(BuildContext context) {
    final w = const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: w ? FloatingActionButton.extended(backgroundColor: brand, foregroundColor: Colors.white, onPressed: add, icon: const Icon(Icons.add), label: Text(t('Add'))) : null,
      body: _body(w),
    );
  }

  Widget _body(bool w) {
    return Loader<Map>(
      reloadKey: v,
      load: load,
      builder: (c, d, reload) {
        List<Map> ls(String k) => ((d[k] as List?) ?? []).cast<Map>();
        Widget none() => Padding(padding: const EdgeInsets.all(8), child: Text(t('None yet.')));
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
            if (err != null) InlineError(err!),
            SectionTitle(t('Academic years')),
            if (ls('years').isEmpty) none(),
            for (final y in ls('years'))
              Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                icon: Icons.calendar_month_outlined,
                title: '${y['name']}',
                lines: [if (((y['terms'] as List?) ?? []).isNotEmpty) ((y['terms'] as List).cast<Map>()).map((x) => x['name']).join(', ')],
                meta: DateRange('${y['starts_on']}', '${y['ends_on']}'),
                trailing: y['current'] == true || y['current'] == 1 ? Pill(t('Current'), color: okColor, icon: Icons.check_circle) : w ? OutlinedButton(onPressed: () => makeCurrent(y), child: Text(t('Make current'))) : null,
              )),
            SectionTitle(t('Grade levels')),
            if (ls('grades').isEmpty) none(),
            for (final g in ls('grades')) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.stairs_outlined, title: '${g['name']}', trailing: Pill('${g['curriculum']}', icon: Icons.menu_book_outlined))),
            SectionTitle(t('Subjects')),
            if (ls('subjects').isEmpty) none(),
            for (final s in ls('subjects')) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.menu_book_outlined, tint: infoTint, iconColor: infoColor, title: '${s['name']}', trailing: Pill('${s['code']}', icon: Icons.tag))),
            SectionTitle(t('Classes')),
            if (ls('classes').isEmpty) none(),
            for (final k in ls('classes'))
              Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                icon: Icons.groups_outlined,
                tint: infoTint,
                iconColor: infoColor,
                title: '${k['grade_name']} ${k['name']}',
                lines: ['${k['year_name']} · ${k['enrolled']}/${k['capacity']}${'${k['homeroom_name'] ?? ''}'.isEmpty ? '' : ' · ${k['homeroom_name']}'}'],
              )),
          ]),
        );
      },
    );
  }
}
