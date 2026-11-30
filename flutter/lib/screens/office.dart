import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'forms.dart';

/// Office: approvals (a second person must approve a score change or refund), visitors, alumni.
/// Importing students from a CSV is not in the app yet.
bool isAdmin(String? role) => role == 'super_admin' || role == 'branch_admin';
bool seesOrg(String? role) => const ['super_admin', 'branch_admin', 'principal', 'executive'].contains(role);

/// Error text for a refund or grade change request, or null when fine.
String? approvalProblem(String kind, String a, String b, String reason) {
  if (reason.trim().isEmpty) return t('Say why.');
  if (kind == 'refund') {
    if ((int.tryParse(a.trim()) ?? 0) < 1) return t('Enter the invoice number.');
    final amt = double.tryParse(b.trim());
    if (amt == null || amt <= 0) return t('Enter the amount.');
  } else {
    if ((int.tryParse(a.trim()) ?? 0) < 1 || (int.tryParse(b.trim().split(',').first) ?? 0) < 1) return t('Enter the assessment and student numbers.');
  }
  return null;
}

class OfficeScreen extends StatelessWidget {
  const OfficeScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) {
    final org = seesOrg(api.user?['role'] as String?);
    return DefaultTabController(
      length: org ? 3 : 1,
      child: Column(children: [
        if (org) Material(color: Colors.white, child: TabBar(tabs: [Tab(text: t('Approvals')), Tab(text: t('Visitors')), Tab(text: t('Alumni'))])),
        Expanded(child: org ? TabBarView(children: [_Approvals(api: api), _Visitors(api: api), _Alumni(api: api)]) : _Approvals(api: api)),
      ]),
    );
  }
}

class _Approvals extends StatefulWidget {
  const _Approvals({required this.api});
  final Api api;
  @override
  State<_Approvals> createState() => _ApprovalsState();
}

class _ApprovalsState extends State<_Approvals> {
  int v = 0;
  String? err;

  Future<void> decide(Map r, String dec) async {
    final note = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(t(dec == 'approved' ? 'Approve this request?' : 'Reject this request?')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Align(alignment: AlignmentDirectional.centerStart, child: Text(_title(r))),
          TextField(controller: note, decoration: InputDecoration(labelText: t('Note (optional)'))),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(t(dec == 'approved' ? 'Approve' : 'Reject')))],
      ),
    );
    final text = note.text.trim();
    note.dispose();
    if (ok != true) return;
    try {
      await widget.api.call('POST', '/approvals/${r['id']}/decide', body: {'decision': dec, 'note': text});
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

  String _title(Map r) => r['kind'] == 'refund' ? '${t('Refund')} ${money(((r['amount'] as num?) ?? 0) * 100)} · ${r['student'] ?? ''}' : '${t('Score')} ${r['old_value']} → ${r['amount']} · ${r['student'] ?? ''}';

  Future<void> ask(String kind) async {
    final sent = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => AskScreen(api: widget.api, kind: kind)));
    if (sent == true && mounted) setState(() => v++);
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.api.user?['role'] as String?;
    final adm = isAdmin(role);
    return Loader<Map>(
      reloadKey: v,
      load: () async => (await widget.api.call('GET', '/approvals')) as Map,
      builder: (c, d, reload) {
        final l = ((d['requests'] as List?) ?? []).cast<Map>();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.all(12), children: [
            Text(t('A second person must approve a score change or a refund. You cannot approve your own request.'), style: const TextStyle(color: Colors.black54, fontSize: 13)),
            Wrap(spacing: 8, children: [
              if (role == 'teacher' || adm) OutlinedButton(onPressed: () => ask('grade_change'), child: Text(t('Ask for grade change'))),
              if (role == 'finance' || adm) OutlinedButton(onPressed: () => ask('refund'), child: Text(t('Ask for refund'))),
            ]),
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
            if (l.isEmpty) Padding(padding: const EdgeInsets.only(top: 40), child: EmptyBox(icon: Icons.fact_check_outlined, text: t('No requests.'))),
            for (final r in l)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text(_title(r), style: const TextStyle(fontWeight: FontWeight.w700))),
                      Pill(t('${r['status']}'), color: r['status'] == 'approved' ? okColor : r['status'] == 'rejected' ? badColor : warnColor),
                    ]),
                    Text('${r['reason'] ?? ''} · ${r['requested_name'] ?? ''}${r['decided_name'] == null ? '' : ' · ${r['decided_name']}'}', style: const TextStyle(color: Colors.black54)),
                    if (adm && r['status'] == 'pending')
                      Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [FilledButton(onPressed: () => decide(r, 'approved'), child: Text(t('Approve'))), const SizedBox(width: 8), OutlinedButton(onPressed: () => decide(r, 'rejected'), child: Text(t('Reject')))])),
                  ]),
                ),
              ),
          ]),
        );
      },
    );
  }
}

class AskScreen extends StatefulWidget {
  const AskScreen({super.key, required this.api, required this.kind});
  final Api api;
  final String kind;
  @override
  State<AskScreen> createState() => _AskScreenState();
}

class _AskScreenState extends State<AskScreen> {
  final a = TextEditingController(), b = TextEditingController(), c = TextEditingController(), reason = TextEditingController();
  String? err;
  bool busy = false;

  @override
  void dispose() {
    for (final x in [a, b, c, reason]) {
      x.dispose();
    }
    super.dispose();
  }

  Future<void> send() async {
    final refund = widget.kind == 'refund';
    final p = approvalProblem(widget.kind, a.text, refund ? b.text : b.text, reason.text);
    if (p != null) return setState(() => err = p);
    if (!refund && double.tryParse(c.text.trim()) == null) return setState(() => err = t('Enter the new score.'));
    setState(() {
      busy = true;
      err = null;
    });
    try {
      final body = refund
          ? {'kind': 'refund', 'invoice_id': int.parse(a.text.trim()), 'amount': double.parse(b.text.trim()), 'reason': reason.text.trim()}
          : {'kind': 'grade_change', 'assessment_id': int.parse(a.text.trim()), 'student_id': int.parse(b.text.trim()), 'new_score': double.parse(c.text.trim()), 'reason': reason.text.trim()};
      await widget.api.call('POST', '/approvals', body: body);
      if (mounted) {
        showMsg(context, t('Sent for approval.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  InputDecoration deco(String l) => InputDecoration(labelText: t(l), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white);

  @override
  Widget build(BuildContext context) {
    final refund = widget.kind == 'refund';
    return Scaffold(
      appBar: AppBar(title: Text(t(refund ? 'Ask for refund' : 'Ask for grade change'))),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        TextField(controller: a, keyboardType: TextInputType.number, decoration: deco(refund ? 'Invoice number' : 'Assessment number')),
        const SizedBox(height: 12),
        TextField(controller: b, keyboardType: TextInputType.number, decoration: deco(refund ? 'Amount to refund' : 'Student number')),
        if (!refund) ...[const SizedBox(height: 12), TextField(controller: c, keyboardType: TextInputType.number, decoration: deco('New score'))],
        const SizedBox(height: 12),
        TextField(controller: reason, decoration: deco('Reason')),
        if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(err!, style: const TextStyle(color: badColor))),
        const SizedBox(height: 16),
        SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : send, child: Text(t('Send for approval')))),
      ]),
    );
  }
}

class _Visitors extends StatefulWidget {
  const _Visitors({required this.api});
  final Api api;
  @override
  State<_Visitors> createState() => _VisitorsState();
}

class _VisitorsState extends State<_Visitors> {
  int v = 0;
  String? err;

  Future<void> checkIn() async {
    final name = TextEditingController(), purpose = TextEditingController(), host = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(t('Check in a visitor')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: name, decoration: InputDecoration(labelText: t('Full name'))),
          TextField(controller: purpose, decoration: InputDecoration(labelText: t('Purpose'))),
          TextField(controller: host, decoration: InputDecoration(labelText: t('Person visited'))),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, name.text.trim().isNotEmpty && purpose.text.trim().isNotEmpty), child: Text(t('Check in')))],
      ),
    );
    final body = {'full_name': name.text.trim(), 'purpose': purpose.text.trim(), 'host': host.text.trim()};
    for (final x in [name, purpose, host]) {
      x.dispose();
    }
    if (ok != true) return setState(() => err = t('Enter a name and a purpose.'));
    try {
      await widget.api.call('POST', '/visitors', body: body);
      if (mounted) setState(() {
        err = null;
        v++;
      });
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> out(Map x) async {
    try {
      await widget.api.call('POST', '/visitors/${x['id']}/out', body: {});
      if (mounted) setState(() => v++);
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final adm = isAdmin(widget.api.user?['role'] as String?);
    return Loader<Map>(
      reloadKey: v,
      load: () async => (await widget.api.call('GET', '/visitors')) as Map,
      builder: (c, d, reload) {
        final l = ((d['visitors'] as List?) ?? []).cast<Map>();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.all(12), children: [
            Row(children: [
              Expanded(child: Text(tf('Today: {n} inside', {'n': '${d['inside'] ?? 0}'}), style: const TextStyle(fontWeight: FontWeight.w700))),
              if (adm) FilledButton.icon(onPressed: checkIn, icon: const Icon(Icons.login), label: Text(t('Check in a visitor'))),
            ]),
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
            if (l.isEmpty) Padding(padding: const EdgeInsets.only(top: 40), child: EmptyBox(icon: Icons.groups_outlined, text: t('No visitors today.'))),
            for (final x in l)
              Card(
                child: ListTile(
                  title: Text('${x['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${x['purpose'] ?? ''}${'${x['host'] ?? ''}'.isEmpty ? '' : ' · ${x['host']}'}'),
                  trailing: x['out_at'] != null && '${x['out_at']}'.isNotEmpty ? Pill(t('left'), color: Colors.black54) : adm ? OutlinedButton(onPressed: () => out(x), child: Text(t('Check out'))) : Pill(t('inside'), color: warnColor),
                ),
              ),
          ]),
        );
      },
    );
  }
}

class _Alumni extends StatefulWidget {
  const _Alumni({required this.api});
  final Api api;
  @override
  State<_Alumni> createState() => _AlumniState();
}

class _AlumniState extends State<_Alumni> {
  String q = '';
  int rev = 0;

  Future<void> edit(Map a) async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => alumniForm(widget.api, a)));
    if (ok == true && mounted) setState(() => rev++);
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(decoration: InputDecoration(hintText: t('Search name, employer or studies'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white), textInputAction: TextInputAction.search, onSubmitted: (v) => setState(() => q = v.trim())),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$q-$rev',
            load: () async => (await widget.api.call('GET', '/alumni?q=${Uri.encodeQueryComponent(q)}')) as Map,
            builder: (c, d, reload) {
              final l = ((d['alumni'] as List?) ?? []).cast<Map>();
              if (l.isEmpty) return EmptyBox(icon: Icons.school_outlined, text: t('No graduated students found.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, 12), children: [
                  for (final a in l)
                    Card(
                      child: ListTile(
                        title: Text('${a['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text([if (a['left_year'] != null) '${t('Left')} ${a['left_year']}', a['study'], a['employer'], a['email'], a['phone']].where((x) => x != null && '$x'.isNotEmpty).join(' · ')),
                        trailing: const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']) ? const Icon(Icons.edit_outlined) : null,
                        onTap: const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']) ? () => edit(a) : null,
                      ),
                    ),
                ]),
              );
            },
          ),
        ),
      ]);
}
