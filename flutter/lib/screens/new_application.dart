import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

bool canWriteAdmissions(String? role) => role == 'super_admin' || role == 'branch_admin';

/// Error text for a new application, or null when fine.
String? applicationProblem({int? year, int? grade, required String name, DateTime? dob, String? gender, required String guardian, required String phone, required String email}) {
  if (year == null) return t('Pick a school year.');
  if (grade == null) return t('Pick a grade.');
  if (name.trim().isEmpty) return t('Enter the child name.');
  if (dob == null) return t('Pick the date of birth.');
  if (gender == null) return t('Pick the gender.');
  if (guardian.trim().isEmpty) return t('Enter the guardian name.');
  if (phone.trim().isEmpty) return t('Enter the guardian phone.');
  final e = email.trim();
  if (e.isNotEmpty && !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(e)) return t('That email does not look right.');
  return null;
}

class NewApplicationScreen extends StatefulWidget {
  const NewApplicationScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewApplicationScreen> createState() => _NewApplicationScreenState();
}

class _NewApplicationScreenState extends State<NewApplicationScreen> {
  late final Future<List> f = Future.wait([widget.api.call('GET', '/years'), widget.api.call('GET', '/grades')]);
  final name = TextEditingController(), guardian = TextEditingController(), phone = TextEditingController(), email = TextEditingController(), notes = TextEditingController();
  int? year, grade;
  DateTime? dob;
  String? gender, err;
  bool busy = false;

  @override
  void dispose() {
    for (final c in [name, guardian, phone, email, notes]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save(List<Map> years) async {
    final p = applicationProblem(year: year, grade: grade, name: name.text, dob: dob, gender: gender, guardian: guardian.text, phone: phone.text, email: email.text);
    if (p != null) return setState(() => err = p);
    final y = years.firstWhere((x) => x['id'] == year);
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/applications', body: {
        'branch_id': y['branch_id'],
        'year_id': year,
        'grade_id': grade,
        'applicant_name': name.text.trim(),
        'dob': ymd(dob!),
        'gender': gender,
        'guardian_name': guardian.text.trim(),
        'guardian_phone': phone.text.trim(),
        'guardian_email': email.text.trim(),
        'notes': notes.text.trim(),
      });
      if (mounted) {
        showMsg(context, t('Application saved.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  InputDecoration deco(String l) => InputDecoration(labelText: t(l), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white);
  Widget gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 12), child: w);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('New application'))),
        body: FutureBuilder<List>(
          future: f,
          builder: (c, s) {
            if (s.hasError) return Center(child: Text(niceError(s.error!), style: const TextStyle(color: badColor)));
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            final years = (((s.data![0] as Map)['years'] as List?) ?? []).cast<Map>();
            final all = (((s.data![1] as Map)['grades'] as List?) ?? []).cast<Map>();
            final yb = year == null ? null : years.firstWhere((x) => x['id'] == year)['branch_id'];
            final grades = all.where((g) => yb == null || g['branch_id'] == yb).toList();
            return ListView(padding: const EdgeInsets.all(16), children: [
              gap(Pick<int>(label: t('School year'), value: year, items: [for (final y in years) DropdownMenuItem(value: y['id'] as int, child: Text('${y['name']}'))], onChanged: (v) => setState(() {
                    year = v;
                    grade = null;
                  }))),
              gap(Pick<int>(label: t('Grade'), value: grade, items: [for (final g in grades) DropdownMenuItem(value: g['id'] as int, child: Text('${g['name']}'))], onChanged: (v) => setState(() => grade = v))),
              gap(TextField(controller: name, maxLength: 100, decoration: deco('Child name'))),
              gap(Row(children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      final d = await showDatePicker(context: context, initialDate: dob ?? DateTime(DateTime.now().year - 6), firstDate: DateTime(DateTime.now().year - 30), lastDate: DateTime.now());
                      if (d != null) setState(() => dob = d);
                    },
                    icon: const Icon(Icons.cake_outlined, size: 18),
                    label: Text(dob == null ? t('Date of birth') : ymd(dob!)),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(child: Pick<String>(label: t('Gender'), value: gender, items: [DropdownMenuItem(value: 'male', child: Text(t('Male'))), DropdownMenuItem(value: 'female', child: Text(t('Female')))], onChanged: (v) => setState(() => gender = v))),
              ])),
              gap(TextField(controller: guardian, maxLength: 100, decoration: deco('Guardian name'))),
              gap(TextField(controller: phone, keyboardType: TextInputType.phone, maxLength: 30, decoration: deco('Guardian phone'))),
              gap(TextField(controller: email, keyboardType: TextInputType.emailAddress, maxLength: 120, decoration: deco('Guardian email (optional)'))),
              gap(TextField(controller: notes, maxLines: 3, maxLength: 500, decoration: deco('Notes (optional)'))),
              if (err != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(err!, style: const TextStyle(color: badColor))),
              SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : () => save(years), child: Text(t('Save application')))),
            ]);
          },
        ),
      );
}
