import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Error text for a new leave request, or null when fine.
String? leaveProblem(int? employee, DateTime? from, DateTime? to) {
  if (employee == null) return t('Pick a staff member.');
  if (from == null || to == null) return t('Pick the first and last day.');
  if (to.isBefore(from)) return t('The last day is before the first day.');
  return null;
}

class NewLeaveScreen extends StatefulWidget {
  const NewLeaveScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewLeaveScreen> createState() => _NewLeaveScreenState();
}

class _NewLeaveScreenState extends State<NewLeaveScreen> {
  late final Future<List<Map>> staff = widget.api.call('GET', '/employees').then((r) => (((r as Map)['employees'] as List?) ?? []).cast<Map>());
  final reason = TextEditingController();
  int? emp;
  String kind = 'annual';
  DateTime? from, to;
  String? err;
  bool busy = false;

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  Future<void> pickDay(bool first) async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: (first ? from : to) ?? from ?? now, firstDate: now.subtract(const Duration(days: 60)), lastDate: now.add(const Duration(days: 730)));
    if (d != null) setState(() => first ? from = d : to = d);
  }

  Future<void> save() async {
    final p = leaveProblem(emp, from, to);
    if (p != null) return setState(() => err = p);
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/leave', body: {'employee_id': emp, 'kind': kind, 'from_on': ymd(from!), 'to_on': ymd(to!), 'reason': reason.text.trim()});
      if (mounted) {
        showMsg(context, t('Leave request saved.'));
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
        appBar: AppBar(title: Text(t('New leave request'))),
        body: FutureBuilder<List<Map>>(
          future: staff,
          builder: (c, s) {
            if (s.hasError) return Center(child: Text(niceError(s.error!), style: const TextStyle(color: badColor)));
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            return ListView(padding: const EdgeInsets.all(16), children: [
              Pick<int>(label: t('Staff member'), value: emp, items: [for (final x in s.data!) DropdownMenuItem(value: x['id'] as int, child: Text('${x['full_name']}'))], onChanged: (v) => setState(() => emp = v)),
              const SizedBox(height: 12),
              Pick<String>(label: t('Type'), value: kind, items: [for (final k in const ['annual', 'sick', 'unpaid']) DropdownMenuItem(value: k, child: Text(t(k)))], onChanged: (v) => setState(() => kind = v ?? 'annual')),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: OutlinedButton.icon(onPressed: () => pickDay(true), icon: const Icon(Icons.event, size: 18), label: Text(from == null ? t('First day') : ymd(from!)))),
                const SizedBox(width: 12),
                Expanded(child: OutlinedButton.icon(onPressed: () => pickDay(false), icon: const Icon(Icons.event, size: 18), label: Text(to == null ? t('Last day') : ymd(to!)))),
              ]),
              const SizedBox(height: 12),
              TextField(controller: reason, maxLength: 200, decoration: InputDecoration(labelText: t('Reason (optional)'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
              const SizedBox(height: 12),
              SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : save, child: Text(t('Save request')))),
            ]);
          },
        ),
      );
}
