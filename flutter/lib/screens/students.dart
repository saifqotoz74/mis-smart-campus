import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'import_students.dart';
import 'student_detail.dart';

class StudentsScreen extends StatefulWidget {
  const StudentsScreen({super.key, required this.api});
  final Api api;
  @override
  State<StudentsScreen> createState() => _StudentsScreenState();
}

class _StudentsScreenState extends State<StudentsScreen> {
  String q = '';
  int rev = 0;

  Future<void> import() async {
    final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ImportStudentsScreen(api: widget.api)));
    if (ok == true && mounted) setState(() => rev++);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: canImportStudents(widget.api.user?['role'] as String?) ? FloatingActionButton.extended(onPressed: import, icon: const Icon(Icons.upload_file), label: Text(t('Import students'))) : null,
        body: _body(),
      );

  Widget _body() => Column(children: [
        Padding(padding: const EdgeInsets.all(12), child: TextField(decoration: InputDecoration(labelText: t('Search name, number or national ID'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white), onSubmitted: (v) => setState(() => q = v))),
        Expanded(
          child: FutureBuilder(
            key: ValueKey('$q-$rev'),
            future: widget.api.call('GET', '/students?q=${Uri.encodeQueryComponent(q)}'),
            builder: (c, s) {
              if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (s.hasError) return ErrorBox(message: niceError(s.error!), onRetry: () => setState(() => q = '$q '.trimRight()));
              final l = (s.data as Map)['students'] as List;
              if (l.isEmpty) return EmptyBox(icon: Icons.search_off, text: t('No students found.'));
              return ListView(children: [for (final x in l) ListTile(minVerticalPadding: 12, title: Text(x['full_name']), subtitle: Text('${x['student_no']} · ${x['grade_name'] != null ? '${x['grade_name']} ${x['class_name']}' : t('no class')}'), trailing: const Icon(Icons.chevron_right), onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => StudentDetailScreen(api: widget.api, id: x['id'] as int, name: x['full_name']))))]);
            },
          ),
        ),
      ]);
}
