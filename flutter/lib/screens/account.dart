import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, required this.api, required this.onSignedOut});
  final Api api;
  final VoidCallback onSignedOut;
  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  int version = 0;
  final cur = TextEditingController(), neu = TextEditingController(), neu2 = TextEditingController();
  String? pwErr;
  bool busy = false;

  Future<void> changePw() async {
    if (neu.text.length < 8) return setState(() => pwErr = t('Password must be at least 8 characters'));
    if (neu.text != neu2.text) return setState(() => pwErr = t('The two new passwords are not the same.'));
    setState(() {
      busy = true;
      pwErr = null;
    });
    try {
      await widget.api.call('POST', '/password', body: {'current_password': cur.text, 'new_password': neu.text});
      cur.clear();
      neu.clear();
      neu2.clear();
      if (mounted) {
        setState(() {
          busy = false;
          version++;
        });
        showMsg(context, t('Password changed. Your other devices were signed out.'));
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        pwErr = niceError(e);
      });
    }
  }

  Future<void> revokeOthers() async {
    if (!await confirm(context, 'Sign out other devices?', 'Every other device will need to sign in again.', ok: 'Sign out')) return;
    try {
      await widget.api.call('POST', '/sessions/revoke-others', body: {});
      if (mounted) {
        setState(() => version++);
        showMsg(context, t('Other devices were signed out.'));
      }
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final u = widget.api.user ?? {};
    return ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
      Rise(child: Panel(children: [
        Row(children: [
          CircleAvatar(radius: 28, backgroundColor: brandTint, child: Text('${u['name'] ?? '?'}'.isEmpty ? '?' : String.fromCharCode('${u['name']}'.runes.first), style: const TextStyle(color: brandDark, fontSize: 22, fontWeight: FontWeight.w700))),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${u['name'] ?? ''}', style: const TextStyle(fontFamily: displayFont, fontWeight: FontWeight.w600, fontSize: 19)), Text(t('${u['role']}'.replaceAll('_', ' ')), style: const TextStyle(color: ink2))])),
        ]),
      ])),
      SectionTitle(t('Language')),
      Panel(children: [
        SegmentedButton<bool>(
          segments: const [ButtonSegment(value: true, label: Text('العربية')), ButtonSegment(value: false, label: Text('English'))],
          selected: {I18n.i.ar},
          onSelectionChanged: (v) => I18n.i.setArabic(v.first),
        ),
      ]),
      SectionTitle(t('Change password')),
      Panel(children: [
        TextField(controller: cur, obscureText: true, decoration: InputDecoration(labelText: t('Current password'))),
        const SizedBox(height: gapCard),
        TextField(controller: neu, obscureText: true, decoration: InputDecoration(labelText: t('New password'), helperText: t('At least 8 characters'))),
        const SizedBox(height: gapCard),
        TextField(controller: neu2, obscureText: true, decoration: InputDecoration(labelText: t('New password again'))),
        if (pwErr != null) Padding(padding: const EdgeInsets.only(top: 8), child: InlineError(pwErr!)),
        const SizedBox(height: gapCard),
        PrimaryAction(t('Change password'), onPressed: busy ? null : changePw, expand: true),
      ]),
      SectionTitle(t('Devices signed in')),
      Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/sessions')) as Map,
        builder: (c, d, _) {
          final l = ((d['sessions'] as List?) ?? []).cast<Map>();
          return Panel(children: [
            if (l.length <= 1) Text(t('No other devices.'), style: const TextStyle(color: ink2)),
            for (final s in l)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(children: [
                  Icon(s['current'] == true ? Icons.smartphone : Icons.devices_other, color: s['current'] == true ? okColor : ink3, semanticLabel: s['current'] == true ? t('This device') : null),
                  const SizedBox(width: 10),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    PhraseLine([deviceLabel('${s['device'] ?? ''}'), if (s['current'] == true) t('This device')], style: const TextStyle(fontSize: 13)),
                    Text(niceWhen('${s['created_at'] ?? ''}'), style: const TextStyle(fontSize: 13)),
                  ])),
                ]),
              ),
            if (l.length > 1) Align(alignment: AlignmentDirectional.centerStart, child: TextButton.icon(onPressed: revokeOthers, icon: const DirectionalIcon(Icons.logout), label: Text(t('Sign out other devices')))),
          ]);
        },
      ),
      const SizedBox(height: 16),
      SecondaryAction(t('Sign out'), onPressed: () async {
          await widget.api.logout();
          widget.onSignedOut();
        }, icon: const DirectionalIcon(Icons.logout), expand: true),
      const SizedBox(height: 24),
    ]);
  }
}
