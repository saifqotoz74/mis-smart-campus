import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'form_screen.dart';
import 'hr.dart';

/// Hiring, performance reviews and training. Writes are for administrators only (the server checks too).
const candidateNext = <String, List<String>>{
  'applied': ['screening', 'rejected'],
  'screening': ['interview', 'rejected'],
  'interview': ['offer', 'rejected'],
  'offer': ['rejected'],
  'hired': [],
  'rejected': ['applied'],
};

const stageLabels = {'applied': 'Applied', 'screening': 'Screening', 'interview': 'Interview', 'offer': 'Offer', 'hired': 'Hired', 'rejected': 'Rejected'};

bool _isNum(String s) {
  final n = double.tryParse(s.trim());
  return n != null && n > 0;
}

Future<List<Map>> _employees(Api api) async => ((((await api.call('GET', '/employees')) as Map)['employees'] as List?) ?? []).cast<Map>().map((e) => {...e, 'label': '${e['full_name']}'}).toList();

Widget openingForm(Api api) {
  final b = branchSpec(api);
  return FormScreen(
    title: 'New opening',
    saved: 'Opening saved.',
    fields: [if (b != null) b, const FieldSpec('title', 'Job title', Kind.text, required: true, max: 100), const FieldSpec('department', 'Department', Kind.text, max: 60), const FieldSpec('positions', 'Positions (1 to 50)', Kind.int, minInt: 1, maxInt: 50), const FieldSpec('description', 'Description', Kind.multiline, max: 2000)],
    submit: (v) => api.call('POST', '/openings', body: {'title': v['title'], 'department': v['department'] ?? '', 'positions': v['positions'] ?? 1, 'description': v['description'] ?? '', if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget candidateForm(Api api, int openingId) => FormScreen(
      title: 'New candidate',
      saved: 'Candidate saved.',
      fields: const [FieldSpec('full_name', 'Full name', Kind.text, required: true, max: 100), FieldSpec('phone', 'Phone', Kind.text, max: 30), FieldSpec('email', 'Email', Kind.text, max: 120), FieldSpec('note', 'Note', Kind.multiline, max: 500)],
      problem: (v) => ((v['phone'] ?? '') as String).isEmpty && ((v['email'] ?? '') as String).isEmpty ? t('Give a phone number or an email.') : null,
      submit: (v) => api.call('POST', '/openings/$openingId/candidates', body: {'full_name': v['full_name'], 'phone': v['phone'] ?? '', 'email': v['email'] ?? '', 'note': v['note'] ?? ''}),
    );

Widget hireForm(Api api, Map cand) => FormScreen(
      title: 'Hire candidate',
      saved: 'Hired. The staff record is created.',
      fields: [const FieldSpec('base_salary', 'Monthly salary', Kind.text, required: true, max: 12), FieldSpec('hired_on', 'Start date', Kind.date, initial: DateTime.now())],
      problem: (v) => _isNum('${v['base_salary']}') ? null : t('Salary must be above zero.'),
      submit: (v) => api.call('POST', '/candidates/${cand['id']}/hire', body: {'base_salary': double.parse('${v['base_salary']}'.trim()), if (v['hired_on'] != null) 'hired_on': v['hired_on']}),
    );

Widget reviewForm(Api api, int employeeId) => FormScreen(
      title: 'New review',
      saved: 'Review saved.',
      fields: const [
        FieldSpec('period', 'Period (2026, 2026-Q1 or 2026-H2)', Kind.text, required: true, max: 20),
        FieldSpec('quality', 'Quality (1 to 5)', Kind.int, required: true, minInt: 1, maxInt: 5),
        FieldSpec('teamwork', 'Teamwork (1 to 5)', Kind.int, required: true, minInt: 1, maxInt: 5),
        FieldSpec('punctuality', 'Punctuality (1 to 5)', Kind.int, required: true, minInt: 1, maxInt: 5),
        FieldSpec('initiative', 'Initiative (1 to 5)', Kind.int, required: true, minInt: 1, maxInt: 5),
        FieldSpec('goals', 'Goals', Kind.multiline, max: 1000),
        FieldSpec('comments', 'Comments', Kind.multiline, max: 1000),
      ],
      problem: (v) => RegExp(r'^\d{4}(-(Q[1-4]|H[12]))?$').hasMatch('${v['period']}') ? null : t('Period looks like 2026, 2026-Q1 or 2026-H2.'),
      submit: (v) => api.call('POST', '/employees/$employeeId/reviews', body: {for (final k in ['period', 'quality', 'teamwork', 'punctuality', 'initiative']) k: v[k], 'goals': v['goals'] ?? '', 'comments': v['comments'] ?? ''}),
    );

Widget trainingForm(Api api) {
  final b = branchSpec(api);
  return FormScreen(
    title: 'New training',
    saved: 'Training saved.',
    fields: [if (b != null) b, const FieldSpec('title', 'Title', Kind.text, required: true, max: 120), const FieldSpec('provider', 'Provider', Kind.text, max: 100), const FieldSpec('held_on', 'Held on', Kind.date, required: true), const FieldSpec('hours', 'Hours (1 to 200)', Kind.int, required: true, minInt: 1, maxInt: 200), const FieldSpec('valid_months', 'Valid for months (0 for no expiry)', Kind.int, minInt: 0, maxInt: 120)],
    submit: (v) => api.call('POST', '/trainings', body: {'title': v['title'], 'provider': v['provider'] ?? '', 'held_on': v['held_on'], 'hours': v['hours'], 'valid_months': v['valid_months'] ?? 0, if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget attendeeForm(Api api, int trainingId) => FormScreen(
      title: 'Add attendee',
      saved: 'Attendee added.',
      fields: [FieldSpec('employee_id', 'Employee', Kind.remote, required: true, load: () => _employees(api))],
      submit: (v) => api.call('POST', '/trainings/$trainingId/attendees', body: {'employee_id': v['employee_id']}),
    );

class HiringTab extends StatefulWidget {
  const HiringTab({super.key, required this.api});
  final Api api;
  @override
  State<HiringTab> createState() => _HiringTabState();
}

class _HiringTabState extends State<HiringTab> {
  int rev = 0;
  @override
  Widget build(BuildContext context) {
    final admin = canDecideLeave(widget.api.user?['role'] as String?);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: admin ? primaryFab(t('New opening'), icon: const Icon(Icons.add), onPressed: () => open(openingForm(widget.api))) : null,
      body: Loader<Map>(
        reloadKey: rev,
        load: () async => (await widget.api.call('GET', '/openings')) as Map,
        builder: (c, d, reload) {
          final l = ((d['openings'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.work_outline, text: t('No job opening has been posted yet.'), detail: t('An opening you post appears here with its candidates.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 18, gutter, 88), children: [
              HeroCard(eyebrow: t('Hiring'), figure: '${l.where((o) => o['status'] == 'open').length}', line: t('Open')),
              SectionTitle(t('Hiring')),
              for (final o in l)
                Padding(padding: const EdgeInsets.only(bottom: 12), child: Material(color: cardColor, borderRadius: BorderRadius.circular(rCard), child: InkWell(
                  borderRadius: BorderRadius.circular(rCard),
                  onTap: () async {
                    await Navigator.push(c, MaterialPageRoute(builder: (_) => OpeningScreen(api: widget.api, id: o['id'] as int)));
                    if (mounted) setState(() => rev++);
                  },
                  child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      const Icon(Icons.work_outline, color: brand), const SizedBox(width: 10),
                      Expanded(child: Text('${o['title']}', style: Theme.of(c).textTheme.titleMedium)),
                    ]),
                    const SizedBox(height: 6),
                    if ('${o['department'] ?? ''}'.isNotEmpty) Text('${o['department']}', style: const TextStyle(color: ink2)),
                    const SizedBox(height: 16),
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      Pill(t(o['status'] == 'open' ? 'Open' : 'Closed'), icon: o['status'] == 'open' ? Icons.check_circle_outline : Icons.lock_outline, color: o['status'] == 'open' ? okColor : ink3),
                      Pill(countOf((o['candidates'] as num?) ?? 0, one: '{n} candidate', two: 'Two candidates', many: '{n} candidates'), icon: Icons.people_outline, color: infoColor),
                    ]),
                    const Divider(height: 24),
                    Text(tf('{a} of {b} hired', {'a': '${o['hired'] ?? 0}', 'b': '${o['positions'] ?? 1}'}), style: const TextStyle(color: ink2)),
                  ])),
                ))),
            ]),
          );
        },
      ),
    );
  }

  Future<void> open(Widget w) async {
    if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => w))) == true && mounted) setState(() => rev++);
  }
}

class OpeningScreen extends StatefulWidget {
  const OpeningScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<OpeningScreen> createState() => _OpeningScreenState();
}

class _OpeningScreenState extends State<OpeningScreen> {
  int rev = 0;
  bool get admin => canDecideLeave(widget.api.user?['role'] as String?);

  Future<void> add(Widget w) async {
    if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => w))) == true && mounted) setState(() => rev++);
  }

  Future<void> run(Future<void> Function() f) async {
    try {
      await f();
      if (mounted) setState(() => rev++);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  Future<void> move(Map x, String to) async {
    final ok = await confirm(context, to == 'rejected' ? 'Reject this candidate?' : 'Move this candidate?', tf('{n}: {a} to {b}.', {'n': '${x['full_name']}', 'a': t(stageLabels[x['stage']] ?? '${x['stage']}'), 'b': t(stageLabels[to] ?? to)}), ok: to == 'rejected' ? 'Reject' : 'Move');
    if (!ok) return;
    await run(() => widget.api.call('POST', '/candidates/${x['id']}/stage', body: {'stage': to}));
  }

  Future<void> hire(Map x) async {
    if (!await confirm(context, 'Hire this candidate?', tf('{n} becomes a staff member. This cannot be undone here.', {'n': '${x['full_name']}'}), ok: 'Continue')) return;
    if (!mounted) return;
    await add(hireForm(widget.api, x));
  }

  Future<void> toggle(Map o) async {
    final close = o['status'] == 'open';
    if (!await confirm(context, close ? 'Close this opening?' : 'Reopen this opening?', '${o['title']}', ok: close ? 'Close' : 'Reopen')) return;
    await run(() => widget.api.call('POST', '/openings/${widget.id}/status', body: {'status': close ? 'closed' : 'open'}));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Hiring'))),
        body: Loader<Map>(
          reloadKey: rev,
          load: () async => (await widget.api.call('GET', '/openings/${widget.id}/candidates')) as Map,
          builder: (c, d, reload) {
            final o = d['opening'] as Map;
            final l = ((d['candidates'] as List?) ?? []).cast<Map>();
            return ListView(padding: const EdgeInsets.all(gutter), children: [
              Panel(children: [
                Row(children: [Expanded(child: Text('${o['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600))), Pill(t(o['status'] == 'open' ? 'Open' : 'Closed'), color: o['status'] == 'open' ? okColor : Colors.grey)]),
                if ('${o['description'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: MixedText('${o['description']}')),
                if (admin)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Wrap(spacing: 8, runSpacing: gapCard, children: [
                      if (o['status'] == 'open') FilledButton.icon(onPressed: () => add(candidateForm(widget.api, widget.id)), icon: const Icon(Icons.person_add_alt), label: Text(t('New candidate'))),
                      OutlinedButton(onPressed: () => toggle(o), child: Text(t(o['status'] == 'open' ? 'Close' : 'Reopen'))),
                    ]),
                  ),
              ]),
              const SizedBox(height: 8),
              if (l.isEmpty) EmptyBox(icon: Icons.person_search_outlined, text: t('No candidate has applied yet.'), detail: t('Candidates appear here as they apply.')),
              for (final x in l)
                Padding(
                  padding: const EdgeInsets.only(bottom: gapCard),
                  child: InfoCard(
                    icon: Icons.person_outline,
                    tint: x['stage'] == 'rejected' ? const Color(0xFFF1E0DC) : brandTint,
                    iconColor: x['stage'] == 'rejected' ? badColor : (x['stage'] == 'hired' ? okColor : brandDark),
                    title: '${x['full_name']}',
                    trailing: Pill(t(stageLabels[x['stage']] ?? '${x['stage']}'), color: x['stage'] == 'hired' ? okColor : x['stage'] == 'rejected' ? badColor : infoColor),
                    lines: [
                      [for (final e in [x['phone'], x['email']]) if ('${e ?? ''}'.isNotEmpty) '$e'],
                      '${x['note'] ?? ''}',
                    ],
                    footer: (admin && ((candidateNext['${x['stage']}'] ?? const <String>[]).isNotEmpty || x['stage'] == 'offer'))
                        ? Wrap(spacing: 8, runSpacing: gapCard, children: [
                            for (final to in candidateNext['${x['stage']}'] ?? const <String>[])
                              OutlinedButton(onPressed: () => move(x, to), child: Text(t(stageLabels[to] ?? to))),
                            if (x['stage'] == 'offer') FilledButton(onPressed: () => hire(x), child: Text(t('Hire'))),
                          ])
                        : null,
                  ),
                ),
            ]);
          },
        ),
      );
}

class TrainingTab extends StatefulWidget {
  const TrainingTab({super.key, required this.api});
  final Api api;
  @override
  State<TrainingTab> createState() => _TrainingTabState();
}

class _TrainingTabState extends State<TrainingTab> {
  int rev = 0;
  @override
  Widget build(BuildContext context) {
    final admin = canDecideLeave(widget.api.user?['role'] as String?);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: admin
          ? primaryFab(t('New training'), icon: const Icon(Icons.add), onPressed: () async {
              if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => trainingForm(widget.api)))) == true && mounted) setState(() => rev++);
            })
          : null,
      body: Loader<Map>(
        reloadKey: rev,
        load: () async => (await widget.api.call('GET', '/trainings')) as Map,
        builder: (c, d, reload) {
          final l = ((d['trainings'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.school_outlined, text: t('No training has been scheduled yet.'), detail: t('A training you schedule appears here with who signed up.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 18, gutter, 88), children: [
              SectionTitle(t('Training')),
              for (final x in l)
                Padding(padding: const EdgeInsets.only(bottom: 12), child: Material(color: cardColor, borderRadius: BorderRadius.circular(rCard), child: InkWell(
                  borderRadius: BorderRadius.circular(rCard),
                  onTap: () async {
                    await Navigator.push(c, MaterialPageRoute(builder: (_) => TrainingScreen(api: widget.api, id: x['id'] as int)));
                    if (mounted) setState(() => rev++);
                  },
                  child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: infoTint, borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.school_outlined, color: infoColor)),
                      const SizedBox(width: 12),
                      Expanded(child: Text('${x['title']}', style: Theme.of(c).textTheme.titleMedium)),
                    ]),
                    const SizedBox(height: 16),
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      Pill(niceDay('${x['held_on']}'), icon: Icons.event_outlined, color: brand),
                      Pill(countOf((x['hours'] as num?) ?? 0, one: '{n} hour', two: 'Two hours', many: '{n} hours'), icon: Icons.schedule, color: infoColor),
                    ]),
                    const SizedBox(height: 16),
                    Text(tf('{a} of {b} completed', {'a': '${x['completed'] ?? 0}', 'b': '${x['attendees'] ?? 0}'}), style: const TextStyle(color: ink2)),
                    const SizedBox(height: 8),
                    ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: ((x['attendees'] as num?) ?? 0) > 0 ? (((x['completed'] as num?) ?? 0) / (x['attendees'] as num)).clamp(0, 1).toDouble() : 0, minHeight: 8, backgroundColor: lineColor, color: brand)),
                  ])),
                ))),
            ]),
          );
        },
      ),
    );
  }
}

class TrainingScreen extends StatefulWidget {
  const TrainingScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<TrainingScreen> createState() => _TrainingScreenState();
}

class _TrainingScreenState extends State<TrainingScreen> {
  int rev = 0;
  bool get admin => canDecideLeave(widget.api.user?['role'] as String?);

  Future<void> setStatus(Map a, String st) async {
    if (!await confirm(context, 'Change attendance?', tf('{n}: {s}.', {'n': '${a['full_name']}', 's': t(st == 'completed' ? 'Completed' : 'Absent')}), ok: 'Save')) return;
    try {
      await widget.api.call('POST', '/trainings/${widget.id}/attendees/${a['employee_id']}', body: {'status': st});
      if (mounted) setState(() => rev++);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Training'))),
        body: Loader<Map>(
          reloadKey: rev,
          load: () async => (await widget.api.call('GET', '/trainings/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final tr = d['training'] as Map;
            final l = ((d['attendees'] as List?) ?? []).cast<Map>();
            return ListView(padding: const EdgeInsets.all(gutter), children: [
              Panel(children: [
                Text('${tr['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                PhraseLine([if ('${tr['provider'] ?? ''}'.isNotEmpty) '${tr['provider']}', niceDay('${tr['held_on']}'), tf('{n} hours', {'n': '${tr['hours']}'})]),
                if (admin)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: FilledButton.icon(
                      onPressed: () async {
                        if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => attendeeForm(widget.api, widget.id)))) == true && mounted) setState(() => rev++);
                      },
                      icon: const Icon(Icons.person_add_alt),
                      label: Text(t('Add attendee')),
                    ),
                  ),
              ]),
              const SizedBox(height: 8),
              if (l.isEmpty) EmptyBox(icon: Icons.people_outline, text: t('Nobody has signed up yet.'), detail: t('Staff appear here once they are added to this training.')),
              for (final a in l)
                Padding(
                  padding: const EdgeInsets.only(bottom: gapCard),
                  child: InfoCard(
                    icon: Icons.person_outline,
                    tint: a['status'] == 'absent' ? const Color(0xFFF1E0DC) : brandTint,
                    iconColor: a['status'] == 'absent' ? badColor : (a['status'] == 'completed' ? okColor : brandDark),
                    title: '${a['full_name']}',
                    trailing: Pill(t(a['status'] == 'completed' ? 'Completed' : a['status'] == 'absent' ? 'Absent' : 'Registered'), color: a['status'] == 'completed' ? okColor : a['status'] == 'absent' ? badColor : infoColor),
                    footer: (admin && a['status'] != 'completed')
                        ? Wrap(spacing: 8, runSpacing: gapCard, children: [OutlinedButton(onPressed: () => setStatus(a, 'completed'), child: Text(t('Completed'))), if (a['status'] != 'absent') OutlinedButton(onPressed: () => setStatus(a, 'absent'), child: Text(t('Absent')))])
                        : null,
                  ),
                ),
            ]);
          },
        ),
      );
}

class EmployeeScreen extends StatefulWidget {
  const EmployeeScreen({super.key, required this.api, required this.employee});
  final Api api;
  final Map employee;
  @override
  State<EmployeeScreen> createState() => _EmployeeScreenState();
}

class _EmployeeScreenState extends State<EmployeeScreen> {
  int rev = 0;
  @override
  Widget build(BuildContext context) {
    final id = widget.employee['id'] as int;
    final admin = canDecideLeave(widget.api.user?['role'] as String?);
    return Scaffold(
      appBar: AppBar(title: Text('${widget.employee['full_name']}')),
      floatingActionButton: admin
          ? primaryFab(t('New review'), icon: const Icon(Icons.rate_review_outlined), onPressed: () async {
              if ((await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => reviewForm(widget.api, id)))) == true && mounted) setState(() => rev++);
            })
          : null,
      body: Loader<List<Map>>(
        reloadKey: rev,
        load: () async => [(await widget.api.call('GET', '/employees/$id/reviews')) as Map, (await widget.api.call('GET', '/employees/$id/trainings')) as Map],
        builder: (c, d, reload) {
          final rv = ((d[0]['reviews'] as List?) ?? []).cast<Map>();
          final tr = ((d[1]['trainings'] as List?) ?? []).cast<Map>();
          return ListView(padding: const EdgeInsets.fromLTRB(gutter, 18, gutter, 88), children: [
            Panel(children: [Text('${widget.employee['job_title'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700)), Text(tf('{n} training hours', {'n': '${d[1]['total_hours'] ?? 0}'}))]),
            SectionTitle(t('Reviews')),
            if (rv.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(t('No review has been written yet.'))),
            for (final r in rv)
              Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                  icon: Icons.star_outline,
                  title: '${r['period']}',
                  lines: [['${t('Quality')} ${r['quality']}', '${t('Teamwork')} ${r['teamwork']}', '${t('Punctuality')} ${r['punctuality']}', '${t('Initiative')} ${r['initiative']}'], '${r['comments'] ?? ''}'],
                  trailing: Text('${r['average']}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                )),
            SectionTitle(t('Training')),
            if (tr.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(t('No training has been scheduled yet.'))),
            for (final x in tr)
              Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                  icon: Icons.school_outlined,
                  tint: infoTint,
                  iconColor: infoColor,
                  title: '${x['title']}',
                  lines: ['${niceDay('${x['held_on']}')}'],
                  meta: '${x['expires_on'] ?? ''}'.isEmpty ? null : MetaLine(t('Expires'), niceDay('${x['expires_on']}')),
                  trailing: Pill(t(x['expired'] == true ? 'Expired' : x['status'] == 'completed' ? 'Completed' : x['status'] == 'absent' ? 'Absent' : 'Enrolled'), color: x['expired'] == true ? badColor : x['status'] == 'completed' ? okColor : infoColor, icon: x['expired'] == true ? Icons.error_outline : x['status'] == 'completed' ? Icons.check_circle : Icons.schedule),
                )),
          ]);
        },
      ),
    );
  }
}
