import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

(String, Color) eventState(String s) => switch (s) {
      'open' => ('Open', okColor),
      'closed' => ('Closed', warnColor),
      _ => ('Cancelled', badColor),
    };

/// Parents and students see their own events (register, cancel). Staff see the school's events.
class EventsScreen extends StatelessWidget {
  const EventsScreen({super.key, required this.api});
  final Api api;
  bool get mine => const ['parent', 'student'].contains(api.user?['role']);
  @override
  Widget build(BuildContext context) => mine ? _MyEvents(api: api) : _StaffEvents(api: api);
}

class _StaffEvents extends StatelessWidget {
  const _StaffEvents({required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/events')) as Map,
        builder: (c, d, reload) {
          final l = ((d['events'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.event_outlined, text: t('No event is scheduled yet.'), detail: t('Events the school schedules appear here with their date.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final e = l[i];
                final st = eventState('${e['status']}');
                final cap = (e['capacity'] as num?) ?? 0;
                return Rise(index: i < 6 ? i : 0, child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(rCard),
                    onTap: () async {
                      await Navigator.push(c, MaterialPageRoute(builder: (_) => EventScreen(api: api, id: e['id'] as int)));
                      reload();
                    },
                    child: Panel(children: [
                      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Container(width: 44, height: 44, decoration: BoxDecoration(color: saffronTint, borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.event_outlined, color: warnColor)),
                        const SizedBox(width: 12),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${e['title']}', style: Theme.of(c).textTheme.titleMedium),
                          const SizedBox(height: 2),
                          PhraseLine([niceDay('${e['held_on']}'), if ('${e['location'] ?? ''}'.isNotEmpty) '${e['location']}'], style: const TextStyle(color: ink2)),
                        ])),
                        Pill(t(st.$1), color: st.$2),
                      ]),
                      const Divider(height: 28),
                      Wrap(spacing: 14, runSpacing: 6, children: [
                        Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.how_to_reg_outlined, size: 16, color: ink3), const SizedBox(width: 6), Text('${tf('{r} registered', {'r': '${e['registered'] ?? 0}'})}${cap > 0 ? ' / $cap' : ''}')]),
                        Row(mainAxisSize: MainAxisSize.min, children: [const DirectionalIcon(Icons.login, size: 16, color: ink3), const SizedBox(width: 6), Text(tf('{n} checked in', {'n': '${e['checked_in'] ?? 0}'}))]),
                      ]),
                    ]),
                  ),
                ));
              },
            ),
          );
        },
      );
}

class EventScreen extends StatefulWidget {
  const EventScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  State<EventScreen> createState() => _EventScreenState();
}

class _EventScreenState extends State<EventScreen> {
  int version = 0;

  Future<void> checkIn(Map r) async {
    try {
      await widget.api.call('POST', '/events/${widget.id}/checkin', body: {'student_id': r['student_id']});
      if (mounted) {
        setState(() => version++);
        showMsg(context, tf('{n} checked in.', {'n': '${r['full_name']}'}));
      }
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  Future<void> setStatus(String s) async {
    final ok = await confirm(context, t(s == 'open' ? 'Open registration?' : s == 'closed' ? 'Close registration?' : 'Cancel this event?'), t('Families will see the change.'), ok: t('Yes'));
    if (!ok) return;
    try {
      await widget.api.call('POST', '/events/${widget.id}/status', body: {'status': s});
      if (mounted) setState(() => version++);
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Events'))),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => (await widget.api.call('GET', '/events/${widget.id}')) as Map,
          builder: (c, d, reload) {
            final e = d['event'] as Map;
            final regs = ((d['registrations'] as List?) ?? []).cast<Map>();
            final st = eventState('${e['status']}');
            final canWrite = const ['super_admin', 'branch_admin'].contains(widget.api.user?['role']) || widget.api.user?['role'] == 'teacher';
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Panel(children: [
                  Text('${e['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  PhraseLine([niceDay('${e['held_on']}'), if ('${e['location'] ?? ''}'.isNotEmpty) '${e['location']}'], style: const TextStyle(color: ink2)),
                  if ('${e['description'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${e['description']}')),
                  const SizedBox(height: 8),
                  Pill(t(st.$1), color: st.$2),
                ]),
                if (canWrite)
                  Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Wrap(spacing: 8, runSpacing: gapCard, children: [
                      if (e['status'] != 'open') OutlinedButton(onPressed: () => setStatus('open'), child: Text(t('Open registration'))),
                      if (e['status'] == 'open') OutlinedButton(onPressed: () => setStatus('closed'), child: Text(t('Close registration'))),
                      if (e['status'] != 'cancelled') OutlinedButton(onPressed: () => setStatus('cancelled'), child: Text(t('Cancel event'))),
                    ]),
                  ),
                SectionTitle(t('Registered')),
                if (regs.isEmpty) Text(t('Nobody has registered for this event yet.')),
                for (final r in regs)
                  Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                      icon: Icons.person_outline,
                      title: '${r['full_name']}',
                      lines: ['${r['student_no']}'],
                      trailing: '${r['checked_in_at'] ?? ''}'.isNotEmpty
                          ? Pill(t('Checked in'), color: okColor, icon: Icons.check_circle)
                          : (canWrite ? OutlinedButton(onPressed: () => checkIn(r), child: Text(t('Check in'))) : null),
                    )),
              ]),
            );
          },
        ),
      );
}

class _MyEvents extends StatefulWidget {
  const _MyEvents({required this.api});
  final Api api;
  @override
  State<_MyEvents> createState() => _MyEventsState();
}

class _MyEventsState extends State<_MyEvents> {
  int version = 0;

  Future<void> act(Map e, Map child, bool register) async {
    if (!register) {
      final ok = await confirm(context, t('Cancel registration?'), '${atomName('${child['full_name']}')} · ${e['title']}', ok: t('Yes'));
      if (!ok) return;
    }
    try {
      if (register) {
        await widget.api.call('POST', '/my/events/${e['id']}/register', body: {'student_id': child['id']});
      } else {
        await widget.api.call('DELETE', '/my/events/${e['id']}/register/${child['id']}');
      }
      if (mounted) {
        setState(() => version++);
        showMsg(context, register ? t('Registered.') : t('Registration cancelled.'));
      }
    } catch (x) {
      if (mounted) showMsg(context, niceError(x), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/my/events')) as Map,
        builder: (c, d, reload) {
          final kids = ((d['children'] as List?) ?? []).cast<Map>();
          if (kids.every((k) => ((k['events'] as List?) ?? []).isEmpty)) return EmptyBox(icon: Icons.event_outlined, text: t('No event is scheduled yet.'), detail: t('When the school plans one, it appears here with the date.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, navBarClearance), children: [
              for (final k in kids) ...[
                SectionTitle('${k['student']['full_name']}'),
                for (final e in ((k['events'] as List?) ?? []).cast<Map>())
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${e['title']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        PhraseLine([niceDay('${e['held_on']}'), if ('${e['location'] ?? ''}'.isNotEmpty) '${e['location']}'], style: const TextStyle(color: ink2)),
                        const SizedBox(height: 8),
                        Row(children: [
                          if (e['attended'] == true) Pill(t('Attended'), color: okColor, icon: Icons.check_circle) else if (e['registered'] == true) Pill(t('Registered'), color: infoColor),
                          const Spacer(),
                          if (e['registered'] != true && e['status'] == 'open') FilledButton(onPressed: () => act(e, k['student'] as Map, true), child: Text(t('Register'))),
                          if (e['registered'] == true && e['attended'] != true) TextButton(onPressed: () => act(e, k['student'] as Map, false), child: Text(t('Cancel'))),
                        ]),
                      ]),
                    ),
                  ),
              ],
            ]),
          );
        },
      );
}
