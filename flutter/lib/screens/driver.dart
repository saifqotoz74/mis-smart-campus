import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// The bus in a driver's hand. A driver is not one of the eight user roles the school signs in
/// with, so this screen signs in against the driver endpoints and keeps that token to itself: the
/// school session the rest of the app uses is never touched.
class DriverLoginScreen extends StatefulWidget {
  const DriverLoginScreen({super.key, required this.api, this.notice = ''});
  final Api api;

  /// Why the driver is here again, shown where an error would be.
  final String notice;
  @override
  State<DriverLoginScreen> createState() => _DriverLoginScreenState();
}

class _DriverLoginScreenState extends State<DriverLoginScreen> {
  final u = TextEditingController(), p = TextEditingController();
  bool busy = false;
  late String error = widget.notice;

  Future<void> go() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final r = (await widget.api.call('POST', '/driver/login', body: {'username': u.text.trim(), 'password': p.text})) as Map;
      if (!mounted) return;
      Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => DriverScreen(api: widget.api, token: '${r['token']}', name: '${r['name'] ?? ''}')));
    } on ApiError catch (e) {
      setState(() => error = e.message);
    } catch (_) {
      setState(() => error = t('No connection. Check the internet and try again.'));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Bus driver sign in'))),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(gutter + 4),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  TextField(controller: u, textInputAction: TextInputAction.next, decoration: InputDecoration(labelText: t('Username'), prefixIcon: const Icon(Icons.person_outline))),
                  const SizedBox(height: sp12),
                  TextField(controller: p, obscureText: true, onSubmitted: (_) => busy ? null : go(), decoration: InputDecoration(labelText: t('Password'), prefixIcon: const Icon(Icons.lock_outline))),
                  if (error.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: sp12),
                      child: Text(error, style: const TextStyle(color: badColor, fontWeight: FontWeight.w600)),
                    ),
                  const SizedBox(height: sp24),
                  FilledButton(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54)), onPressed: busy ? null : go, child: Text(t('Sign in'))),
                ]),
              ),
            ),
          ),
        ),
      );
}

/// The route, its riders and the three things a driver records: got on, dropped off, did not ride.
class DriverScreen extends StatefulWidget {
  const DriverScreen({super.key, required this.api, required this.token, required this.name});
  final Api api;
  final String token, name;
  @override
  State<DriverScreen> createState() => _DriverScreenState();
}

class _DriverScreenState extends State<DriverScreen> {
  int version = 0;

  /// A driver's token is his own: the school session is never touched by his calls. So when the bus
  /// token is refused, he goes back to the bus sign-in with the reason instead of sitting on a
  /// screen that can only fail. His own door stays exactly where it was.
  Future<Map> _call(String method, String path, {Map<String, dynamic>? body}) async {
    try {
      return (await widget.api.call(method, path, token: widget.token, body: body)) as Map;
    } on ApiError catch (e) {
      if (e.status == 401) {
        if (mounted) {
          Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => DriverLoginScreen(api: widget.api, notice: t('Your bus session ended. Sign in again.'))));
        }
        return const {};
      }
      rethrow;
    }
  }

  Future<void> log(Map rider, String kind) async {
    try {
      await _call('POST', '/driver/log', body: {'student_id': rider['id'], 'kind': kind});
      if (mounted) setState(() => version++);
    } on ApiError catch (e) {
      if (mounted) showMsg(context, niceError(e));
    }
  }

  Future<void> pick(Map rider) async {
    final kind = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.directions_bus_outlined), title: Text(t('Boarded')), onTap: () => Navigator.pop(c, 'boarded')),
          ListTile(leading: const Icon(Icons.check_circle_outline), title: Text(t('Dropped off')), onTap: () => Navigator.pop(c, 'dropped_off')),
          ListTile(leading: const Icon(Icons.person_off_outlined), title: Text(t('Did not take the bus')), onTap: () => Navigator.pop(c, 'absent')),
        ]),
      ),
    );
    if (kind != null) await log(rider, kind);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Your bus')), actions: [
          IconButton(
            tooltip: t('Sign out'),
            icon: const Icon(Icons.power_settings_new),
            onPressed: () => Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => DriverLoginScreen(api: widget.api))),
          ),
        ]),
        body: Loader<Map>(
          reloadKey: version,
          load: () async => _call('GET', '/driver/route'),
          builder: (c, d, reload) {
            final route = (d['route'] as Map?) ?? const {};
            final riders = ((d['riders'] as List?) ?? []).cast<Map>();
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Rise(child: HeroCard(eyebrow: '${route['plate'] ?? ''}', figure: '${route['name'] ?? ''}', line: widget.name)),
                SectionTitle(t('Riders')),
                if (riders.isEmpty)
                  EmptyBox(icon: Icons.airline_seat_recline_normal_outlined, text: t('Nobody is on this bus yet.'), detail: t('The office adds riders to a route in Transport.'))
                else
                  for (final r in riders)
                    Padding(
                      padding: const EdgeInsets.only(bottom: gapCard),
                      child: InfoCard(
                        icon: Icons.person_outline,
                        title: '${r['full_name'] ?? ''}',
                        lines: ['${r['stop'] ?? ''}'],
                        trailing: Pill(dayWord('${r['today'] ?? ''}').$1, color: dayWord('${r['today'] ?? ''}').$2, icon: dayWord('${r['today'] ?? ''}').$3),
                        onTap: () => pick(r),
                      ),
                    ),
              ]),
            );
          },
        ),
      );
}

/// What the driver already recorded for a rider today, as the one word and colour a row shows.
(String, Color, IconData) dayWord(String today) {
  if (today.contains('dropped_off')) return ('Dropped off', okColor, Icons.check_circle_outline);
  if (today.contains('boarded')) return ('Boarded', infoColor, Icons.directions_bus_outlined);
  if (today.contains('absent')) return ('Did not take the bus', warnColor, Icons.person_off_outlined);
  return ('Not logged yet', ink2, Icons.pending_outlined);
}
