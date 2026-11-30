import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

String outcomeText(String o) => switch (o) {
      'sent_home' => 'Sent home',
      'referred' => 'Referred',
      _ => 'Back to class',
    };

/// Read-only for now: clinic visits and vaccines that are due.
class ClinicScreen extends StatelessWidget {
  const ClinicScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Column(children: [
          Material(color: Colors.white, child: TabBar(tabs: [Tab(text: t('Visits')), Tab(text: t('Vaccines due'))])),
          Expanded(
            child: TabBarView(children: [
              Loader<Map>(
                load: () async => (await api.call('GET', '/clinic/visits')) as Map,
                builder: (c, d, reload) {
                  final l = ((d['visits'] as List?) ?? []).cast<Map>();
                  if (l.isEmpty) return EmptyBox(icon: Icons.local_hospital_outlined, text: t('No clinic visits yet.'));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: l.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (c, i) {
                        final v = l[i];
                        final med = '${v['medication'] ?? ''}';
                        return Card(
                          margin: EdgeInsets.zero,
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Row(children: [
                                Expanded(child: Text('${v['full_name']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                                Pill(t(outcomeText('${v['outcome']}')), color: v['outcome'] == 'returned_to_class' ? okColor : warnColor),
                              ]),
                              Text('${v['student_no']} · ${'${v['ts']}'.split('T').first}', style: const TextStyle(color: Colors.black54)),
                              const SizedBox(height: 6),
                              Text('${v['complaint']}'),
                              if ('${v['action'] ?? ''}'.isNotEmpty) Text('${t('Action')}: ${v['action']}'),
                              if (med.isNotEmpty) Text('${t('Medication')}: $med${'${v['dose'] ?? ''}'.isEmpty ? '' : ' (${v['dose']})'}'),
                            ]),
                          ),
                        );
                      },
                    ),
                  );
                },
              ),
              Loader<Map>(
                load: () async => (await api.call('GET', '/clinic/overdue')) as Map,
                builder: (c, d, reload) {
                  final l = ((d['overdue'] as List?) ?? []).cast<Map>();
                  if (l.isEmpty) return EmptyBox(icon: Icons.vaccines_outlined, text: t('No vaccines are overdue.'));
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: l.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (c, i) => Card(
                        margin: EdgeInsets.zero,
                        child: ListTile(title: Text('${l[i]['full_name']}'), subtitle: Text('${l[i]['student_no']}'), trailing: Pill('${l[i]['vaccine']}', color: warnColor)),
                      ),
                    ),
                  );
                },
              ),
            ]),
          ),
        ]),
      );
}
