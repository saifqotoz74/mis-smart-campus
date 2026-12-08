import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'forms.dart';

/// Office: approvals (a second person must approve a score change or refund), visitors, alumni.
/// Importing students from a CSV is not in the app yet.
/// Checking visitors in, editing alumni and deciding an approval follow office:manage, the key the server
/// guards those routes with. The role list is only for a session that has no permission list yet.
bool isAdmin(String? role, [List<String> perms = const []]) =>
    perms.isNotEmpty ? perms.contains('*') || perms.contains('office:manage') : role == 'super_admin' || role == 'branch_admin';
/// The refund request follows finance:write, the key the server guards the money routes with, and is never
/// offered to a staff account: a request is stored against a users row and a staff account has none, so the
/// server refuses it. The role list is only for a session that has no permission list yet.
bool canAskRefund(String? role, List<String> perms, {bool staff = false}) =>
    !staff && (perms.isNotEmpty ? perms.contains('*') || perms.contains('finance:write') : role == 'finance' || role == 'super_admin' || role == 'branch_admin');
/// The visitors and alumni tabs follow visitors:read, the key the server guards both routes with. The role
/// list is only for a session that has no permission list yet.
bool seesOrg(String? role, [List<String> perms = const []]) =>
    perms.isNotEmpty ? perms.contains('*') || perms.contains('visitors:read') : const ['super_admin', 'branch_admin', 'principal', 'executive'].contains(role);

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
    final org = seesOrg(api.user?['role'] as String?, api.perms);
    return DefaultTabController(
      length: org ? 3 : 1,
      child: Column(children: [
        if (org) TabStrip(tabs: [Tab(text: t('Approvals')), Tab(text: t('Visitors')), Tab(text: t('Alumni'))]),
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
    final adm = isAdmin(role, widget.api.perms);
    return Loader<Map>(
      reloadKey: v,
      deniedMessage: 'Refund requests are filed by a finance user or an administrator. Ask one of them to file it for you.',
      load: () async => (await widget.api.call('GET', '/approvals')) as Map,
      builder: (c, d, reload) {
        final l = ((d['requests'] as List?) ?? []).cast<Map>();
        // One filled action on this screen. Asking for a grade change is what this page is opened
        // for, so that is the primary; a refund is the same shape of request and stays outlined
        // beside it. A role that can only ask for a refund gets that one filled instead, and a role
        // that can ask for neither sees no action at all rather than two grey buttons with no rule
        // between them.
        final canAskGrade = role == 'teacher' || adm;
        final askRefund = canAskRefund(role, widget.api.perms, staff: widget.api.user?['staff'] == true);
        final primaryAsk = canAskGrade ? 'grade_change' : (askRefund ? 'refund' : null);
        final primaryLabel = primaryAsk == 'refund' ? t('Ask for refund') : t('Ask for grade change');
        final primaryIcon = primaryAsk == 'refund' ? Icons.payments_outlined : Icons.edit_note;
        final otherAsks = <String>[if (canAskGrade && primaryAsk != 'grade_change') 'grade_change', if (askRefund && primaryAsk != 'refund') 'refund'];
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
            Text(t('A second person must approve a score change or a refund. You cannot approve your own request.'), style: const TextStyle(color: ink2, fontSize: 13)),
            const SizedBox(height: gapSection),
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
            // An empty list carries the action itself: the one thing that fills it is the one thing
            // the page is for, so it does not need to be offered twice on the same screen.
            if (l.isEmpty)
              EmptyBox(
                icon: Icons.fact_check_outlined,
                text: t('No request is waiting for a decision. What you ask for shows up here for a second person to approve.'),
                actionLabel: primaryAsk == null ? null : primaryLabel,
                actionIcon: primaryAsk == null ? null : primaryIcon,
                onAction: primaryAsk == null ? null : () => ask(primaryAsk),
              )
            else ...[
              // A role that can ask for neither has no action bar at all.
              if (primaryAsk != null) ...[
                ActionBar(
                  primary: PrimaryAction(primaryLabel, onPressed: () => ask(primaryAsk), icon: Icon(primaryIcon)),
                  secondaries: [for (final k in otherAsks) SecondaryAction(k == 'refund' ? t('Ask for refund') : t('Ask for grade change'), onPressed: () => ask(k), icon: Icon(k == 'refund' ? Icons.payments_outlined : Icons.edit_note))],
                ),
                const SizedBox(height: gapSection),
              ],
            ],
            for (final r in l)
              Padding(
                padding: const EdgeInsets.only(bottom: gapCard),
                child: InfoCard(
                  icon: r['kind'] == 'refund' ? Icons.payments_outlined : Icons.edit_note,
                  title: _title(r),
                  trailing: Pill(t('${r['status']}'), color: r['status'] == 'approved' ? okColor : r['status'] == 'rejected' ? badColor : warnColor),
                  lines: [
                    if ('${r['reason'] ?? ''}'.isNotEmpty) '${r['reason']}',
                    [atomName('${r['requested_name'] ?? ''}'), if (r['decided_name'] != null) atomName('${r['decided_name']}')],
                  ],
                  footer: (adm && r['status'] == 'pending')
                      ? ActionBar(primary: PrimaryAction(t('Approve'), onPressed: () => decide(r, 'approved'), icon: const Icon(Icons.check)), secondaries: [SecondaryAction(t('Reject'), onPressed: () => decide(r, 'rejected'), icon: const Icon(Icons.close))])
                      : null,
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

  InputDecoration deco(String l) => InputDecoration(labelText: t(l), filled: true, fillColor: cardColor);

  @override
  Widget build(BuildContext context) {
    final refund = widget.kind == 'refund';
    return Scaffold(
      appBar: AppBar(title: Text(t(refund ? 'Ask for refund' : 'Ask for grade change'))),
      body: ListView(padding: const EdgeInsets.all(gutter), children: [
        TextField(controller: a, keyboardType: TextInputType.number, decoration: deco(refund ? 'Invoice number' : 'Assessment number')),
        const SizedBox(height: gapCard),
        TextField(controller: b, keyboardType: TextInputType.number, decoration: deco(refund ? 'Amount to refund' : 'Student number')),
        if (!refund) ...[const SizedBox(height: gapCard), TextField(controller: c, keyboardType: TextInputType.number, decoration: deco('New score'))],
        const SizedBox(height: gapCard),
        TextField(controller: reason, decoration: deco('Reason')),
        if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: InlineError(err!)),
        const SizedBox(height: 16),
        PrimaryAction(t('Send for approval'), onPressed: busy ? null : send, expand: true),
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
    final adm = isAdmin(widget.api.user?['role'] as String?, widget.api.perms);
    return Loader<Map>(
      reloadKey: v,
      load: () async => (await widget.api.call('GET', '/visitors')) as Map,
      builder: (c, d, reload) {
        final l = ((d['visitors'] as List?) ?? []).cast<Map>();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
            Row(children: [
              Expanded(child: Text(tf('Today: {n} inside', {'n': '${d['inside'] ?? 0}'}), style: const TextStyle(fontWeight: FontWeight.w700))),
              if (adm) PrimaryAction(t('Check in a visitor'), onPressed: checkIn, icon: const DirectionalIcon(Icons.login)),
            ]),
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
            if (l.isEmpty)
              EmptyBox(
                icon: Icons.groups_outlined,
                text: t('Nobody is signed in at the gate today.'),
                detail: t('A visitor you check in appears here with who they came to see.'),
                actionLabel: adm ? t('Check in a visitor') : null,
                onAction: adm ? checkIn : null,
              ),
            for (final x in l)
              Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                icon: Icons.badge_outlined,
                tint: infoTint,
                iconColor: infoColor,
                title: '${x['full_name']}',
                lines: [
                  if ('${x['purpose'] ?? ''}'.isNotEmpty) '${x['purpose']}',
                  [if ('${x['host'] ?? ''}'.isNotEmpty) '${x['host']}'],
                ],
                trailing: x['out_at'] != null && '${x['out_at']}'.isNotEmpty ? Pill(t('left'), color: ink2, icon: Icons.logout) : adm ? OutlinedButton(onPressed: () => out(x), child: Text(t('End visit'))) : Pill(t('inside'), color: warnColor, icon: Icons.login),
              )),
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
        PinnedStrip(child: Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(decoration: InputDecoration(hintText: t('Search name, employer or studies'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor), textInputAction: TextInputAction.search, onSubmitted: (v) => setState(() => q = v.trim())),
        )),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$q-$rev',
            load: () async => (await widget.api.call('GET', '/alumni?q=${Uri.encodeQueryComponent(q)}')) as Map,
            builder: (c, d, reload) {
              final l = ((d['alumni'] as List?) ?? []).cast<Map>();
              if (l.isEmpty) {
                return EmptyBox(
                  icon: Icons.school_outlined,
                  text: q.isEmpty ? t('No graduated student is recorded yet.') : t('Nothing matches this search.'),
                  detail: q.isEmpty ? t('Graduated students appear here once a class graduates.') : t('Clear the search to see every student.'),
                  onClear: q.isEmpty ? null : () => setState(() => q = ''),
                );
              }
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, navBarClearance), children: [
                  for (final a in l)
                    Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                        icon: Icons.school_outlined,
                        tint: infoTint,
                        iconColor: infoColor,
                        title: '${a['full_name']}',
                        lines: [[for (final x in [if (a['left_year'] != null) '${t('Left')} ${a['left_year']}', a['study'], a['employer'], a['email'], a['phone']]) if (x != null && '$x'.isNotEmpty) '$x']],
                        trailing: const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']) ? const Icon(Icons.edit_outlined, color: ink3) : null,
                        onTap: const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']) ? () => edit(a) : null,
                      )),
                ]),
              );
            },
          ),
        ),
      ]);
}
