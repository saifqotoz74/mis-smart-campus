import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

const audiences = ['all', 'parents', 'staff', 'students'];
String audienceText(String a) => switch (a) {
      'parents' => 'Parents',
      'staff' => 'Staff',
      'students' => 'Students',
      'class' => 'One class',
      _ => 'Everyone',
    };

/// Sent announcements with delivery counts, and a form to send a new one (in the app, not SMS or email).
class CommsScreen extends StatefulWidget {
  const CommsScreen({super.key, required this.api});
  final Api api;
  @override
  State<CommsScreen> createState() => _CommsScreenState();
}

class _CommsScreenState extends State<CommsScreen> {
  int version = 0;

  bool get canWrite => const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']);

  Future<void> compose() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ComposeScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => version++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canWrite ? FloatingActionButton.extended(onPressed: compose, icon: const Icon(Icons.campaign_outlined), label: Text(t('New announcement'))) : null,
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/comms/messages')) as Map,
          builder: (c, d, reload) {
            final l = ((d['messages'] as List?) ?? []).cast<Map>();
            if (l.isEmpty) return EmptyBox(icon: Icons.campaign_outlined, text: t('No announcements yet.'));
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
                itemCount: l.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (c, i) {
                  final m = l[i];
                  final st = (m['stats'] as Map?) ?? {};
                  final emergency = m['kind'] == 'emergency';
                  return Panel(children: [
                    Row(children: [
                      Expanded(child: Text('${m['title']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
                      if (emergency) Pill(t('Emergency'), color: badColor, icon: Icons.warning_amber_rounded),
                    ]),
                    const SizedBox(height: 4),
                    Text('${m['body']}'),
                    const SizedBox(height: 8),
                    Text('${t(audienceText('${m['audience']}'))} · ${m['by']} · ${'${m['created_at']}'.split('T').first}', style: const TextStyle(color: Colors.black54, fontSize: 12)),
                    Text('${tf('{n} read', {'n': '${st['in_app_read'] ?? 0}'})} · ${tf('{n} confirmed', {'n': '${st['acknowledged'] ?? 0}'})}', style: const TextStyle(color: Colors.black54, fontSize: 12)),
                  ]);
                },
              ),
            );
          },
        ),
      );
}

class ComposeScreen extends StatefulWidget {
  const ComposeScreen({super.key, required this.api});
  final Api api;
  @override
  State<ComposeScreen> createState() => _ComposeScreenState();
}

class _ComposeScreenState extends State<ComposeScreen> {
  final title = TextEditingController(), body = TextEditingController();
  String audience = 'all';
  bool emergency = false, busy = false;
  String? err;

  @override
  void dispose() {
    title.dispose();
    body.dispose();
    super.dispose();
  }

  Future<void> send() async {
    if (title.text.trim().isEmpty || body.text.trim().isEmpty) return setState(() => err = t('Write a title and a message.'));
    final ok = await confirm(context, t(emergency ? 'Send this emergency alert?' : 'Send this announcement?'), '${t('To')}: ${t(audienceText(audience))}. ${t('It cannot be taken back.')}', ok: t('Send'));
    if (!ok) return;
    setState(() {
      busy = true;
      err = null;
    });
    try {
      final r = await widget.api.call('POST', '/comms/send', body: {'title': title.text.trim(), 'body': body.text.trim(), 'audience': audience, 'kind': emergency ? 'emergency' : 'announcement'}) as Map;
      if (mounted) {
        showMsg(context, tf('Sent to {n} people.', {'n': '${r['recipients']}'}));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('New announcement'))),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          Pick<String>(label: t('To'), value: audience, items: [for (final a in audiences) DropdownMenuItem(value: a, child: Text(t(audienceText(a))))], onChanged: (v) => setState(() => audience = v ?? 'all')),
          const SizedBox(height: 12),
          TextField(controller: title, maxLength: 120, decoration: InputDecoration(labelText: t('Title'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
          const SizedBox(height: 4),
          TextField(controller: body, maxLines: 6, maxLength: 2000, decoration: InputDecoration(labelText: t('Message'), alignLabelWithHint: true, border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
          SwitchListTile(value: emergency, onChanged: (v) => setState(() => emergency = v), title: Text(t('Emergency alert')), contentPadding: EdgeInsets.zero),
          if (err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(err!, style: const TextStyle(color: badColor))),
          SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : send, child: Text(t('Send')))),
        ]),
      );
}
