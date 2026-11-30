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
          if (l.isEmpty) return EmptyBox(icon: Icons.directions_bus_outlined, text: t('No routes yet.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.all(12),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (c, i) {
                final r = l[i];
                return Card(
                  margin: EdgeInsets.zero,
                  child: ListTile(
                    minVerticalPadding: 12,
                    leading: const Icon(Icons.directions_bus),
                    title: Text('${r['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${r['plate'] ?? ''}${'${r['driver_name'] ?? ''}'.isEmpty ? '' : ' · ${r['driver_name']}'}'),
                    trailing: Pill(tf('{n} riders', {'n': '${r['riders'] ?? 0}'}), color: infoColor),
                    onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => RouteScreen(api: api, id: r['id'] as int))),
                  ),
                );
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
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Panel(children: [
                  Text('${r['name']}', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                  if ('${r['plate'] ?? ''}'.isNotEmpty) Text('${t('Plate')}: ${r['plate']}'),
                  if ('${r['driver_name'] ?? ''}'.isNotEmpty) Text('${t('Driver')}: ${r['driver_name']}${'${r['driver_phone'] ?? ''}'.isEmpty ? '' : ' · ${r['driver_phone']}'}'),
                ]),
                SectionTitle(t('Stops')),
                if (stops.isEmpty) Text(t('No stops yet.')),
                for (final s in stops) Card(child: ListTile(leading: CircleAvatar(radius: 14, child: Text('${s['seq']}')), title: Text('${s['name']}'), trailing: Text('${s['pickup_time']}'))),
                SectionTitle(t('Riders')),
                if (riders.isEmpty) Text(t('No riders yet.')),
                for (final x in riders)
                  Card(
                    child: ListTile(
                      title: Text('${x['full_name']}'),
                      subtitle: Text('${x['student_no']} · ${x['stop']}'),
                      trailing: '${x['today'] ?? ''}'.isEmpty ? null : Pill(t('Boarded today'), color: okColor, icon: Icons.check_circle),
                    ),
                  ),
              ]),
            );
          },
        ),
      );
}
