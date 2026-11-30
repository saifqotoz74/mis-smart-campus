import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'new_leave.dart';
import 'hr_plus.dart';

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
          Material(color: Colors.white, child: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [Tab(text: t('Staff')), Tab(text: t('Leave')), Tab(text: t('Payroll')), Tab(text: t('Hiring')), Tab(text: t('Training'))])),
          Expanded(child: TabBarView(children: [_Staff(api: api), _Leave(api: api), _Payroll(api: api), HiringTab(api: api), TrainingTab(api: api)])),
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
          if (l.isEmpty) return EmptyBox(icon: Icons.badge_outlined, text: t('No staff yet.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.all(12), children: [
              Text(tf('{n} staff', {'n': '${l.length}'}), style: const TextStyle(color: Colors.black54)),
              for (final x in l)
                Card(
                  child: ListTile(
                    minVerticalPadding: 12,
                    title: Text('${x['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${x['job_title']}${'${x['department'] ?? ''}'.isEmpty ? '' : ' · ${x['department']}'}'),
                    trailing: Text(money(x['base_salary_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w800)),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => EmployeeScreen(api: api, employee: x))),
                  ),
                ),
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
    final ok = await confirm(context, status == 'approved' ? 'Approve this leave?' : 'Reject this leave?', '${l['full_name']} · ${l['from_on']} - ${l['to_on']}', ok: status == 'approved' ? 'Approve' : 'Reject');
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
        floatingActionButton: canDecideLeave(widget.api.user?['role'] as String?) ? FloatingActionButton.extended(onPressed: add, icon: const Icon(Icons.add), label: Text(t('New leave request'))) : null,
        body: _list(),
      );

  Widget _list() => Loader<Map>(
        reloadKey: v,
        load: () async => (await widget.api.call('GET', '/leave')) as Map,
        builder: (c, d, reload) {
          final l = ((d['leave'] as List?) ?? []).cast<Map>();
          final can = canDecideLeave(widget.api.user?['role'] as String?);
          if (l.isEmpty) return EmptyBox(icon: Icons.event_busy_outlined, text: t('No leave requests.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.all(12), children: [
              if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(err!, style: const TextStyle(color: badColor))),
              for (final x in l)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text('${x['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                        Pill(t('${x['status']}'), color: x['status'] == 'approved' ? okColor : x['status'] == 'rejected' ? badColor : warnColor),
                      ]),
                      Text('${t('${x['kind']}')} · ${x['from_on']} - ${x['to_on']}${'${x['reason'] ?? ''}'.isEmpty ? '' : '\n${x['reason']}'}', style: const TextStyle(color: Colors.black54)),
                      if (can && x['status'] == 'pending')
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Row(children: [
                            FilledButton(onPressed: () => decide(x, 'approved'), child: Text(t('Approve'))),
                            const SizedBox(width: 8),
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

class _Payroll extends StatelessWidget {
  const _Payroll({required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/payroll')) as Map,
        builder: (c, d, reload) {
          final l = ((d['runs'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.payments_outlined, text: t('No payroll runs yet.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.all(12), children: [
              for (final r in l)
                Card(
                  child: ListTile(
                    minVerticalPadding: 12,
                    title: Text('${r['month']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${tf('{n} payslips', {'n': '${r['slips'] ?? 0}'})} · ${t('Net')} ${money(r['total_net_cents'] as num?)}'),
                    trailing: Pill(t('${r['status']}'), color: r['status'] == 'final' ? okColor : warnColor),
                    onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => PayrollRunScreen(api: api, id: r['id'] as int))),
                  ),
                ),
            ]),
          );
        },
      );
}

class PayrollRunScreen extends StatelessWidget {
  const PayrollRunScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Payroll'))),
        body: Loader<Map>(
          load: () async => (await api.call('GET', '/payroll/$id')) as Map,
          builder: (c, d, reload) {
            final run = d['run'] as Map;
            final l = ((d['payslips'] as List?) ?? []).cast<Map>();
            return ListView(padding: const EdgeInsets.all(12), children: [
              Panel(children: [
                Row(children: [Expanded(child: Text('${run['month']}', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800))), Pill(t('${run['status']}'), color: run['status'] == 'final' ? okColor : warnColor)]),
              ]),
              const SizedBox(height: 8),
              for (final p in l)
                Card(
                  child: ListTile(
                    title: Text('${p['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${t('Base')} ${money(p['base_cents'] as num?)} + ${money(p['allowances_cents'] as num?)} - ${money(p['deductions_cents'] as num?)}${((p['unpaid_days'] as num?) ?? 0) > 0 ? ' · ${tf('{n} unpaid days', {'n': '${p['unpaid_days']}'})}' : ''}'),
                    trailing: Text(money(p['net_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ),
            ]);
          },
        ),
      );
                    }
