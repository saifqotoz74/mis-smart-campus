import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => FutureBuilder(
        future: api.call('GET', '/dashboard'),
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (s.hasError) return ErrorBox(message: niceError(s.error!));
          final d = s.data as Map;
          final a = (d['attendance_today'] as Map?) ?? {};
          final marked = a.values.fold<num>(0, (x, y) => x + (y as num));
          final stats = <List<String>>[
            [t('Active students'), '${d['students']}'],
            if (d['attendance_today'] != null) [t('Present today (marked)'), '${(a['present'] ?? 0) + (a['late'] ?? 0)} / $marked'],
            if (d['open_applications'] != null) [t('Open applications'), '${d['open_applications']}'],
            if (d['fees_outstanding_cents'] != null) [t('Fees outstanding'), (d['fees_outstanding_cents'] / 100).toStringAsFixed(2)],
          ];
          return ListView(padding: const EdgeInsets.all(16), children: [
            Text(t('Today'), style: Theme.of(c).textTheme.headlineSmall),
            for (final r in stats) Card(child: ListTile(title: Text(r[1], style: Theme.of(c).textTheme.headlineSmall), subtitle: Text(r[0]))),
          ]);
        },
      );
}
