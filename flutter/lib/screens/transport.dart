import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Read-only: routes, stops, and today's boarding for each rider.
class TransportScreen extends StatelessWidget {
  const TransportScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await api.call('GET', '/transport/routes')) as Map,
        builder: (c, d, reload) {
          final l = ((d['routes'] as List?) ?? []).cast<Map>();
          if (l.isEmpty) return EmptyBox(icon: Icons.directions_bus_outlined, text: t('No bus route has been added yet.'), detail: t('Routes appear here once they are added, with their stops and riders.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final r = l[i];
                return Rise(index: i < 6 ? i : 0, child: InfoCard(
                  icon: Icons.directions_bus,
                  tint: infoTint,
                  iconColor: infoColor,
                  title: '${r['name']}',
                  lines: [['${r['plate'] ?? ''}', if ('${r['driver_name'] ?? ''}'.isNotEmpty) '${r['driver_name']}']],
                  trailing: Pill(countOf((r['riders'] as num?) ?? 0, one: '{n} rider', two: 'Two riders', many: '{n} riders'), icon: Icons.groups_outlined, color: infoColor),
                  onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => RouteScreen(api: api, id: r['id'] as int))),
                ));
              },
            ),
          );
        },
      );
}

class RouteScreen extends StatelessWidget {
  const RouteScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Transport'))),
        body: Loader<Map>(
          load: () async => (await api.call('GET', '/transport/routes/$id')) as Map,
          builder: (c, d, reload) {
            final r = d['route'] as Map;
            final stops = ((d['stops'] as List?) ?? []).cast<Map>();
            final riders = ((d['riders'] as List?) ?? []).cast<Map>();
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Panel(children: [
                  Text('${r['name']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                  if ('${r['plate'] ?? ''}'.isNotEmpty) Text('${t('Plate')}: ${r['plate']}'),
                  if ('${r['driver_name'] ?? ''}'.isNotEmpty) PhraseLine(['${t('Driver')}: ${r['driver_name']}', if ('${r['driver_phone'] ?? ''}'.isNotEmpty) '${r['driver_phone']}']),
                ]),
                SectionTitle(t('Stops')),
                if (stops.isEmpty) Text(t('No stops yet.')),
                for (final s in stops) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.place_outlined, tint: infoTint, iconColor: infoColor, tileText: '${s['seq']}', title: '${s['name']}', trailing: Pill('${s['pickup_time']}', icon: Icons.schedule, color: infoColor))),
                SectionTitle(t('Riders')),
                if (riders.isEmpty) Text(t('No riders yet.')),
                for (final x in riders)
                  Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                      icon: Icons.person_outline,
                      title: '${x['full_name']}',
                      lines: [['${x['student_no']}', '${x['stop']}']],
                      trailing: '${x['today'] ?? ''}'.isEmpty ? null : Pill(t('Boarded today'), color: okColor, icon: Icons.check_circle),
                    )),
              ]),
            );
          },
        ),
      );
}
