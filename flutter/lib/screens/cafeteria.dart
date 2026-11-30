import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Read-only: last 30 days of sales, best sellers and the menu. Sales and top-ups are not in the app.
class CafeteriaScreen extends StatelessWidget {
  const CafeteriaScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Column(children: [
          Material(color: Colors.white, child: TabBar(tabs: [Tab(text: t('Sales')), Tab(text: t('Menu'))])),
          Expanded(
            child: TabBarView(children: [
              Loader<Map>(
                load: () async => (await api.call('GET', '/cafeteria/analytics')) as Map,
                builder: (c, d, reload) {
                  final daily = ((d['daily'] as List?) ?? []).cast<Map>();
                  final top = ((d['top_items'] as List?) ?? []).cast<Map>();
                  final total = daily.fold<num>(0, (a, x) => a + ((x['sales_cents'] as num?) ?? 0));
                  final tx = daily.fold<num>(0, (a, x) => a + ((x['tx'] as num?) ?? 0));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView(padding: const EdgeInsets.all(12), children: [
                      Row(children: [
                        StatTile(money(total), t('Sales, 30 days'), color: okColor),
                        StatTile('$tx', t('Purchases')),
                        StatTile(money(d['wallet_liability_cents'] as num?), t('In wallets'), color: warnColor),
                      ]),
                      SectionTitle(t('Best sellers')),
                      if (top.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No sales yet.'))),
                      for (final x in top) Card(child: ListTile(title: Text('${x['name']}'), subtitle: Text(money(x['revenue_cents'] as num?)), trailing: Pill('× ${x['qty']}', color: infoColor))),
                      SectionTitle(t('Days')),
                      for (final x in daily.reversed) Card(child: ListTile(dense: true, title: Text('${x['day']}'), trailing: Text(money(x['sales_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w700)))),
                    ]),
                  );
                },
              ),
              Loader<Map>(
                load: () async => (await api.call('GET', '/cafeteria/menu')) as Map,
                builder: (c, d, reload) {
                  final l = ((d['items'] as List?) ?? []).cast<Map>();
                  if (l.isEmpty) return EmptyBox(icon: Icons.restaurant_menu, text: t('The menu is empty.'));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: l.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (c, i) {
                        final x = l[i];
                        final on = x['active'] == 1 || x['active'] == true;
                        final al = '${x['allergens'] ?? ''}';
                        return Card(
                          margin: EdgeInsets.zero,
                          child: ListTile(
                            title: Text('${x['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('${x['category'] ?? ''}${al.isEmpty ? '' : '\n${t('Allergens')}: $al'}'),
                            isThreeLine: al.isNotEmpty,
                            trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                              Text(money(x['price_cents'] as num?), style: const TextStyle(fontWeight: FontWeight.w800)),
                              if (!on) Pill(t('Hidden'), color: warnColor),
                            ]),
                          ),
                        );
                      },
                    ),
                  );
                },
              ),
            ]),
          ),
        ]),
      );
}
