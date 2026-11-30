import 'package:flutter/material.dart';
import 'api.dart';
import 'i18n.dart';

const brand = Color(0xFF0F5C4D);
const okColor = Color(0xFF1B7F4B);
const badColor = Color(0xFFB3261E);
const warnColor = Color(0xFF8A5A00);
const infoColor = Color(0xFF1F5FA8);

/// Plain-language message for any error. Never blames the user.
String niceError(Object e) {
  if (e is ApiError) return e.message;
  return t('Could not reach the server. Check your connection and try again.');
}

void showMsg(BuildContext c, String text, {bool error = false}) {
  final m = ScaffoldMessenger.of(c);
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(
    content: Row(children: [Icon(error ? Icons.error_outline : Icons.check_circle_outline, color: Colors.white), const SizedBox(width: 12), Expanded(child: Text(text))]),
    backgroundColor: error ? badColor : okColor,
    behavior: SnackBarBehavior.floating,
  ));
}

String money(num? cents) => cents == null ? '-' : (cents / 100).toStringAsFixed(2);
String ymd(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
DateTime? parseYmd(String? s) => s == null ? null : DateTime.tryParse(s);

/// Loads data, shows progress, a plain error with Retry, and pull to refresh.
class Loader<T> extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.reloadKey});
  final Future<T> Function() load;
  final Widget Function(BuildContext, T, Future<void> Function() reload) builder;
  final Object? reloadKey;
  @override
  State<Loader<T>> createState() => _LoaderState<T>();
}

class _LoaderState<T> extends State<Loader<T>> {
  late Future<T> f;
  @override
  void initState() {
    super.initState();
    f = widget.load();
  }

  @override
  void didUpdateWidget(covariant Loader<T> old) {
    super.didUpdateWidget(old);
    if (old.reloadKey != widget.reloadKey) f = widget.load();
  }

  Future<void> reload() async {
    final n = widget.load();
    setState(() => f = n);
    try {
      await n;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
        future: f,
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) {
            return Center(child: Semantics(label: t('Loading…'), child: const CircularProgressIndicator()));
          }
          if (s.hasError) return ErrorBox(message: niceError(s.error!), onRetry: reload);
          return widget.builder(c, s.data as T, reload);
        },
      );
}

class ErrorBox extends StatelessWidget {
  const ErrorBox({super.key, required this.message, this.onRetry});
  final String message;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.cloud_off_outlined, size: 40, color: badColor),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[const SizedBox(height: 16), FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(t('Retry')))],
          ]),
        ),
      );
}

class EmptyBox extends StatelessWidget {
  const EmptyBox({super.key, required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 44, color: Colors.black38),
            const SizedBox(height: 12),
            Text(text, textAlign: TextAlign.center, style: const TextStyle(color: Colors.black54)),
          ]),
        ),
      );
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 20, 4, 8),
        child: Row(children: [
          Expanded(child: Semantics(header: true, child: Text(text, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)))),
          if (trailing != null) trailing!,
        ]),
      );
}

/// A white rounded block. Children are laid out in a column.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.children, this.padding = const EdgeInsets.all(16)});
  final List<Widget> children;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE3DFD7))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: children),
      );
}

/// Status chip. Always icon + text, never colour alone.
class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.color = infoColor, this.icon});
  final String text;
  final Color color;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[Icon(icon, size: 14, color: color), const SizedBox(width: 4)],
          Text(text, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600)),
        ]),
      );
}

class StatTile extends StatelessWidget {
  const StatTile(this.value, this.label, {super.key, this.color});
  final String value;
  final String label;
  final Color? color;
  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          margin: const EdgeInsets.symmetric(horizontal: 4),
          padding: const EdgeInsets.symmetric(vertical: 14),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE3DFD7))),
          child: Column(children: [
            Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: color)),
            const SizedBox(height: 2),
            Text(label, style: const TextStyle(fontSize: 12, color: Colors.black54), textAlign: TextAlign.center),
          ]),
        ),
      );
}

Future<bool> confirm(BuildContext c, String title, String body, {String ok = 'Confirm'}) async {
  final r = await showDialog<bool>(
    context: c,
    builder: (_) => AlertDialog(
      title: Text(t(title)),
      content: Text(t(body)),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(t('Cancel'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(t(ok)))],
    ),
  );
  return r ?? false;
}

/// Dropdown that shows its label above, with a 48px touch target.
class Pick<V> extends StatelessWidget {
  const Pick({super.key, required this.label, required this.value, required this.items, required this.onChanged});
  final String label;
  final V? value;
  final List<DropdownMenuItem<V>> items;
  final ValueChanged<V?> onChanged;
  @override
  Widget build(BuildContext context) => DropdownButtonFormField<V>(
        initialValue: value,
        isExpanded: true,
        decoration: InputDecoration(labelText: label, border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
        items: items,
        onChanged: onChanged,
      );
}
