import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'new_leave.dart';
import 'hr_plus.dart';
import 'payroll_edit.dart';
export 'payroll_edit.dart' show PayrollRunScreen;

/// Staff and pay. Staff list, leave (approve or reject, which asks first) and payroll runs to read.
/// Admins can add a leave request. Hiring, reviews and training are in hr_plus.dart. Payroll edits are not in the app yet.
bool canDecideLeave(String? role) => role == 'super_admin' || role == 'branch_admin';

class HrScreen extends StatelessWidget {
  const HrScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 5,
        child: Column(children: [
          TabStrip(tabs: [Tab(text: t('Staff')), Tab(text: t('Leave')), Tab(text: t('Payroll')), Tab(text: t('Hiring')), Tab(text: t('Training'))]),
          Expanded(child: TabBarView(children: [_Staff(api: api), _Leave(api: api), PayrollTab(api: api), HiringTab(api: api), TrainingTab(api: api)])),
        ]),
      );
}

class _Staff extends StatelessWidget {
  const _Staff({required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/employees')) as Map,
        builder: (c, d, reload) {
          final l = ((d['employees'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.badge_outlined, text: t('No employee is recorded yet.'), detail: t('Staff records appear here once they are added.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
              HeroCard(eyebrow: t('Staff'), figure: '${l.length}', line: countOf(l.length, one: '{n} staff member', two: 'Two staff members', many: '{n} staff members')),
              SectionTitle(t('Staff')),
              for (var i = 0; i < l.length; i++)
                Rise(index: i < 6 ? i : 0, child: Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Material(color: cardColor, borderRadius: BorderRadius.circular(rCard), child: InkWell(
                    borderRadius: BorderRadius.circular(rCard),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => EmployeeScreen(api: api, employee: l[i]))),
                    child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        CircleAvatar(radius: 24, backgroundColor: brandTint, child: Text('${l[i]['full_name']}'.isEmpty ? '?' : String.fromCharCode('${l[i]['full_name']}'.runes.first), style: const TextStyle(color: brandDark, fontWeight: FontWeight.w700))),
                        const SizedBox(width: 12),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${l[i]['full_name']}', style: Theme.of(c).textTheme.titleMedium),
                          PhraseLine(['${l[i]['job_title']}', if ('${l[i]['department'] ?? ''}'.isNotEmpty) '${l[i]['department']}'], style: const TextStyle(color: ink2)),
                        ])),
                        const Icon(forwardChevron, color: ink3),
                      ]),
                      const Divider(height: 28),
                      Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        if ('${l[i]['department'] ?? ''}'.isNotEmpty) Pill('${l[i]['department']}', icon: Icons.work_outline, color: brand),
                        Text(money(l[i]['base_salary_cents'] as num?), style: const TextStyle(fontFamily: displayFont, fontSize: 19, fontWeight: FontWeight.w600)),
                      ]),
                    ])),
                  )),
                )),
            ]),
          );
        },
      );
}

class _Leave extends StatefulWidget {
  const _Leave({required this.api});
  final Api api;
  @override
  State<_Leave> createState() => _LeaveState();
}

class _LeaveState extends State<_Leave> {
  int v = 0;
  String? err;

  Future<void> decide(Map l, String status) async {
    final ok = await confirm(context, status == 'approved' ? 'Approve this leave?' : 'Reject this leave?', '${atomName('${l['full_name']}')} · ${dateRangeText('${l['from_on']}', '${l['to_on']}')}', ok: status == 'approved' ? 'Approve' : 'Reject');
    if (!ok) return;
    try {
      await widget.api.call('POST', '/leave/${l['id']}/decide', body: {'status': status});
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
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewLeaveScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => v++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canDecideLeave(widget.api.user?['role'] as String?) ? primaryFab(t('New leave request'), icon: const Icon(Icons.add), onPressed: add) : null,
        body: _list(),
      );

  Widget _list() => Loader<Map>(
        reloadKey: v,
        load: () async => (await widget.api.call('GET', '/leave')) as Map,
        builder: (c, d, reload) {
          final l = ((d['leave'] as List?) ?? []).cast<Map>();
          final can = canDecideLeave(widget.api.user?['role'] as String?);
          if (l.isEmpty) return EmptyBox(icon: Icons.event_busy_outlined, text: t('No leave request has been made yet.'), detail: t('A request you record appears here for approval.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
              HeroCard(eyebrow: t('Leave'), figure: '${l.where((x) => x['status'] == 'pending').length}', line: t('pending')),
              const SizedBox(height: 16),
              if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: InlineError(err!)),
              for (final x in l)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text('${x['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                        Pill(t('${x['status']}'), icon: x['status'] == 'approved' ? Icons.check_circle_outline : x['status'] == 'rejected' ? Icons.cancel_outlined : Icons.schedule, color: x['status'] == 'approved' ? okColor : x['status'] == 'rejected' ? badColor : warnColor),
                      ]),
                      const SizedBox(height: gapCard),
                      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        PhraseLine([t('${x['kind']}'), dateRangeText('${x['from_on']}', '${x['to_on']}')], style: const TextStyle(color: ink2)),
                        if ('${x['reason'] ?? ''}'.isNotEmpty) Text('${x['reason']}', style: const TextStyle(color: ink2)),
                      ]),
                      if (can && x['status'] == 'pending')
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Wrap(spacing: 8, runSpacing: 8, children: [
                            FilledButton(onPressed: () => decide(x, 'approved'), child: Text(t('Approve'))),
                            OutlinedButton(onPressed: () => decide(x, 'rejected'), child: Text(t('Reject'))),
                          ]),
                        ),
                    ]),
                  ),
                ),
            ]),
          );
        },
      );
}
