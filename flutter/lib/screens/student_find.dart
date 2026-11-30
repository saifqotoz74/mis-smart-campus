import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Search students by name or number and pick one. Used by sales and card issuing.
class StudentFinder extends StatefulWidget {
  const StudentFinder({super.key, required this.api, required this.onPick});
  final Api api;
  final void Function(Map student) onPick;
  @override
  State<StudentFinder> createState() => _StudentFinderState();
}

class _StudentFinderState extends State<StudentFinder> {
  final search = TextEditingController();
  List<Map> found = [];
  String? err;

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> find(String q) async {
    if (q.trim().isEmpty) return setState(() => found = []);
    try {
      final r = await widget.api.call('GET', '/students?q=${Uri.encodeQueryComponent(q.trim())}') as Map;
      if (mounted) setState(() {
        found = ((r['students'] as List?) ?? []).cast<Map>().take(8).toList();
        err = null;
      });
    } catch (e) {
      if (mounted) setState(() => err = niceError(e));
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(controller: search, textInputAction: TextInputAction.search, onSubmitted: find, decoration: InputDecoration(labelText: t('Search name or number'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
        if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: badColor))),
        for (final x in found) Card(child: ListTile(title: Text('${x['full_name']}'), subtitle: Text('${x['student_no']}'), onTap: () => widget.onPick(x))),
      ]);
}
