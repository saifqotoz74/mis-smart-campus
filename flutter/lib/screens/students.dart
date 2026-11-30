import 'package:flutter/material.dart';
import '../api.dart';

class StudentsScreen extends StatefulWidget {
  const StudentsScreen({super.key, required this.api});
  final Api api;
  @override
  State<StudentsScreen> createState() => _StudentsScreenState();
}

class _StudentsScreenState extends State<StudentsScreen> {
  String q = '';
  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(padding: const EdgeInsets.all(12), child: TextField(decoration: const InputDecoration(labelText: 'Search name, number or national ID', border: OutlineInputBorder()), onSubmitted: (v) => setState(() => q = v))),
        Expanded(
          child: FutureBuilder(
            key: ValueKey(q),
            future: widget.api.call('GET', '/students?q=${Uri.encodeQueryComponent(q)}'),
            builder: (c, s) {
              if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (s.hasError) return Center(child: Text('${s.error}'));
              final l = (s.data as Map)['students'] as List;
              if (l.isEmpty) return const Center(child: Text('No students found.'));
              return ListView(children: [for (final x in l) ListTile(title: Text(x['full_name']), subtitle: Text('${x['student_no']} · ${x['grade_name'] != null ? '${x['grade_name']} ${x['class_name']}' : 'no class'}'))]);
            },
          ),
        ),
      ]);
}
