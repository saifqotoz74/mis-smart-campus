import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui.dart';

/// Icon and tint per notification kind. The server sends the kind with each row.
(IconData, Color, Color) kindStyle(String kind) {
  switch (kind) {
    case 'emergency':
      return (Icons.warning_amber_rounded, badColor, badTint);
    case 'clinic':
      return (Icons.medical_services_outlined, badColor, badTint);
    case 'absent':
    case 'late':
    case 'fees':
    case 'approval':
      return (Icons.warning_amber_outlined, warnColor, saffronTint);
    case 'homework':
      return (Icons.assignment_outlined, brand, brandTint);
    case 'chat':
      return (Icons.chat_bubble_outline, brand, brandTint);
    case 'lms':
      return (Icons.menu_book_outlined, brand, brandTint);
    case 'transport':
      return (Icons.directions_bus_outlined, infoColor, infoTint);
    case 'announcement':
    default:
      return (Icons.campaign_outlined, infoColor, infoTint);
  }
}

/// The bell in the app bar. Polls the unread count every 60 seconds and opens the notifications screen.
class NotificationBell extends StatefulWidget {
  const NotificationBell({super.key, required this.api});
  final Api api;
  @override
  State<NotificationBell> createState() => NotificationBellState();
}

class NotificationBellState extends State<NotificationBell> {
  Timer? timer;
  int unread = 0;

  @override
  void initState() {
    super.initState();
    refresh();
    timer = Timer.periodic(const Duration(seconds: 60), (_) => refresh());
  }

  Future<void> refresh() async {
    try {
      final j = await widget.api.call('GET', '/notifications') as Map;
      if (mounted) setState(() => unread = (j['unread'] as num?)?.toInt() ?? 0);
    } catch (_) {}
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: t('Notifications'),
      onPressed: () async {
        await Navigator.push(context, MaterialPageRoute(builder: (_) => NotificationsScreen(api: widget.api)));
        refresh();
      },
      // The badge used to run into the translate icon and clip at two digits.
      icon: Badge(
        isLabelVisible: unread > 0,
        label: Text(unread > 99 ? '99+' : '$unread', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, height: 1.1)),
        child: const Icon(Icons.notifications_outlined),
      ),
    );
  }
}

/// In-app notifications: emergency alerts first (acknowledge once), then the latest 50 notices.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.api});
  final Api api;
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  int version = 0;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(t('Notifications'))),
      body: Loader<List>(
        reloadKey: version,
        load: () async {
          final n = await widget.api.call('GET', '/notifications') as Map;
          List alerts = const [];
          try {
            alerts = (await widget.api.call('GET', '/my/alerts') as Map)['alerts'] as List;
          } catch (_) {}
          return [n, alerts];
        },
        builder: (c, d, reload) {
          final n = d[0] as Map;
          final items = (n['notifications'] as List).cast<Map>();
          final unread = (n['unread'] as num?)?.toInt() ?? 0;
          final alerts = (d[1] as List).cast<Map>().where((a) => a['acked'] == null).toList();
          if (items.isEmpty && alerts.isEmpty) {
            return EmptyBox(icon: Icons.notifications_none, text: t('No notifications yet.'), detail: t('Announcements, fee reminders and messages from the school appear here.'));
          }
          return RefreshIndicator(
            onRefresh: () async => setState(() => version++),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 40),
              children: [
                if (alerts.isNotEmpty) ...[
                  SectionTitle(t('Emergency alerts')),
                  for (final a in alerts)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(color: badTint, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: badColor, width: 1.5)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            const Icon(Icons.warning_amber_rounded, color: badColor),
                            const SizedBox(width: 8),
                            Expanded(child: MixedText('${a['title']}', style: Theme.of(c).textTheme.titleSmall)),
                          ]),
                          if ('${a['body'] ?? ''}'.isNotEmpty) ...[const SizedBox(height: 6), MixedText('${a['body']}', style: Theme.of(c).textTheme.bodyMedium)],
                          const SizedBox(height: 10),
                          FilledButton.icon(
                            style: FilledButton.styleFrom(backgroundColor: badColor, minimumSize: const Size(0, 44)),
                            onPressed: () async {
                              await widget.api.call('POST', '/my/alerts/${a['id']}/ack', body: const {});
                              setState(() => version++);
                            },
                            icon: const Icon(Icons.check),
                            label: Text(t('I got it')),
                          ),
                        ]),
                      ),
                    ),
                ],
                if (items.isNotEmpty)
                  SectionTitle(
                    t('Latest'),
                    trailing: unread > 0
                        ? TextButton(
                            onPressed: () async {
                              await widget.api.call('POST', '/notifications/read', body: const {});
                              setState(() => version++);
                            },
                            child: Text(t('Mark all read')),
                          )
                        : null,
                  ),
                for (var i = 0; i < items.length; i++)
                  Rise(
                    index: i < 8 ? i : 0,
                    child: _NoticeRow(x: items[i]),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _NoticeRow extends StatelessWidget {
  const _NoticeRow({required this.x});
  final Map x;
  @override
  Widget build(BuildContext context) {
    final unread = '${x['read_at'] ?? ''}'.isEmpty;
    final (icon, color, tint) = kindStyle('${x['kind'] ?? ''}');
    final raw = '${x['created_at'] ?? ''}';
    final when = niceWhen(raw);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Container(
        constraints: const BoxConstraints(minHeight: 68),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), border: Border.all(color: unread ? brand : lineColor, width: unread ? 1.5 : 1)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(width: 40, height: 40, decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(12)), child: Icon(icon, size: 20, color: color)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              MixedText('${x['title'] ?? ''}', style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: unread ? FontWeight.w700 : FontWeight.w500)),
              if ('${x['body'] ?? ''}'.isNotEmpty) ...[const SizedBox(height: 2), MixedText('${x['body']}', style: Theme.of(context).textTheme.bodySmall)],
              const SizedBox(height: 4),
              Text(when, style: Theme.of(context).textTheme.labelSmall),
            ]),
          ),
          if (unread) ...[const SizedBox(width: 8), Container(width: 9, height: 9, margin: const EdgeInsets.only(top: 5), decoration: const BoxDecoration(color: brand, shape: BoxShape.circle))],
        ]),
      ),
    );
  }
}
