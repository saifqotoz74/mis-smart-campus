import 'export_screen.dart';
import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'forms.dart';

/// The word a staff job goes by on screen.
String staffRoleWord(String role) => switch (role) {
      'nurse' => 'Nurse',
      'librarian' => 'Librarian',
      'accounts' => 'Accounts',
      _ => role,
    };

/// Admin: branches to read, and users who can be disabled or enabled (disabling asks first).
/// Admins can add users, a super admin can add branches. CSV export is not in the app yet.
class AdminScreen extends StatefulWidget {
  const AdminScreen({super.key, required this.api});
  final Api api;
  @override
  State<AdminScreen> createState() => _AdminScreenState();
}

class _AdminScreenState extends State<AdminScreen> {
  int v = 0;
  String? err;

  Future<Map> load() async {
    final role = widget.api.user?['role'];
    final org = role == 'super_admin' || role == 'executive';
    final adm = role == 'super_admin' || role == 'branch_admin';
    return {
      'branches': org ? (await widget.api.call('GET', '/branches') as Map)['branches'] : [],
      'users': adm ? (await widget.api.call('GET', '/users') as Map)['users'] : [],
      'staff': adm ? await staffList() : [],
    };
  }

  /// An older server may not know about staff accounts yet; the rest of this screen still works.
  Future<List> staffList() async {
    try {
      return (((await widget.api.call('GET', '/staff-accounts')) as Map)['accounts'] as List?) ?? [];
    } catch (_) {
      return [];
    }
  }

  Future<void> toggle(Map u) async {
    final on = u['active'] == 1 || u['active'] == true;
    if (on && !await confirm(context, 'Disable this user?', '${u['name']}: ${t('They will be signed out and cannot sign in until you enable them again.')}', ok: 'Disable')) return;
    try {
      await widget.api.call('PATCH', '/users/${u['id']}', body: {'active': on ? 0 : 1});
      if (mounted) {
        showMsg(context, t(on ? 'Disabled.' : 'Enabled.'));
        setState(() {
          err = null;
          v++;
        });
      }
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  /// A nurse, a librarian or an accounts clerk: same idea as a user, its own account table.
  Future<void> toggleStaff(Map x) async {
    final on = x['active'] == 1 || x['active'] == true;
    if (on && !await confirm(context, 'Stop this staff account?', '${x['name']}: ${t('They will be signed out and cannot sign in until you enable them again.')}', ok: 'Disable')) return;
    try {
      await widget.api.call('PATCH', '/staff-accounts/${x['id']}', body: {'active': on ? 0 : 1});
      if (mounted) {
        showMsg(context, t(on ? 'Disabled.' : 'Enabled.'));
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
      ('New user', Icons.person_add, () => userForm(a)),
      ('New staff account', Icons.badge_outlined, () => staffForm(a)),
      if (a.user?['role'] == 'super_admin') ('New branch', Icons.apartment, () => branchForm(a)),
    ]);
    if (ok && mounted) setState(() => v++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']) ? primaryFab(t('Add'), icon: const Icon(Icons.add), onPressed: add) : null,
        body: _body(),
      );

  Widget _body() => Loader<Map>(
        reloadKey: v,
        load: load,
        builder: (c, d, reload) {
          final b = ((d['branches'] as List?) ?? []).cast<Map>();
          final u = ((d['users'] as List?) ?? []).cast<Map>();
          final st = ((d['staff'] as List?) ?? []).cast<Map>();
          final me = widget.api.user?['id'];
          if (b.isEmpty && u.isEmpty && st.isEmpty) return EmptyBox(icon: Icons.admin_panel_settings_outlined, text: t('No user or branch is listed for your role.'), detail: t('A user you add here can sign in once you give them a role and a branch.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: EdgeInsets.fromLTRB(gutter, gutter, gutter, fabClearance(c)), children: [
              if (err != null) InlineError(err!),
              Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.download_outlined, tint: infoTint, iconColor: infoColor, title: t('Export CSV'), trailing: const Icon(forwardChevron, color: ink3), onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => ExportScreen(api: widget.api))))),
              if (b.isNotEmpty) SectionTitle(t('Branches')),
              for (final x in b) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.apartment_outlined, tint: infoTint, iconColor: infoColor, title: '${x['code']} ${x['name']}', lines: ['${x['city'] ?? ''}'], trailing: x['active'] == 1 || x['active'] == true ? Pill(t('Active'), color: okColor, icon: Icons.check_circle) : Pill(t('Closed'), color: badColor, icon: Icons.block))),
              if (u.isNotEmpty) SectionTitle(t('Users')),
              for (final x in u)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.admin_panel_settings_outlined,
                    title: '${x['name']}',
                    lines: [['${x['username']}', t('${x['role']}'.replaceAll('_', ' ')), if ('${x['branch_code'] ?? ''}'.isNotEmpty) '${x['branch_code']}']],
                    trailing: x['id'] == me
                        ? null
                        : (x['active'] == 1 || x['active'] == true)
                            ? OutlinedButton(onPressed: () => toggle(x), child: Text(t('Disable')))
                            : FilledButton(onPressed: () => toggle(x), child: Text(t('Enable'))),
                  )),
              if (st.isNotEmpty) SectionTitle(t('Staff accounts')),
              for (final x in st)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.badge_outlined,
                    title: '${x['name']}',
                    lines: [['${x['username']}', t(staffRoleWord('${x['role']}'))]],
                    trailing: (x['active'] == 1 || x['active'] == true)
                        ? OutlinedButton(onPressed: () => toggleStaff(x), child: Text(t('Disable')))
                        : FilledButton(onPressed: () => toggleStaff(x), child: Text(t('Enable'))),
                  )),
            ]),
          );
        },
      );
}
