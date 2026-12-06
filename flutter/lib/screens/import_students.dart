import 'package:flutter/material.dart';
import '../api.dart';
import '../files.dart';
import '../i18n.dart';
import '../ui.dart';
import 'branch_field.dart';

bool canImportStudents(String? role) => role == 'super_admin' || role == 'branch_admin';

/// Error text for the pasted CSV before it is sent, or null when fine.
String? csvProblem(String text) {
  if (text.trim().isEmpty) return t('Paste or choose a CSV file first.');
  final head = text.trim().split(RegExp(r'\r?\n')).first.split(',').map((x) => x.trim().toLowerCase().replaceAll(RegExp(r'\s+'), '_')).toList();
  for (final c in const ['full_name', 'dob', 'gender']) {
    if (!head.contains(c)) return t('The first row must have the columns full_name, dob and gender.');
  }
  return null;
}

/// Bulk add students from a CSV. Always checks first, then asks, then imports. All or nothing.
class ImportStudentsScreen extends StatefulWidget {
  const ImportStudentsScreen({super.key, required this.api});
  final Api api;
  @override
  State<ImportStudentsScreen> createState() => _ImportStudentsScreenState();
}

class _ImportStudentsScreenState extends State<ImportStudentsScreen> {
  final csv = TextEditingController();
  int? branch, classId;
  List<Map> classes = [];
  Map? result;
  String? err;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    if (!needsBranch(widget.api)) loadClasses();
  }

  Future<void> loadClasses() async {
    try {
      final r = await widget.api.call('GET', '/classes?current=1${branch == null ? '' : '&branch_id=$branch'}') as Map;
      if (mounted) setState(() => classes = ((r['classes'] as List?) ?? []).cast<Map>());
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  Future<void> choose() async {
    try {
      final s = await csvPicker();
      if (s == null || !mounted) return;
      setState(() {
        csv.text = s;
        result = null;
        err = null;
      });
    } catch (e) {
      if (mounted) setState(() => err = e is String ? t(e) : niceError(e));
    }
  }

  Map<String, dynamic> body(bool dry) => {'csv': csv.text, 'dry_run': dry, if (branch != null) 'branch_id': branch, if (classId != null) 'class_id': classId};

  Future<void> check() async {
    final p = csvProblem(csv.text);
    if (p != null) return setState(() => err = p);
    if (needsBranch(widget.api) && branch == null) return setState(() => err = t('Pick a branch.'));
    setState(() {
      busy = true;
      err = null;
      result = null;
    });
    try {
      final r = await widget.api.call('POST', '/students/import', body: body(true)) as Map;
      if (mounted) setState(() {
        busy = false;
        result = r;
      });
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  Future<void> run() async {
    final n = (result?['valid'] as num?)?.toInt() ?? 0;
    final ok = await confirm(context, 'Add these students?', countOf(n, one: '{n} student will be added. If one fails, none are added.', two: 'Two students will be added. If one fails, none are added.', many: '{n} students will be added. If one fails, none are added.'), ok: 'Import');
    if (!ok) return;
    setState(() {
      busy = true;
      err = null;
    });
    try {
      final r = await widget.api.call('POST', '/students/import', body: body(false)) as Map;
      if (mounted) {
        showMsg(context, countOf((r['imported'] as num?) ?? 0, one: '{n} student added.', two: 'Two students added.', many: '{n} students added.'));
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
  Widget build(BuildContext context) {
    final errors = ((result?['errors'] as List?) ?? []).cast<Map>();
    final valid = (result?['valid'] as num?)?.toInt() ?? 0;
    return Scaffold(
      appBar: AppBar(title: Text(t('Import students'))),
      body: ListView(padding: const EdgeInsets.all(gutter), children: [
        MixedText(t('One student per row. Columns: full_name, dob (YYYY-MM-DD), gender (male or female). Optional: national_id, nationality, medical_notes.'), style: const TextStyle(color: ink2)),
        const SizedBox(height: gapCard),
        BranchField(api: widget.api, value: branch, onChanged: (v) => setState(() {
              branch = v;
              classId = null;
              classes = [];
              result = null;
              loadClasses();
            })),
        if (classes.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Pick<int?>(label: t('Put them in a class (optional)'), value: classId, items: [DropdownMenuItem<int?>(value: null, child: Text(t('No class'))), for (final x in classes) DropdownMenuItem<int?>(value: x['id'] as int, child: Text('${x['grade_name']} ${x['name']}'))], onChanged: (v) => setState(() {
                  classId = v;
                  result = null;
                })),
          ),
        OutlinedButton.icon(onPressed: busy ? null : choose, icon: const Icon(Icons.upload_file), label: Text(t('Choose a CSV file'))),
        const SizedBox(height: gapCard),
        TextField(controller: csv, maxLines: 8, onChanged: (_) => setState(() => result = null), decoration: InputDecoration(labelText: t('Or paste the CSV here'), alignLabelWithHint: true, filled: true, fillColor: cardColor)),
        if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: InlineError(err!)),
        const SizedBox(height: gapCard),
        SizedBox(height: 52, child: FilledButton.tonal(onPressed: busy ? null : check, child: Text(t('Check the file')))),
        if (result != null) ...[
          SectionTitle(t('Check result')),
          Row(children: [
            StatTile('${result!['rows'] ?? 0}', t('Rows')),
            StatTile('$valid', t('Ready'), color: okColor),
            StatTile('${errors.length}', t('Problems'), color: errors.isEmpty ? okColor : badColor),
          ]),
          if (errors.isNotEmpty) const SizedBox(height: 10),
          for (final e in errors) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.error_outline, tint: const Color(0xFFF1E0DC), iconColor: badColor, title: '${t('Row')} ${e['row']}', lines: [serverText('${e['error']}')])),
          if (errors.isEmpty && valid > 0) Padding(padding: const EdgeInsets.only(top: 12), child: SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : run, child: Text(tf('Import {n} students', {'n': '$valid'}))))),
          if (errors.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t('Fix these rows and check again. Nothing was added.'), style: const TextStyle(color: ink2))),
        ],
      ]),
    );
  }
}
