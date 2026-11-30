import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

enum Kind { text, int, date, choice, remote, password, multiline }

/// One input on a [FormScreen]. Labels are English keys, shown through t().
class FieldSpec {
  const FieldSpec(this.key, this.label, this.kind, {this.required = false, this.max, this.options = const [], this.initial, this.load, this.filter, this.visible, this.hint, this.minInt, this.maxInt, this.upper = false});
  final String key, label;
  final Kind kind;
  final bool required, upper;
  final int? max, minInt, maxInt;
  final List<(String, String)> options; // value, label
  final Object? initial;
  final String? hint;
  /// For [Kind.remote]: returns maps with 'id' and 'label'. Other keys are kept as the raw option.
  final Future<List<Map>> Function()? load;
  /// For [Kind.remote]: keep only options that fit the values chosen so far.
  final bool Function(Map<String, dynamic> values, Map option)? filter;
  final bool Function(Map<String, dynamic> values)? visible;
}

/// A field that picks a branch. Only a super_admin works across branches, so it is null for everyone else.
FieldSpec? branchSpec(Api api) => api.user?['role'] == 'super_admin'
    ? FieldSpec('branch_id', 'Branch', Kind.remote, required: true, load: () async => ((((await api.call('GET', '/branches')) as Map)['branches'] as List?) ?? []).cast<Map>().map((b) => {'id': b['id'], 'label': '${b['name']}'}).toList())
    : null;

/// Reads the values of a form: text trimmed, ints parsed, dates as YYYY-MM-DD, remote as the chosen id.
/// Returns an error text for the first missing or bad field, or null when fine.
String? formProblem(List<FieldSpec> fields, Map<String, dynamic> v) {
  for (final f in fields) {
    if (f.visible != null && !f.visible!(v)) continue;
    final x = v[f.key];
    final empty = x == null || (x is String && x.trim().isEmpty);
    if (f.required && empty) return tf('{x} is required.', {'x': t(f.label)});
    if (empty) continue;
    if (f.kind == Kind.int) {
      final n = x as int;
      if (f.minInt != null && n < f.minInt!) return tf('{x} must be at least {n}.', {'x': t(f.label), 'n': '${f.minInt}'});
      if (f.maxInt != null && n > f.maxInt!) return tf('{x} must be at most {n}.', {'x': t(f.label), 'n': '${f.maxInt}'});
    }
  }
  return null;
}

/// A generic create or edit form. [submit] sends the values and throws on failure.
class FormScreen extends StatefulWidget {
  const FormScreen({super.key, required this.title, required this.fields, required this.submit, required this.saved, this.problem, this.saveLabel = 'Save'});
  final String title, saved, saveLabel;
  final List<FieldSpec> fields;
  final Future<void> Function(Map<String, dynamic> values) submit;
  /// Extra check across fields, run after the required checks.
  final String? Function(Map<String, dynamic> values)? problem;
  @override
  State<FormScreen> createState() => _FormScreenState();
}

class _FormScreenState extends State<FormScreen> {
  final ctl = <String, TextEditingController>{};
  final val = <String, dynamic>{};
  final futures = <String, Future<List<Map>>>{};
  final shown = <String, bool>{};
  String? err;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    for (final f in widget.fields) {
      if (f.kind == Kind.text || f.kind == Kind.int || f.kind == Kind.password || f.kind == Kind.multiline) {
        ctl[f.key] = TextEditingController(text: f.initial == null ? '' : '${f.initial}');
      } else {
        val[f.key] = f.initial;
      }
      if (f.kind == Kind.remote) futures[f.key] = f.load!();
    }
  }

  @override
  void dispose() {
    for (final c in ctl.values) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, dynamic> values() {
    final v = <String, dynamic>{};
    for (final f in widget.fields) {
      switch (f.kind) {
        case Kind.text:
        case Kind.multiline:
        case Kind.password:
          final s = f.kind == Kind.password ? ctl[f.key]!.text : ctl[f.key]!.text.trim();
          v[f.key] = f.upper ? s.toUpperCase() : s;
        case Kind.int:
          final s = ctl[f.key]!.text.trim();
          v[f.key] = s.isEmpty ? null : (int.tryParse(s) ?? -1 << 30);
        case Kind.date:
          v[f.key] = val[f.key] == null ? null : ymd(val[f.key] as DateTime);
        case Kind.choice:
          v[f.key] = val[f.key];
        case Kind.remote:
          v[f.key] = val[f.key];
          v['_raw_${f.key}'] = val['_raw_${f.key}'];
      }
    }
    return v;
  }

  Future<void> save() async {
    final v = values();
    for (final f in widget.fields) {
      if (f.kind == Kind.int && v[f.key] != null && (v[f.key] as int) < -(1 << 29)) return setState(() => err = tf('{x} must be a whole number.', {'x': t(f.label)}));
    }
    final p = formProblem(widget.fields, v) ?? widget.problem?.call(v);
    if (p != null) return setState(() => err = p);
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.submit(v);
      if (mounted) {
        showMsg(context, t(widget.saved));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  Widget field(FieldSpec f) {
    final label = t(f.label) + (f.required ? '' : '');
    final deco = InputDecoration(labelText: label, hintText: f.hint == null ? null : t(f.hint!), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white);
    switch (f.kind) {
      case Kind.text:
        return TextField(controller: ctl[f.key], maxLength: f.max, textCapitalization: f.upper ? TextCapitalization.characters : TextCapitalization.none, decoration: deco);
      case Kind.multiline:
        return TextField(controller: ctl[f.key], maxLength: f.max, maxLines: 3, decoration: deco);
      case Kind.password:
        return TextField(controller: ctl[f.key], obscureText: true, maxLength: f.max, decoration: deco);
      case Kind.int:
        return TextField(controller: ctl[f.key], keyboardType: TextInputType.number, decoration: deco);
      case Kind.date:
        final d = val[f.key] as DateTime?;
        return OutlinedButton.icon(
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(56), alignment: AlignmentDirectional.centerStart),
          onPressed: () async {
            final now = DateTime.now();
            final p = await showDatePicker(context: context, initialDate: d ?? now, firstDate: DateTime(now.year - 5), lastDate: DateTime(now.year + 6));
            if (p != null) setState(() => val[f.key] = p);
          },
          icon: const Icon(Icons.event, size: 18),
          label: Text(d == null ? label : '$label: ${ymd(d)}'),
        );
      case Kind.choice:
        return Pick<String>(label: label, value: val[f.key] as String?, items: [for (final o in f.options) DropdownMenuItem(value: o.$1, child: Text(t(o.$2)))], onChanged: (x) => setState(() => val[f.key] = x));
      case Kind.remote:
        return FutureBuilder<List<Map>>(
          future: futures[f.key],
          builder: (c, s) {
            if (s.hasError) return Text(niceError(s.error!), style: const TextStyle(color: badColor));
            if (!s.hasData) return const LinearProgressIndicator();
            final cur = values();
            final opts = s.data!.where((o) => f.filter == null || f.filter!(cur, o)).toList();
            final sel = val[f.key];
            return Pick<int>(label: label, value: opts.any((o) => o['id'] == sel) ? sel as int : null, items: [for (final o in opts) DropdownMenuItem(value: o['id'] as int, child: Text('${o['label']}'))], onChanged: (x) => setState(() {
                  val[f.key] = x;
                  val['_raw_${f.key}'] = x == null ? null : opts.firstWhere((o) => o['id'] == x);
                }));
          },
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cur = values();
    return Scaffold(
      appBar: AppBar(title: Text(t(widget.title))),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        for (final f in widget.fields)
          if (f.visible == null || f.visible!(cur)) Padding(padding: const EdgeInsets.only(bottom: 12), child: field(f)),
        if (err != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(err!, style: const TextStyle(color: badColor))),
        SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : save, child: Text(t(widget.saveLabel)))),
      ]),
    );
  }
}
