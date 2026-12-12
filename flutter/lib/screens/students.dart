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
        floatingActionButton: canImportStudents(widget.api.user?['role'] as String?) ? primaryFab(t('Import students'), icon: const Icon(Icons.upload_file), onPressed: import) : null,
        body: _body(),
      );

  Widget _body() => Column(children: [
        PinnedStrip(child: Padding(padding: const EdgeInsets.all(gutter), child: TextField(decoration: InputDecoration(labelText: t('Search name, number or national ID'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor), onSubmitted: (v) => setState(() => q = v)))),
        Expanded(
          child: FutureBuilder(
            key: ValueKey('$q-$rev'),
            future: widget.api.call('GET', '/students?q=${Uri.encodeQueryComponent(q)}'),
            builder: (c, s) {
              if (s.connectionState != ConnectionState.done) return const Skeleton();
              if (s.hasError) return ErrorBox(denied: isForbidden(s.error), message: niceError(s.error!), onRetry: () => setState(() => q = '$q '.trimRight()));
              final l = (s.data as Map)['students'] as List;
              if (l.isEmpty) return EmptyBox(icon: Icons.search_off, text: q.trim().isEmpty ? t('No student is enrolled yet.') : t('No student matches this search.'), detail: q.trim().isEmpty ? t('Students appear here once they are enrolled or imported.') : t('Clear the search to see every student.'));
              return ListView.separated(
                padding: EdgeInsets.fromLTRB(gutter, bandGap, gutter, fabClearance(c)),
                itemCount: l.length,
                separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                itemBuilder: (c, i) {
                  final x = l[i];
                  final name = '${x['full_name']}';
                  return Rise(
                    index: i < 8 ? i : 0,
                    child: Material(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(rCard),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(rCard),
                        onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => StudentDetailScreen(api: widget.api, id: x['id'] as int, name: name))),
                        child: Container(
                          constraints: const BoxConstraints(minHeight: 68),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: lineColor)),
                          child: Row(children: [
                            CircleAvatar(radius: 22, backgroundColor: brandTint, child: Text(name.isEmpty ? '?' : String.fromCharCode(name.runes.first), style: const TextStyle(color: brandDark, fontWeight: FontWeight.w700))),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(name, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
                                PhraseLine(['${x['student_no']}', x['grade_name'] != null ? '${gradeLabel('${x['grade_name']}')} ${x['class_name']}' : t('no class')], style: const TextStyle(color: ink2, fontSize: 13)),
                              ]),
                            ),
                            const Icon(forwardChevron, color: ink3),
                          ]),
                        ),
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ]);
}
