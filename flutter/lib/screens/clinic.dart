import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

String outcomeText(String o) => switch (o) {
      'sent_home' => 'Sent home',
      'referred' => 'Referred',
      _ => 'Back to class',
    };

/// Clinic visits (log a new one, which tells the parent when the child goes home or is referred) and vaccines that are due.
bool canLogVisit(String? role) => role == 'super_admin' || role == 'branch_admin';

/// Error text for a new visit, or null when fine.
/// When a visit happened: the time alone for today, the day and the time before that.
String visitWhen(String ts) {
  final d = DateTime.tryParse(ts)?.toLocal();
  if (d == null) return '';
  final hm = '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  return ymd(d) == ymd(DateTime.now()) ? hm : '${niceDay(ymd(d))} · $hm';
}

String? visitProblem(int? studentId, String complaint) {
  if (studentId == null) return t('Pick a student.');
  if (complaint.trim().isEmpty) return t('Write the complaint.');
  return null;
}

class ClinicScreen extends StatefulWidget {
  const ClinicScreen({super.key, required this.api});
  final Api api;
  @override
  State<ClinicScreen> createState() => _ClinicScreenState();
}

class _ClinicScreenState extends State<ClinicScreen> {
  int version = 0;
  Api get api => widget.api;

  Future<void> logVisit() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewVisitScreen(api: api)));
    if (ok == true && mounted) setState(() => version++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: canLogVisit(api.user?['role'] as String?) ? primaryFab(t('Log a visit'), icon: const Icon(Icons.add), onPressed: logVisit) : null,
      body: DefaultTabController(
        length: 2,
        child: Column(children: [
          TabStrip(tabs: [Tab(text: t('Visits')), Tab(text: t('Vaccines due'))]),
          Expanded(
            child: TabBarView(children: [
              Loader<Map>(
                reloadKey: version,
                load: () async => (await api.call('GET', '/clinic/visits')) as Map,
                builder: (c, d, reload) {
                  final l = ((d['visits'] as List?) ?? []).cast<Map>();
                  if (l.isEmpty) return EmptyBox(icon: Icons.local_hospital_outlined, text: t('No student has visited the clinic yet.'), detail: t('A visit you log appears here with what was given and who was told.'));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: EdgeInsets.fromLTRB(gutter, 18, gutter, fabClearance(c)),
                      itemCount: l.length,
                      separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                      itemBuilder: (c, i) {
                        final v = l[i];
                        final med = '${v['medication'] ?? ''}';
                        return Rise(index: i < 6 ? i : 0, child: Card(
                          margin: EdgeInsets.zero,
                          child: Padding(
                            padding: const EdgeInsets.all(18),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Row(children: [
                                Container(width: 44, height: 44, decoration: BoxDecoration(color: infoTint, borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.medical_services_outlined, color: infoColor)),
                                const SizedBox(width: 12),
                                Expanded(child: Text('${v['full_name']}', style: Theme.of(c).textTheme.titleMedium)),
                              ]),
                              // A nurse sending a child back needs the class, and a visit list is read by
                              // time, so both are on the card.
                              PhraseLine([if ('${v['grade_name'] ?? ''}'.isNotEmpty) '${v['grade_name']}', if ('${v['class_name'] ?? ''}'.isNotEmpty) '${v['class_name']}', '${v['student_no']}'], style: const TextStyle(color: ink2)),
                              PhraseLine([visitWhen('${v['ts']}')], style: const TextStyle(color: ink2)),
                              const Divider(height: 28),
                              Text(t('Complaint'), style: const TextStyle(fontSize: 12, color: ink3, fontWeight: FontWeight.w600)),
                              const SizedBox(height: 4),
                              Text('${v['complaint']}', style: Theme.of(c).textTheme.bodyLarge),
                              if ('${v['action'] ?? ''}'.isNotEmpty) Text('${t('Action')}: ${v['action']}'),
                              if (med.isNotEmpty) Text('${t('Medication')}: $med${'${v['dose'] ?? ''}'.isEmpty ? '' : ' (${v['dose']})'}'),
                              const SizedBox(height: 16),
                              Pill(t(outcomeText('${v['outcome']}')), icon: v['outcome'] == 'returned_to_class' ? Icons.check_circle_outline : Icons.arrow_outward, color: v['outcome'] == 'returned_to_class' ? okColor : warnColor),
                            ]),
                          ),
                        ));
                      },
                    ),
                  );
                },
              ),
              Loader<Map>(
                load: () async => (await api.call('GET', '/clinic/overdue')) as Map,
                builder: (c, d, reload) {
                  final l = ((d['overdue'] as List?) ?? []).cast<Map>();
                  if (l.isEmpty) return EmptyBox(icon: Icons.vaccines_outlined, text: t('No vaccine is overdue for any student.'));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)),
                      itemCount: l.length,
                      separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                      itemBuilder: (c, i) => Rise(index: i < 6 ? i : 0, child: Panel(children: [
                        Row(children: [
                          Container(width: 44, height: 44, decoration: BoxDecoration(color: saffronTint, borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.vaccines_outlined, color: warnColor)),
                          const SizedBox(width: 12),
                          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${l[i]['full_name']}', style: Theme.of(c).textTheme.titleMedium), Text('${l[i]['student_no']}', style: const TextStyle(color: ink2))])),
                        ]),
                        const SizedBox(height: 14),
                        Pill('${l[i]['vaccine']}', icon: Icons.vaccines_outlined, color: warnColor),
                      ])),
                    ),
                  );
                },
              ),
            ]),
          ),
        ]),
      ));
}

class NewVisitScreen extends StatefulWidget {
  const NewVisitScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewVisitScreen> createState() => _NewVisitScreenState();
}

class _NewVisitScreenState extends State<NewVisitScreen> {
  final search = TextEditingController(), complaint = TextEditingController(), action = TextEditingController(), med = TextEditingController(), dose = TextEditingController();
  List<Map> found = [];
  Map? student;
  String outcome = 'returned_to_class';
  String? err;
  bool busy = false;

  @override
  void dispose() {
    for (final x in [search, complaint, action, med, dose]) {
      x.dispose();
    }
    super.dispose();
  }

  Future<void> find(String q) async {
    if (q.trim().isEmpty) return setState(() => found = []);
    try {
      final r = await widget.api.call('GET', '/students?q=${Uri.encodeQueryComponent(q.trim())}') as Map;
      if (mounted) setState(() {
        found = ((r['students'] as List?) ?? []).cast<Map>().take(8).toList();
        err = null;
      });
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> save() async {
    final p = visitProblem(student?['id'] as int?, complaint.text);
    if (p != null) return setState(() => err = p);
    if (outcome != 'returned_to_class') {
      final ok = await confirm(context, 'Tell the parent?', '${student!['full_name']}: ${t(outcomeText(outcome))}. ${t('The parent gets a message.')}', ok: 'Save and tell');
      if (!ok) return;
    }
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/clinic/visits', body: {'student_id': student!['id'], 'complaint': complaint.text.trim(), 'action': action.text.trim(), 'medication': med.text.trim(), 'dose': dose.text.trim(), 'outcome': outcome});
      if (mounted) {
        showMsg(context, t('Visit saved.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  // A field label does not wrap and cannot shrink by itself: at a large text size it is cut at the
  // field edge ("Medica..."). FitLabel measures the label and scales it to the width it is given.
  InputDecoration deco(String l) => InputDecoration(
        label: FitLabel(t(l), maxLines: 1, style: Theme.of(context).textTheme.bodyLarge),
        filled: true,
        fillColor: paper,
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Log a visit'))),
        body: ListView(padding: const EdgeInsets.all(gutter), children: [
          Panel(children: [
            Row(children: [
              Container(width: 36, height: 36, decoration: BoxDecoration(color: infoTint, borderRadius: BorderRadius.circular(10)), child: const Icon(Icons.person_outline, color: infoColor, size: 20)),
              const SizedBox(width: 10),
              Expanded(child: Text(t('Search name or number'), style: Theme.of(context).textTheme.titleSmall)),
            ]),
            const SizedBox(height: 14),
            if (student == null) ...[
              TextField(controller: search, textInputAction: TextInputAction.search, onSubmitted: find, decoration: InputDecoration(label: FitLabel(t('Name or number'), maxLines: 1, style: Theme.of(context).textTheme.bodyLarge), prefixIcon: const Icon(Icons.search), filled: true, fillColor: paper)),
              for (final x in found) Padding(padding: const EdgeInsets.only(top: 8), child: RowCard(leading: const Icon(Icons.person_outline), margin: EdgeInsets.zero, title: Text('${x['full_name']}'), subtitle: Text('${x['student_no']}'), onTap: () => setState(() => student = x))),
            ] else
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(14)),
                child: Row(children: [
                  const Icon(Icons.check_circle, color: brandDark),
                  const SizedBox(width: 10),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${student!['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700)), Text('${student!['student_no']}', style: const TextStyle(color: ink2))])),
                  TextButton(onPressed: () => setState(() => student = null), child: Text(t('Change'))),
                ]),
              ),
          ]),
          const SizedBox(height: 14),
          Panel(children: [
            TextField(controller: complaint, decoration: deco('Complaint')),
            const SizedBox(height: gapCard),
            TextField(controller: action, decoration: deco('Action taken')),
            const SizedBox(height: gapCard),
            FieldPair(
              first: TextField(controller: med, decoration: deco('Medication')),
              second: TextField(controller: dose, decoration: deco('Dose')),
            ),
            const SizedBox(height: gapCard),
            Pick<String>(label: t('Outcome'), value: outcome, items: [for (final o in const ['returned_to_class', 'sent_home', 'referred']) DropdownMenuItem(value: o, child: Text(t(outcomeText(o))))], onChanged: (v) => setState(() => outcome = v ?? outcome)),
          ]),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 14), child: InlineError(err!)),
          const SizedBox(height: 16),
          PrimaryAction(t('Save'), onPressed: busy ? null : save, expand: true),
        ]),
      );
}
