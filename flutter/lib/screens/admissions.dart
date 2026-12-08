import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'new_application.dart';

const admissionFlow = <String, List<String>>{
  'submitted': ['review', 'rejected'],
  'review': ['interview', 'accepted', 'waitlisted', 'rejected'],
  'interview': ['accepted', 'waitlisted', 'rejected'],
  'waitlisted': ['accepted', 'rejected'],
  'rejected': ['review'],
  'accepted': [],
  'enrolled': [],
};
const decisions = ['accepted', 'rejected', 'waitlisted'];

(String, Color) appState(String s) => switch (s) {
      'submitted' => ('Submitted', infoColor),
      'review' => ('In review', infoColor),
      'interview' => ('Interview', warnColor),
      'accepted' => ('Accepted', okColor),
      'waitlisted' => ('Waitlisted', warnColor),
      'rejected' => ('Rejected', badColor),
      _ => ('Enrolled', okColor),
    };

/// Staff view of applications: funnel, filter, search, new application, moving an application along and enrolling an accepted one.
class AdmissionsScreen extends StatefulWidget {
  const AdmissionsScreen({super.key, required this.api});
  final Api api;
  @override
  State<AdmissionsScreen> createState() => _AdmissionsScreenState();
}

class _AdmissionsScreenState extends State<AdmissionsScreen> {
  String st = '', q = '';
  int version = 0;

  Future<void> add() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewApplicationScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => version++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canWriteAdmissions(widget.api.user?['role'] as String?) ? primaryFab(t('New application'), icon: const Icon(Icons.add), onPressed: add) : null,
        body: _body(),
      );

  Widget _body() => Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
          child: Loader<Map>(
            reloadKey: version,
            load: () async => (await widget.api.call('GET', '/admissions/funnel')) as Map,
            builder: (c, d, _) {
              final f = (d['funnel'] as Map?) ?? {};
              // Every stage the server counts, each exactly once: the three a school watches keep their
              // cards and the rest ride in a strip under them. A row that skipped a stage left an
              // application counted in the total and explained by nothing, so the stages here always
              // add up to the total above them.
              return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                StatRow(tiles: [
                  StatTile('${d['total'] ?? 0}', t('Applications')),
                  StatTile('${f['review'] ?? 0}', t('In review'), color: infoColor),
                  StatTile('${f['accepted'] ?? 0}', t('Accepted'), color: okColor),
                  StatTile('${f['enrolled'] ?? 0}', t('Enrolled'), color: okColor),
                ]),
                const SizedBox(height: 10),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final s in const ['submitted', 'interview', 'waitlisted', 'rejected'])
                      Pill('${t(appState(s).$1)} ${f[s] ?? 0}', color: appState(s).$2),
                  ]),
                ),
              ]);
            },
          ),
        ),
        PinnedStrip(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
              child: TextField(
                decoration: InputDecoration(hintText: t('Search name or phone'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor),
                textInputAction: TextInputAction.search,
                onSubmitted: (v) => setState(() => q = v.trim()),
              ),
            ),
            ChipBand(border: false, children: [
              for (final s in ['', ...admissionFlow.keys]) ChoiceChip(label: Text(s.isEmpty ? t('All') : t(appState(s).$1)), selected: st == s, onSelected: (_) => setState(() => st = s)),
            ]),
          ]),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$st-$q-$version',
            load: () async => (await widget.api.call('GET', '/applications?${st.isEmpty ? '' : 'status=$st&'}q=${Uri.encodeQueryComponent(q)}')) as Map,
            builder: (c, d, reload) {
              final l = ((d['applications'] as List?) ?? []).cast<Map>();
              if (l.isEmpty) return EmptyBox(icon: Icons.how_to_reg_outlined, text: t('No application matches this filter.'), detail: t('Clear the filter to see every application.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: EdgeInsets.fromLTRB(gutter, bandGap, gutter, fabClearance(c)),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                  itemBuilder: (c, i) {
                    final a = l[i];
                    final s = appState('${a['status']}');
                    return Rise(index: i < 6 ? i : 0, child: InfoCard(
                      icon: Icons.how_to_reg_outlined,
                      title: '${a['applicant_name']}',
                      lines: [['${gradeLabel('${a['grade_name']}')}', '${a['year_name']}']],
                      trailing: Pill(t(s.$1), color: s.$2),
                      footer: Row(children: [const Icon(Icons.person_outline, size: 16, color: ink3), const SizedBox(width: 6), Expanded(child: PhraseLine(['${a['guardian_name']}', '${a['guardian_phone']}'], style: const TextStyle(color: ink2)))]),
                      onTap: () async {
                        await Navigator.push(c, MaterialPageRoute(builder: (_) => ApplicationScreen(api: widget.api, id: a['id'] as int)));
                        if (mounted) setState(() => version++);
                      },
                    ));
                  },
                ),
              );
            },
          ),
        ),
      ]);
}

class ApplicationScreen extends StatefulWidget {
  const ApplicationScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<ApplicationScreen> createState() => _ApplicationScreenState();
}

class _ApplicationScreenState extends State<ApplicationScreen> {
  int version = 0;
  bool busy = false;

  Future<void> move(Map a, String to) async {
    String? when;
    if (to == 'interview') {
      final d = await showDatePicker(context: context, initialDate: DateTime.now().add(const Duration(days: 1)), firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 365)));
      if (d == null || !mounted) return;
      final tm = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 10, minute: 0));
      if (tm == null) return;
      when = '${ymd(d)}T${tm.hour.toString().padLeft(2, '0')}:${tm.minute.toString().padLeft(2, '0')}';
    } else if (decisions.contains(to) || to == 'review') {
      final ok = await confirm(context, tf('Move to {s}?', {'s': t(appState(to).$1)}), '${a['applicant_name']}', ok: t('Yes'));
      if (!ok) return;
    }
    setState(() => busy = true);
    try {
      await widget.api.call('POST', '/applications/${a['id']}/status', body: {'status': to, if (when != null) 'interview_at': when});
      if (mounted) {
        setState(() {
          busy = false;
          version++;
        });
        showMsg(context, t('Application updated.'));
      }
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        showMsg(context, niceError(e), error: true);
      }
    }
  }

  Widget row(String k, String? v) => (v == null || v.isEmpty) ? const SizedBox() : Padding(padding: const EdgeInsets.only(top: 6), child: Text('${t(k)}: $v'));

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Admissions'))),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/applications/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final a = d['application'] as Map;
            final s = appState('${a['status']}');
            final next = admissionFlow['${a['status']}'] ?? [];
            return ListView(padding: const EdgeInsets.all(gutter), children: [
              Panel(children: [
                Text('${a['applicant_name']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                Pill(t(s.$1), color: s.$2),
                row('Grade', '${gradeLabel('${a['grade_name']}')} · ${a['year_name']}'),
                row('Date of birth', niceDay('${a['dob'] ?? ''}')),
                row('Guardian', '${a['guardian_name'] ?? ''}'),
                row('Phone', '${a['guardian_phone'] ?? ''}'),
                row('Email', '${a['guardian_email'] ?? ''}'),
                row('Interview', niceWhen('${a['interview_at'] ?? ''}')),
                row('Notes', '${a['notes'] ?? ''}'),
              ]),
              if (next.isNotEmpty) ...[
                SectionTitle(t('Move to')),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final n in next) FilledButton.tonal(onPressed: busy ? null : () => move(a, n), child: Text(t(appState(n).$1))),
                ]),
              ],
              if (a['status'] == 'accepted' && canWriteAdmissions(widget.api.user?['role'] as String?)) ...[
                SectionTitle(t('Enroll')),
                EnrollBox(api: widget.api, app: a, onDone: () => setState(() => version++)),
              ],
            ]);
          },
        ),
      );
}

/// Classes of the same year and grade as the application that still have a seat.
List<Map> enrollChoices(List<Map> classes, Map app) => classes.where((c) => c['grade_id'] == app['grade_id'] && c['year_id'] == app['year_id'] && ((c['enrolled'] as num?) ?? 0) < ((c['capacity'] as num?) ?? 0)).toList();

/// Enroll an accepted application into a class. Creates the student and a guardian record, so it asks first.
class EnrollBox extends StatefulWidget {
  const EnrollBox({super.key, required this.api, required this.app, required this.onDone});
  final Api api;
  final Map app;
  final VoidCallback onDone;
  @override
  State<EnrollBox> createState() => _EnrollBoxState();
}

class _EnrollBoxState extends State<EnrollBox> {
  late final Future<List<Map>> f = widget.api.call('GET', '/classes?year_id=${widget.app['year_id']}&branch_id=${widget.app['branch_id']}').then((r) => (((r as Map)['classes'] as List?) ?? []).cast<Map>());
  int? cls;
  String? err;
  bool busy = false;

  Future<void> enroll(List<Map> opts) async {
    final c = opts.firstWhere((x) => x['id'] == cls);
    final ok = await confirm(context, 'Enroll this child?', '${atomName('${widget.app['applicant_name']}')} · ${gradeLabel('${c['grade_name']}')} ${c['name']}. ${t('This creates the student record and a guardian record.')}', ok: 'Enroll');
    if (!ok) return;
    setState(() {
      busy = true;
      err = null;
    });
    try {
      final r = await widget.api.call('POST', '/applications/${widget.app['id']}/enroll', body: {'class_id': cls}) as Map;
      if (mounted) {
        showMsg(context, '${t('Enrolled')}: ${r['student_no']}');
        widget.onDone();
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<List<Map>>(
        future: f,
        builder: (c, s) {
          if (s.hasError) return Text(niceError(s.error!), style: const TextStyle(color: badColor));
          if (!s.hasData) return const LinearProgressIndicator();
          final opts = enrollChoices(s.data!, widget.app);
          if (opts.isEmpty) return Text(t('No class of this grade and year has a free seat.'), style: const TextStyle(color: ink2));
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Pick<int>(label: t('Class'), value: cls, items: [for (final x in opts) DropdownMenuItem(value: x['id'] as int, child: Text('${gradeLabel('${x['grade_name']}')} ${x['name']}  (${x['enrolled']}/${x['capacity']})'))], onChanged: (v) => setState(() => cls = v)),
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
            const SizedBox(height: gapCard),
            PrimaryAction(t('Enroll'), onPressed: busy || cls == null ? null : () => enroll(opts), expand: true),
          ]);
        },
      );
}
