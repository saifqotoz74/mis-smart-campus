import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Only a super_admin works across branches and must choose one when creating things.
bool needsBranch(Api api) => api.user?['role'] == 'super_admin';

/// A branch dropdown for super_admin. Shows nothing for everyone else.
class BranchField extends StatefulWidget {
  const BranchField({super.key, required this.api, required this.value, required this.onChanged});
  final Api api;
  final int? value;
  final ValueChanged<int?> onChanged;
  @override
  State<BranchField> createState() => _BranchFieldState();
}

class _BranchFieldState extends State<BranchField> {
  late final Future<List<Map>> f = widget.api.call('GET', '/branches').then((r) => (((r as Map)['branches'] as List?) ?? []).cast<Map>());
  @override
  Widget build(BuildContext context) {
    if (!needsBranch(widget.api)) return const SizedBox.shrink();
    return FutureBuilder<List<Map>>(
      future: f,
      builder: (c, s) {
        if (s.hasError) return Text(niceError(s.error!), style: const TextStyle(color: badColor));
        if (!s.hasData) return const Padding(padding: EdgeInsets.all(8), child: LinearProgressIndicator());
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Pick<int>(label: t('Branch'), value: widget.value, items: [for (final b in s.data!) DropdownMenuItem(value: b['id'] as int, child: Text('${b['name']}'))], onChanged: widget.onChanged),
        );
      },
    );
  }
}
