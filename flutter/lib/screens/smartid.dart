import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Smart ID cards: who holds which card, and look up a card by its code. Issuing and deactivating are not in the app yet.
class SmartIdScreen extends StatefulWidget {
  const SmartIdScreen({super.key, required this.api});
  final Api api;
  @override
  State<SmartIdScreen> createState() => _SmartIdScreenState();
}

class _SmartIdScreenState extends State<SmartIdScreen> {
  final code = TextEditingController();
  String? found, err;
  bool busy = false;

  @override
  void dispose() {
    code.dispose();
    super.dispose();
  }

  Future<void> lookup() async {
    final c = code.text.trim();
    if (c.isEmpty) return setState(() => err = t('Enter the card code.'));
    setState(() {
      busy = true;
      err = null;
      found = null;
    });
    try {
      final r = await widget.api.call('GET', '/smartid/lookup?code=${Uri.encodeQueryComponent(c)}') as Map;
      setState(() {
        busy = false;
        found = r['kind'] == 'student' ? '${r['name']} · ${r['student_no']} (${t('Student')})' : '${r['name']} (${t('Staff')})';
      });
    } catch (e) {
      setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await widget.api.call('GET', '/smartid')) as Map,
        builder: (c, d, reload) {
          final l = ((d['cards'] as List?) ?? []).cast<Map>();
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.all(12), children: [
              Row(children: [
                Expanded(child: TextField(controller: code, textInputAction: TextInputAction.search, onSubmitted: (_) => lookup(), decoration: InputDecoration(labelText: t('Card code'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white))),
                const SizedBox(width: 8),
                SizedBox(height: 56, child: FilledButton(onPressed: busy ? null : lookup, child: Text(t('Look up')))),
              ]),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
              if (found != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(found!, style: const TextStyle(color: okColor, fontWeight: FontWeight.w700))),
              SectionTitle(t('Cards')),
              if (l.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(t('No cards yet.'))),
              for (final x in l)
                Card(
                  child: ListTile(
                    title: Text('${x['holder'] ?? ''}'),
                    subtitle: Text('${x['code']} · ${t(x['kind'] == 'staff' ? 'Staff' : 'Student')}'),
                    trailing: x['status'] == 'active' ? Pill(t('Active'), color: okColor) : Pill(t('Deactivated'), color: badColor),
                  ),
                ),
            ]),
          );
        },
      );
}
