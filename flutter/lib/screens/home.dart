import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../icons.dart';
import '../nav.dart';
import '../ui.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.api, this.onOpen});
  final Api api;

  /// Opens a place from the shortcuts. Home is a body inside the shell, so the shell does the moving.
  final void Function(String route)? onOpen;
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int rev = 0;
  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: rev,
        load: () async => (await widget.api.call('GET', '/dashboard')) as Map,
        builder: (c, d, reload) {
          final a = (d['attendance_today'] as Map?) ?? {};
          final marked = a.values.fold<num>(0, (x, y) => x + (y as num));
          // The first figure is the hero. The rest are rows with an icon tile.
          final rows = <(IconData, Color, Color, String, String)>[
            if (d['attendance_today'] != null) (Icons.how_to_reg_outlined, okColor, okTint, t('Present today (marked)'), '${(a['present'] ?? 0) + (a['late'] ?? 0)} / $marked'),
            if (d['open_applications'] != null) (Icons.assignment_outlined, warnColor, saffronTint, t('Open applications'), '${d['open_applications']}'),
            if (d['fees_outstanding_cents'] != null) (Icons.account_balance_wallet_outlined, infoColor, infoTint, t('Fees outstanding'), (d['fees_outstanding_cents'] / 100).toStringAsFixed(2)),
          ];
          final name = '${widget.api.user?['name'] ?? ''}';
          final role = '${widget.api.user?['role'] ?? ''}';
          final shortcuts = shortcutsFor(role, perms: widget.api.perms);
          return RefreshIndicator(
            onRefresh: reload,
            // 96 clears the floating bar under the shortcuts.
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 4, gutter, 96), children: [
              Rise(child: Padding(padding: const EdgeInsets.only(bottom: sp16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [if (name.isNotEmpty) Text(name, style: Theme.of(c).textTheme.labelMedium?.copyWith(color: ink2)), const SizedBox(height: 4), Text(t('Today'), style: Theme.of(c).textTheme.headlineMedium)]))),
              Rise(index: 1, child: HeroCard(eyebrow: t('Active students'), figure: '${d['students'] ?? 0}')),
              const SizedBox(height: sp16),
              if (rows.isEmpty)
                Rise(index: 2, child: Panel(children: [Text(t('Nothing else to show for your role today.'), style: Theme.of(c).textTheme.bodyLarge?.copyWith(color: ink2))]))
              else
                Rise(
                  index: 2,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: gutter, vertical: 6),
                    decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), boxShadow: cardShadow),
                    child: Column(children: [
                      for (var i = 0; i < rows.length; i++)
                        Container(
                          decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: lineColor))),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          child: Row(children: [
                            Container(width: 44, height: 44, decoration: BoxDecoration(color: rows[i].$3, borderRadius: BorderRadius.circular(13)), child: Icon(rows[i].$1, color: rows[i].$2)),
                            const SizedBox(width: 14),
                            Expanded(child: Text(rows[i].$4, style: Theme.of(c).textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600))),
                            const SizedBox(width: 8),
                            Text(rows[i].$5, style: const TextStyle(fontFamily: displayFont, fontSize: 19, fontWeight: FontWeight.w600, color: ink)),
                          ]),
                        ),
                    ]),
                  ),
                ),
              if (shortcuts.isNotEmpty) ...[
                Rise(index: 3, child: Padding(padding: const EdgeInsets.fromLTRB(4, sp24, 4, sp8), child: Text(t('Shortcuts'), style: Theme.of(c).textTheme.titleMedium))),
                Rise(
                  index: 4,
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    for (var i = 0; i < shortcuts.length; i++) ...[
                      if (i > 0) const SizedBox(width: 8),
                      Expanded(
                        child: Semantics(
                          button: true,
                          label: t(destLabel(shortcuts[i], role)),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(rCard),
                            onTap: widget.onOpen == null ? null : () => widget.onOpen!(shortcuts[i].route),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6),
                              decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), boxShadow: cardShadow),
                              child: Column(children: [
                                Container(width: 40, height: 40, decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(12)), child: Icon(navIcon(shortcuts[i].route), size: 20, color: brandDark)),
                                const SizedBox(height: 8),
                                Text(t(destLabel(shortcuts[i], role)), textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: Theme.of(c).textTheme.labelSmall?.copyWith(color: ink, fontSize: 11.5)),
                              ]),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ]),
                ),
              ],
            ]),
          );
        },
      );
}
