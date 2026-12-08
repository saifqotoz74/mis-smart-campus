import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Loads the current-year classes once and lets the user pick one. Teachers only get their own classes (the server filters).
class ClassPicker extends StatefulWidget {
  const ClassPicker({super.key, required this.api, required this.onPicked, this.initial});
  final Api api;
  final int? initial;
  final void Function(Map cls) onPicked;
  @override
  State<ClassPicker> createState() => _ClassPickerState();
}

class _ClassPickerState extends State<ClassPicker> {
  late Future<List> f = widget.api.call('GET', '/classes?current=1').then((j) => (j['classes'] as List));
  int? sel;
  bool announced = false;

  @override
  Widget build(BuildContext context) => FutureBuilder<List>(
        future: f,
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) return const LinearProgressIndicator();
          if (s.hasError) return ErrorBox(denied: isForbidden(s.error), message: niceError(s.error!), onRetry: () => setState(() => f = widget.api.call('GET', '/classes?current=1').then((j) => (j['classes'] as List))));
          final l = s.data!;
          if (l.isEmpty) return Padding(padding: const EdgeInsets.all(8), child: Text(t('No class exists for this year yet.')));
          sel ??= widget.initial != null && l.any((x) => x['id'] == widget.initial) ? widget.initial : l.first['id'] as int;
          if (!announced) {
            announced = true;
            WidgetsBinding.instance.addPostFrameCallback((_) => widget.onPicked(l.firstWhere((x) => x['id'] == sel) as Map));
          }
          return Pick<int>(
            label: t('Class'),
            value: sel,
            items: [for (final x in l) DropdownMenuItem(value: x['id'] as int, child: Text('${gradeLabel('${x['grade_name']}')} ${x['name']}  (${x['enrolled']})'))],
            onChanged: (v) {
              setState(() => sel = v);
              widget.onPicked(l.firstWhere((x) => x['id'] == v) as Map);
            },
          );
        },
      );
}
