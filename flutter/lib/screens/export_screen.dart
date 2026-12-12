import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'class_picker.dart';

/// CSV export. The server checks the role. The file is shown as text and copied to the clipboard (saving a file needs a plugin that is not in the app).
const exportKinds = <(String, String, String)>[
  ('students', 'Students', '/export/students'),
  ('applications', 'Applications', '/export/applications'),
  ('attendance', 'Attendance', '/export/attendance'),
  ('invoices', 'Invoices', '/export/invoices'),
  ('payroll', 'Payroll', '/export/payroll'),
  ('loans', 'Library loans', '/export/loans'),
  ('inventory', 'Inventory', '/export/inventory'),
  ('clinic_visits', 'Clinic visits', '/export/clinic_visits'),
  ('cafeteria', 'Cafeteria', '/export/cafeteria'),
  ('transport', 'Transport', '/export/transport'),
  ('event_attendance', 'Event attendance', '/export/event_attendance'),
  ('smart_ids', 'Smart IDs', '/export/smart_ids'),
  ('outbox', 'Messages sent', '/export/outbox'),
  ('lms', 'Course progress', '/lms/stats.csv'),
];

class ExportScreen extends StatelessWidget {
  const ExportScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Export CSV'))),
        body: ListView(padding: const EdgeInsets.all(gutter), children: [
          Padding(padding: const EdgeInsets.all(8), child: Text(t('Pick a list. You can copy it and paste it into a spreadsheet.'), style: const TextStyle(color: ink2))),
          for (final k in exportKinds)
            Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.table_chart_outlined, tint: infoTint, iconColor: infoColor, title: t(k.$2), trailing: const Icon(forwardChevron, color: ink3), onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ExportView(api: api, path: k.$3, title: k.$2))))),
          // A report card belongs to a class and a term, so this one asks which class first.
          Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.assignment_outlined, tint: infoTint, iconColor: infoColor, title: t('Report cards'), trailing: const Icon(forwardChevron, color: ink3), onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ReportCardsPicker(api: api))))),
        ]),
      );
}

class ExportView extends StatelessWidget {
  const ExportView({super.key, required this.api, required this.path, required this.title});
  final Api api;
  final String path, title;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t(title))),
        body: Loader<Map>(
          load: () async => (await api.call('GET', path)) as Map,
          builder: (c, d, reload) {
            final csv = '${d['csv'] ?? ''}';
            final rows = csv.trim().isEmpty ? 0 : csv.trim().split('\n').length - 1;
            return ListView(padding: const EdgeInsets.all(gutter), children: [
              Panel(children: [
                Text(countOf(rows, one: '{n} row', two: 'Two rows', many: '{n} rows'), style: const TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                FilledButton.icon(
                  onPressed: csv.isEmpty
                      ? null
                      : () async {
                          await Clipboard.setData(ClipboardData(text: csv));
                          if (c.mounted) showMsg(c, t('Copied.'));
                        },
                  icon: const Icon(Icons.copy),
                  label: Text(t('Copy')),
                ),
              ]),
              const SizedBox(height: 8),
              if (rows == 0) Padding(padding: const EdgeInsets.all(16), child: EmptyBox(icon: Icons.file_download_outlined, text: t('Nothing to export.'), detail: t('The table and range you pick above have no rows.'))),
              if (csv.isNotEmpty) Panel(children: [SelectableText(csv.split('\n').take(40).join('\n'), style: const TextStyle(fontFamily: 'monospace', fontSize: 12), textDirection: TextDirection.ltr)]),
              if (rows > 40) Padding(padding: const EdgeInsets.all(8), child: Text(tf('Showing the first 40 rows. Copy gives all {n}.', {'n': '$rows'}), style: const TextStyle(color: ink2))),
            ]);
          },
        ),
      );
}

/// Picks a class, then shows that class's report cards for its latest term as CSV, ready to print
/// or paste into a spreadsheet. Before this the office opened every child in turn.
class ReportCardsPicker extends StatefulWidget {
  const ReportCardsPicker({super.key, required this.api});
  final Api api;
  @override
  State<ReportCardsPicker> createState() => _ReportCardsPickerState();
}

class _ReportCardsPickerState extends State<ReportCardsPicker> {
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Report cards'))),
        body: Column(children: [
          Padding(
            padding: const EdgeInsets.all(gutter),
            child: Text(t('Pick a class. The report cards come out for that class and its latest term.'), style: const TextStyle(color: ink2)),
          ),
          ClassPicker(
            api: widget.api,
            onPicked: (c) => Navigator.push(context, MaterialPageRoute(builder: (_) => ExportView(api: widget.api, path: '/classes/${c['id']}/report-cards', title: 'Report cards'))),
          ),
        ]),
      );
}
