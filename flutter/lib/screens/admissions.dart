import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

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

/// Staff view of applications: funnel, filter, search, and moving an application along. Enrolling is not in the app yet.
class AdmissionsScreen extends StatefulWidget {
  const AdmissionsScreen({super.key, required this.api});
  final Api api;
  @override
  State<AdmissionsScreen> createState() => _AdmissionsScreenState();
}

class _AdmissionsScreenState extends State<AdmissionsScreen> {
  String st = '', q = '';
  int version = 0;

  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
          child: Loader<Map>(
            reloadKey: version,
            load: () async => (await widget.api.call('GET', '/admissions/funnel')) as Map,
            builder: (c, d, _) {
              final f = (d['funnel'] as Map?) ?? {};
              return Row(children: [
                StatTile('${d['total'] ?? 0}', t('Applications')),
                StatTile('${f['review'] ?? 0}', t('In review'), color: infoColor),
                StatTile('${f['accepted'] ?? 0}', t('Accepted'), color: okColor),
                StatTile('${f['enrolled'] ?? 0}', t('Enrolled'), color: okColor),
              ]);
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search name or phone'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
            textInputAction: TextInputAction.search,
            onSubmitted: (v) => setState(() => q = v.trim()),
          ),
        ),
        SizedBox(
          height: 52,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), children: [
            for (final s in ['', ...admissionFlow.keys])
              Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(label: Text(s.isEmpty ? t('All') : t(appState(s).$1)), selected: st == s, onSelected: (_) => setState(() => st = s))),
          ]),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$st-$q-$version',
            load: () async => (await widget.api.call('GET', '/applications?${st.isEmpty ? '' : 'status=$st&'}q=${Uri.encodeQueryComponent(q)}')) as Map,
            builder: (c, d, reload) {
              final l = ((d['applications'] as List?) ?? []).cast<Map>();
              if (l.isEmpty) return EmptyBox(icon: Icons.how_to_reg_outlined, text: t('No applications found.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (c, i) {
                    final a = l[i];
                    final s = appState('${a['status']}');
                    return Card(
                      margin: EdgeInsets.zero,
                      child: ListTile(
                        minVerticalPadding: 12,
                        title: Text('${a['applicant_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${a['grade_name']} · ${a['year_name']}\n${a['guardian_name']} · ${a['guardian_phone']}'),
                        isThreeLine: true,
                        trailing: Pill(t(s.$1), color: s.$2),
                        onTap: () async {
                          await Navigator.push(c, MaterialPageRoute(builder: (_) => ApplicationScreen(api: widget.api, id: a['id'] as int)));
                          if (mounted) setState(() => version++);
                        },
                      ),
                    );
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
            return ListView(padding: const EdgeInsets.all(16), children: [
              Panel(children: [
                Text('${a['applicant_name']}', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Pill(t(s.$1), color: s.$2),
                row('Grade', '${a['grade_name']} · ${a['year_name']}'),
                row('Date of birth', '${a['dob'] ?? ''}'),
                row('Guardian', '${a['guardian_name'] ?? ''}'),
                row('Phone', '${a['guardian_phone'] ?? ''}'),
                row('Email', '${a['guardian_email'] ?? ''}'),
                row('Interview', '${a['interview_at'] ?? ''}'.replaceFirst('T', ' ')),
                row('Notes', '${a['notes'] ?? ''}'),
              ]),
              if (next.isNotEmpty) ...[
                SectionTitle(t('Move to')),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final n in next) FilledButton.tonal(onPressed: busy ? null : () => move(a, n), child: Text(t(appState(n).$1))),
                ]),
              ],
              if (a['status'] == 'accepted') Padding(padding: const EdgeInsets.only(top: 16), child: Text(t('Enrolling into a class is done on the website for now.'), style: const TextStyle(color: Colors.black54))),
            ]);
          },
        ),
      );
}
