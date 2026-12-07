import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'student_find.dart';

bool canIssueCard(String? role) => role == 'super_admin' || role == 'branch_admin';

/// Staff list filtered by a typed name or username. Parents never get cards.
List<Map> staffMatches(List<Map> users, String q) {
  final s = q.trim().toLowerCase();
  return users.where((u) => u['role'] != 'parent' && (u['active'] == null || u['active'] == 1 || u['active'] == true) && (s.isEmpty || '${u['name']}'.toLowerCase().contains(s) || '${u['username']}'.toLowerCase().contains(s))).take(30).toList();
}

/// Smart ID cards: who holds which card, look up a card by its code, issue a card, deactivate a card.
class SmartIdScreen extends StatefulWidget {
  const SmartIdScreen({super.key, required this.api});
  final Api api;
  @override
  State<SmartIdScreen> createState() => _SmartIdScreenState();
}

class _SmartIdScreenState extends State<SmartIdScreen> {
  final code = TextEditingController();
  String? found, err;
  bool busy = false;
  int rev = 0;

  @override
  void dispose() {
    code.dispose();
    super.dispose();
  }

  Future<void> lookup() async {
    final c = code.text.trim();
    if (c.isEmpty) return setState(() => err = t('Enter the card code.'));
    setState(() {
      busy = true;
      err = null;
      found = null;
    });
    try {
      final r = await widget.api.call('GET', '/smartid/lookup?code=${Uri.encodeQueryComponent(c)}') as Map;
      setState(() {
        busy = false;
        found = r['kind'] == 'student' ? '${r['name']} · ${r['student_no']} (${t('Student')})' : '${r['name']} (${t('Staff')})';
      });
    } catch (e) {
      setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  Future<void> issue() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => IssueCardScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => rev++);
  }

  Future<void> deactivateCard(Map x) async {
    final reason = TextEditingController();
    final go = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(t('Deactivate this card?')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('${x['holder'] ?? ''} · ${x['code']}\n${t('The card stops working at the gate right away.')}'),
          const SizedBox(height: gapCard),
          TextField(controller: reason, maxLength: 100, decoration: InputDecoration(labelText: t('Reason (lost, damaged...)'))),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(t('Cancel'))),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: badColor), onPressed: () => Navigator.pop(ctx, true), child: Text(t('Deactivate'))),
        ],
      ),
    );
    final why = reason.text.trim();
    if (go != true || !mounted) return;
    try {
      await widget.api.call('POST', '/smartid/${x['id']}/deactivate', body: {'reason': why});
      if (!mounted) return;
      showMsg(context, t('Card deactivated.'));
      setState(() => rev++);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canIssueCard(widget.api.user?['role'] as String?) ? primaryFab(t('Issue a card'), icon: const Icon(Icons.badge), onPressed: issue) : null,
        body: _list(),
      );

  Widget _list() => Loader<Map>(
        key: ValueKey(rev),
        load: () async => (await widget.api.call('GET', '/smartid')) as Map,
        builder: (c, d, reload) {
          final l = ((d['cards'] as List?) ?? []).cast<Map>();
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
              Row(children: [
                Expanded(child: TextField(controller: code, textInputAction: TextInputAction.search, onSubmitted: (_) => lookup(), decoration: InputDecoration(labelText: t('Card code'), filled: true, fillColor: cardColor))),
                const SizedBox(width: 8),
                SizedBox(height: 56, child: FilledButton(onPressed: busy ? null : lookup, child: Text(t('Look up')))),
              ]),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
              if (found != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineOk(found!)),
              SectionTitle(t('Cards')),
              if (canIssueCard(widget.api.user?['role'] as String?)) Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(t('Tap an active card to deactivate it.'), style: const TextStyle(color: ink2))),
              if (l.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 24),
                  child: EmptyBox(
                    icon: Icons.badge_outlined,
                    text: t('No card has been issued yet. A card you issue shows up here with its holder, its code and whether it is still active.'),
                  ),
                ),
              for (final x in l)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.badge_outlined,
                    tint: x['status'] == 'active' ? brandTint : const Color(0xFFF1E0DC),
                    iconColor: x['status'] == 'active' ? brandDark : badColor,
                    title: '${x['holder'] ?? ''}',
                    lines: ['${x['code']} · ${t(x['kind'] == 'staff' ? 'Staff' : 'Student')}'],
                    trailing: x['status'] == 'active' ? Pill(t('Active'), color: okColor, icon: Icons.check_circle) : Pill(t('Deactivated'), color: badColor, icon: Icons.block),
                    onTap: x['status'] == 'active' && canIssueCard(widget.api.user?['role'] as String?) ? () => deactivateCard(x) : null,
                  )),
            ]),
          );
        },
      );
}

/// Issue a card to a student or a staff member. A new card replaces the old one.
class IssueCardScreen extends StatefulWidget {
  const IssueCardScreen({super.key, required this.api});
  final Api api;
  @override
  State<IssueCardScreen> createState() => _IssueCardScreenState();
}

class _IssueCardScreenState extends State<IssueCardScreen> {
  bool staff = false;
  List<Map>? users;
  final q = TextEditingController();
  String? err;
  bool busy = false;

  @override
  void dispose() {
    q.dispose();
    super.dispose();
  }

  Future<void> loadStaff() async {
    try {
      final r = await widget.api.call('GET', '/users') as Map;
      if (mounted) setState(() => users = ((r['users'] as List?) ?? []).cast<Map>());
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> issue(String name, Map<String, dynamic> body) async {
    final ok = await confirm(context, 'Issue a new card?', '$name. ${t('Their current card, if they have one, stops working.')}', ok: 'Issue card');
    if (!ok) return;
    setState(() {
      busy = true;
      err = null;
    });
    try {
      final r = await widget.api.call('POST', '/smartid/issue', body: body) as Map;
      if (!mounted) return;
      await showDialog<void>(context: context, builder: (ctx) => AlertDialog(title: Text(t('Card issued')), content: Text('$name\n${t('Card code')}: ${r['code']}'), actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: Text(t('Done')))]));
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = staffMatches(users ?? [], q.text);
    return Scaffold(
      appBar: AppBar(title: Text(t('Issue a card'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, 96), children: [
        SegmentedButton<bool>(
          segments: [ButtonSegment(value: false, label: Text(t('Student'))), ButtonSegment(value: true, label: Text(t('Staff')))],
          selected: {staff},
          onSelectionChanged: (v) {
            setState(() => staff = v.first);
            if (staff && users == null) loadStaff();
          },
        ),
        const SizedBox(height: gapCard),
        if (!staff)
          StudentFinder(api: widget.api, onPick: (s) => busy ? null : issue('${s['full_name']}', {'student_id': s['id']}))
        else ...[
          TextField(controller: q, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: t('Search name'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor)),
          if (users == null && err == null) const Skeleton(),
          if (users != null && list.isEmpty)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(q.text.trim().isEmpty ? t('No student or staff record is available yet.') : t('No card matches this search.'), style: const TextStyle(color: ink2)),
            ),
          for (final u in list) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.badge_outlined, title: '${u['name']}', lines: ['${u['username']}'], onTap: busy ? null : () => issue('${u['name']}', {'user_id': u['id']}))),
        ],
        if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(err!)),
      ]),
    );
  }
}
