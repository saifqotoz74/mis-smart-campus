import 'dart:ui' show FontFeature;
import 'package:flutter/material.dart';
import 'api.dart';
import 'ar_errors.dart';
import 'i18n.dart';
import 'theme.dart';

export 'theme.dart';

/// Plain-language message for any error. Never blames the user.
final _arabicLetter = RegExp(r'[\u0600-\u06FF]');
final _latinToken = RegExp(r'[A-Za-z0-9][A-Za-z0-9_\-.]*(?: \([^)]*\))?');

/// In Arabic, keeps text that has no Arabic in it (maths, units, codes, names) in its own left-to-right order.
String isoLtr(String s) {
  if (!I18n.i.ar || s.isEmpty || _arabicLetter.hasMatch(s)) return s;
  if (!RegExp(r'[A-Za-z0-9]').hasMatch(s)) return s;
  return '\u2066$s\u2069';
}

/// In Arabic, isolates each Latin word or number inside an Arabic sentence so lists of column names keep their order.
String isoLatin(String s) {
  if (!I18n.i.ar) return s;
  return s.replaceAllMapped(_latinToken, (m) => '\u2066${m[0]}\u2069');
}

/// Text with no Arabic letters (maths, codes) in Arabic mode: forced left-to-right, kept on the right edge.
Widget _ltrAware(String s, TextStyle? style) {
  if (!I18n.i.ar || _arabicLetter.hasMatch(s) || !RegExp(r'[A-Za-z0-9]').hasMatch(s)) return Text(s, style: style);
  return SizedBox(width: double.infinity, child: Directionality(textDirection: TextDirection.ltr, child: Text(s, textAlign: TextAlign.right, style: style)));
}

/// A sentence with Latin names in it. In Arabic each Latin name is its own left-to-right piece in a wrapping row, so the order holds.
/// Two fields that share a line while each of them has room and stack when they do not. The rule is
/// StatRow's: the same minimum width per field, widened by the text scale, so a label is never cut
/// to "Medica…" to keep a pair on one line.
class FieldPair extends StatelessWidget {
  const FieldPair({super.key, required this.first, required this.second});
  final Widget first;
  final Widget second;

  /// The narrowest a field may be before the pair stacks. A label of ordinary length fits this at
  /// the scale it is drawn at.
  static const double minFieldWidth = 150;

  @override
  Widget build(BuildContext context) {
    final need = minFieldWidth * MediaQuery.textScalerOf(context).scale(1);
    return LayoutBuilder(builder: (c, box) {
      if (box.maxWidth.isFinite && box.maxWidth > 0 && box.maxWidth < need * 2 + 12) {
        return Column(children: [first, const SizedBox(height: gapCard), second]);
      }
      return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: first),
        const SizedBox(width: 12),
        Expanded(child: second),
      ]);
    });
  }
}

/// Phrases that can only wrap between them, at one size. Each phrase is one piece of text with
/// non-breaking spaces inside, so it never splits in the middle. The phrases are one sentence, so
/// when one of them has to shrink to fit its line they all shrink by the same factor: two lines of
/// the same sentence at two sizes reads as a typo. The separator belongs to the phrase before it, so
/// a break can leave a dot at the end of a line but never at the start of one. This is what an
/// invoice body needs: "رسوم الفصل الأول" and "الصف الأول" stay whole at every text scale, at one
/// size, and the line breaks between them.
class PhraseLine extends StatelessWidget {
  const PhraseLine(this.parts, {super.key, this.style});
  final List<String> parts;
  final TextStyle? style;

  static String _solid(String s) => s.trim().replaceAll(RegExp(r'\s+'), '\u00A0');

  static double _width(String s, TextStyle style, TextScaler scaler) {
    final p = TextPainter(text: TextSpan(text: s, style: style), textDirection: TextDirection.ltr, textScaler: scaler, maxLines: 1)..layout();
    return p.width;
  }

  @override
  Widget build(BuildContext context) {
    final list = parts.where((p) => p.trim().isNotEmpty).toList();
    if (list.isEmpty) return const SizedBox.shrink();
    final base = DefaultTextStyle.of(context).style.merge(style);
    final scaler = MediaQuery.textScalerOf(context);
    const gap = 6.0;
    final dot = _width('·', base, scaler);
    return LayoutBuilder(builder: (c, box) {
      // One scale for the whole line. The widest phrase is what decides it: if that one fits, the
      // others do too, and if it does not, they all come down together.
      var scale = 1.0;
      if (box.maxWidth.isFinite && box.maxWidth > 0) {
        for (final phrase in list) {
          final w = _width(_solid(phrase), base, scaler);
          if (w > box.maxWidth && w > 0) {
            final f = box.maxWidth / w;
            if (f < scale) scale = f;
          }
        }
      }
      final sized = base.copyWith(fontSize: (base.fontSize ?? 14) * scale);
      // Where the separator goes is decided here, not by the wrap: a middot belongs between two
      // phrases, so it is only emitted when both of them land on the same line. Left to the wrap, it
      // trailed the last phrase of a line and hung there («رسوم الفصل الأول ·» with nothing after it).
      final widths = [for (final phrase in list) _width(_solid(phrase), sized, scaler)];
      final keepsDot = List<bool>.filled(list.length, false);
      if (box.maxWidth.isFinite && box.maxWidth > 0) {
        // Running the same packing the wrap will do: from the end of the previous phrase to the end
        // of this one is gap + dot + gap + width when the dot is kept.
        var x = widths[0];
        for (var i = 1; i < list.length; i++) {
          final need = gap + dot + gap + widths[i];
          if (x + need <= box.maxWidth) {
            keepsDot[i] = true;
            x += need;
          } else {
            x = widths[i];
          }
        }
      } else {
        for (var i = 1; i < list.length; i++) {
          keepsDot[i] = true;
        }
      }
      final children = <Widget>[];
      for (var i = 0; i < list.length; i++) {
        if (keepsDot[i]) children.add(Text('·', style: sized));
        // ScaleDown is only a guard against a measurement that came out a hair short; at the size
        // computed above it never has anything to do.
        children.add(FittedBox(
          fit: BoxFit.scaleDown,
          alignment: AlignmentDirectional.centerStart,
          child: Text(_solid(list[i]), maxLines: 1, softWrap: false, style: sized),
        ));
      }
      return Wrap(spacing: gap, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: children);
    });
  }
}

class MixedText extends StatelessWidget {
  const MixedText(this.text, {super.key, this.style});
  final String text;
  final TextStyle? style;
  @override
  Widget build(BuildContext context) {
    if (!I18n.i.ar) return Text(text, style: style);
    if (!_arabicLetter.hasMatch(text)) return _ltrAware(text, style);
    final parts = <Widget>[];
    for (final m in RegExp(r'[\u0600-\u06FF]+|[^\u0600-\u06FF]+').allMatches(text)) {
      final s = m[0]!;
      if (_arabicLetter.hasMatch(s)) {
        for (final w in s.split(' ')) {
          if (w.isNotEmpty) parts.add(Text(w, style: style));
        }
      } else if (RegExp(r'[A-Za-z0-9]').hasMatch(s)) {
        parts.add(Directionality(textDirection: TextDirection.ltr, child: Text(s.trim(), style: style)));
      }
    }
    return Wrap(spacing: 4, runSpacing: 6, children: parts);
  }
}

/// Server text in Arabic when it is a known message (exact text, or "<field> is invalid" style). Anything else stays as the server wrote it.
String serverText(String m) {
  if (!I18n.i.ar) return m;
  final exact = arErrors[m];
  if (exact != null) return exact;
  for (final e in arErrorSuffix.entries) {
    final suffix = ' ${e.key}';
    if (m.endsWith(suffix)) {
      final f = arErrorFields[m.substring(0, m.length - suffix.length).toLowerCase()];
      if (f != null) return e.value.replaceAll('{f}', f);
    }
  }
  return m;
}

/// A space that never breaks. Every date this file formats is one unbreakable run, so a narrow row
/// can only break between two dates, never inside one ("20 ديسمبر" and "2026" cannot be split).
const _nbsp = '\u00A0';

/// A server timestamp as a person reads it: local time, "today" and "yesterday" spelled out.
String niceWhen(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return iso;
  final now = DateTime.now();
  final hh = d.hour % 12 == 0 ? 12 : d.hour % 12;
  final time = '$hh:${d.minute.toString().padLeft(2, '0')}$_nbsp${d.hour < 12 ? (I18n.i.ar ? 'ص' : 'am') : (I18n.i.ar ? 'م' : 'pm')}';
  bool same(DateTime a) => a.year == d.year && a.month == d.month && a.day == d.day;
  if (same(now)) return tf('Today {t}', {'t': time});
  if (same(now.subtract(const Duration(days: 1)))) return tf('Yesterday {t}', {'t': time});
  final m = (I18n.i.ar ? _monthsAr : _monthsEn)[d.month - 1];
  return '${d.day}$_nbsp$m$_nbsp${d.year}$_nbsp· $time';
}

const _monthsAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const _monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// A date the server sends as YYYY-MM-DD or as a timestamp. The month is spelled, so the day and the month
/// cannot be read the other way round, and an ISO string cannot be reordered by the Arabic bidi pass
/// ("2026-10-01" is shown as "01-10-2026" inside an RTL paragraph).
String niceDate(String raw) {
  // A value the server did not send must not reach the screen as the word "null".
  final s = raw.trim();
  if (s.isEmpty || s == 'null' || s == 'undefined') return '-';
  final d = DateTime.tryParse(s)?.toLocal();
  if (d == null) return raw;
  final m = (I18n.i.ar ? _monthsAr : _monthsEn)[d.month - 1];
  return '${d.day}$_nbsp$m$_nbsp${d.year}';
}

/// A person's name as one unbreakable run, the way a date is: in a line that also carries other
/// values the name moves to the next line whole instead of splitting, and a title travels with it
/// ("أ. منى حسن" never leaves «حسن» alone on the next line).
String atomName(String s) => s.trim().replaceAll(' ', _nbsp);

/// A day something happened or is due. "Today" is right here, and wrong for a period.
String niceDay(String raw) {
  final s = raw.trim();
  if (s.isEmpty || s == 'null' || s == 'undefined') return '-';
  final d = DateTime.tryParse(s)?.toLocal();
  if (d == null) return raw;
  final now = DateTime.now();
  if (d.year == now.year && d.month == now.month && d.day == now.day) return t('Today');
  return niceDate(raw);
}

/// The session list stores whatever the client sent as its user agent. A school user needs a word.
String deviceLabel(String raw) {
  final r = raw.toLowerCase();
  if (r.contains('dart:io') || r.contains('dart/')) return t('The app');
  if (r.contains('mozilla') || r.contains('chrome') || r.contains('safari') || r.contains('firefox')) return t('A browser');
  return raw.isEmpty ? t('Device') : raw;
}

/// A 403 is permanent for this session: tapping Retry cannot change what the role may do.
bool isForbidden(Object? e) => e is ApiError && e.status == 403;

String niceError(Object e) {
  if (e is ApiError) return serverText(e.message);
  return t('Could not reach the server. Check your connection and try again.');
}

void showMsg(BuildContext c, String text, {bool error = false}) {
  final m = ScaffoldMessenger.of(c);
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(
    content: Row(children: [Icon(error ? Icons.error_outline : Icons.check_circle_outline, color: error ? const Color(0xFFFFB4A2) : const Color(0xFF8FD9AE)), const SizedBox(width: 12), Expanded(child: Text(text))]),
  ));
}

/// Snackbar with an Undo action. Use after a change that can be reversed.
void showUndo(BuildContext c, String text, VoidCallback onUndo) {
  final m = ScaffoldMessenger.of(c);
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(
    content: Row(children: [const Icon(Icons.check_circle_outline, color: Color(0xFF8FD9AE)), const SizedBox(width: 12), Expanded(child: Text(text))]),
    action: SnackBarAction(label: t('Undo'), onPressed: onUndo),
    duration: const Duration(seconds: 6),
  ));
}

bool reduceMotion(BuildContext c) => MediaQuery.maybeOf(c)?.disableAnimations ?? false;

/// First paint: rises 600ms with a 70ms stagger by [index]. Skipped when the system asks for reduced motion.
class Rise extends StatefulWidget {
  const Rise({super.key, required this.child, this.index = 0});
  final Widget child;
  final int index;
  @override
  State<Rise> createState() => _RiseState();
}

class _RiseState extends State<Rise> with SingleTickerProviderStateMixin {
  late final AnimationController ctl = AnimationController(vsync: this, duration: Duration(milliseconds: 600 + 70 * widget.index.clamp(0, 8)));
  bool started = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (started) return;
    started = true;
    if (reduceMotion(context)) {
      ctl.value = 1;
    } else {
      ctl.forward();
    }
  }

  @override
  void dispose() {
    ctl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final total = 600 + 70 * widget.index.clamp(0, 8);
    final a = CurvedAnimation(parent: ctl, curve: Interval(70 * widget.index.clamp(0, 8) / total, 1, curve: Curves.easeOutCubic));
    return AnimatedBuilder(animation: a, builder: (c, ch) => Opacity(opacity: a.value, child: Transform.translate(offset: Offset(0, 14 * (1 - a.value)), child: ch)), child: widget.child);
  }
}

/// Grey pulsing blocks shown while a list loads.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.rows = 4});
  final int rows;
  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController ctl = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));
  bool started = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (started) return;
    started = true;
    if (!reduceMotion(context)) ctl.repeat(reverse: true);
  }

  @override
  void dispose() {
    ctl.dispose();
    super.dispose();
  }

  Widget block(double h, {double? w, double r = 12}) => AnimatedBuilder(
        animation: ctl,
        builder: (c, _) => Container(height: h, width: w, decoration: BoxDecoration(color: Color.lerp(const Color(0xFFEDE6D6), const Color(0xFFF3EEE1), ctl.value), borderRadius: BorderRadius.circular(r))),
      );

  @override
  Widget build(BuildContext context) => Semantics(
        label: t('Loading…'),
        child: ListView(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.all(gutter),
          children: [
            block(26, w: 160),
            const SizedBox(height: 14),
            block(110, r: rHero),
            for (var i = 0; i < widget.rows; i++) ...[const SizedBox(height: gapCard), block(68, r: rCard)],
          ],
        ),
      );
}

/// An amount as printed everywhere. In Arabic the sign is a neutral character, so a leading minus
/// in an Arabic paragraph moved to the right of the digits and the wallet read «15.00-»; the
/// isolate keeps the whole figure left-to-right, sign first, with the separator and the decimal
/// point where they were.
/// Money in the school's own currency. The unit is added here, once, so no screen can show a bare
/// number and a figure can never be read as a count of something else.
// The amount and its unit are one figure, so the space between them does not break: an amount that
// ends a line and leaves "EGP" alone on the next one reads as two separate things.
String money(num? cents) => cents == null ? '-' : '${isoLtr((cents / 100).toStringAsFixed(2))}\u00A0${I18n.i.ar ? 'ج.م' : 'EGP'}';

/// A money figure on one line. It shrinks to the width it is given rather than wrapping, so a card
/// that runs out of room sets the amount smaller instead of printing "12345678." over "90 EGP".
class MoneyText extends StatelessWidget {
  const MoneyText(this.cents, {super.key, this.style, this.alignment = AlignmentDirectional.centerEnd});
  final num? cents;
  final TextStyle? style;
  final AlignmentGeometry alignment;
  @override
  Widget build(BuildContext context) => FittedBox(
        fit: BoxFit.scaleDown,
        alignment: alignment,
        child: Text(money(cents), maxLines: 1, softWrap: false, style: style),
      );
}

/// A count and its noun, in the form the number needs. Every form is its own dictionary entry, so
/// nothing here adds an "s" to a word: English supplies one and many, and Arabic also supplies a
/// dual, which is why a count of two gets its own string ("قسيمتا راتب") instead of the plural.
/// A noun whose dual reads the same as its plural can leave [two] out.
String countOf(num n, {required String one, String? two, required String many}) {
  final key = n == 1 ? one : (n == 2 && two != null ? two : many);
  return tf(key, {'n': '$n'});
}
/// A month the server sends as YYYY-MM: spelled, so it cannot be read as the year after the month.
String niceMonth(String raw) {
  final p = raw.split('-');
  if (p.length < 2) return raw;
  final y = int.tryParse(p[0]), m = int.tryParse(p[1]);
  if (y == null || m == null || m < 1 || m > 12) return raw;
  return '${(I18n.i.ar ? _monthsAr : _monthsEn)[m - 1]}$_nbsp$y';
}

/// A date range as a sentence: «من 1 سبتمبر 2026 إلى 30 يونيو 2027». A dash between two dates wraps
/// inside a narrow card and the break reads as two numbers, so a range is never printed as "a - b".
/// Each date is unbreakable and the template glues «من» to the first and «إلى» to the second, so the
/// only place a range can wrap is between the two dates. The ends go through niceDate: a range is a
/// period, so neither end says "Today".
String dateRangeText(String from, String to) => tf('{a} to {b}', {'a': niceDate(from), 'b': niceDate(to)});

String ymd(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
DateTime? parseYmd(String? s) => s == null ? null : DateTime.tryParse(s);

/// Loads data, shows progress, a plain error with Retry, and pull to refresh.
class Loader<T> extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.reloadKey, this.deniedMessage});
  /// What a person who is refused sees instead of the server's generic answer: who can do it.
  final String? deniedMessage;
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
    setState(() { f = n; });
    try {
      await n;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
        future: f,
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) {
            return const Skeleton();
          }
          if (s.hasError) return ErrorBox(message: niceError(s.error!), onRetry: reload, denied: isForbidden(s.error), deniedMessage: widget.deniedMessage);
          return widget.builder(c, s.data as T, reload);
        },
      );
}

class ErrorBox extends StatelessWidget {
  const ErrorBox({super.key, required this.message, this.onRetry, this.denied = false, this.deniedMessage});
  final String message;
  final VoidCallback? onRetry;
  /// The server answered 403: no Retry, and the message says who can do it when the screen knows.
  final bool denied;
  final String? deniedMessage;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(gutter),
          child: Container(
            padding: const EdgeInsets.all(gutter),
            decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), boxShadow: cardShadow),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 52, height: 52, decoration: BoxDecoration(color: badTint, borderRadius: BorderRadius.circular(16)), child: const Icon(Icons.cloud_off_outlined, size: 26, color: badColor)),
              const SizedBox(height: gapCard),
              Text(denied && deniedMessage != null ? serverText(deniedMessage!) : message, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyLarge),
              if (onRetry != null && !denied) ...[const SizedBox(height: 16), FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(t('Retry')))],
            ]),
          ),
        ),
      );
}

/// Nothing here yet: an icon, one sentence that says what is missing, and the one action that would
/// fill it when the screen has one.
///
/// The sentence is a whole sentence about this list, not the word "None": «لا شيء بانتظار التصحيح.»
/// alone leaves the reader without a next step, which is what this replaces. [actionLabel] is the
/// screen's primary action for this region (see [PrimaryAction]); a list that is empty because the
/// reader searched gets [onClear] instead, so "nothing matches" always has a way back.
///
/// It scrolls when the space is shorter than the words, so a 1.6 system text on a short tab wraps
/// instead of overflowing.
class EmptyBox extends StatelessWidget {
  const EmptyBox({super.key, required this.icon, required this.text, this.detail, this.actionLabel, this.onAction, this.actionIcon, this.onClear, this.clearLabel});
  final IconData icon;

  /// What is missing, in one sentence.
  final String text;

  /// Where the thing comes from, or what the reader can do about it, when the screen has no action
  /// to offer. An empty state that stops at "no notifications yet" leaves the reader with nothing.
  final String? detail;
  final String? actionLabel;
  final VoidCallback? onAction;
  final IconData? actionIcon;

  /// A search that found nothing: the way back to the whole list.
  final VoidCallback? onClear;
  final String? clearLabel;

  @override
  Widget build(BuildContext context) {
    final words = Column(mainAxisSize: MainAxisSize.min, children: [
      Container(width: 64, height: 64, decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(20)), child: Icon(icon, size: 30, color: brand)),
      const SizedBox(height: 16),
      // A heading, the same style a section heading uses, not a body style: in Arabic bodyMedium is
      // 16 like bodyLarge, so a headline set in bodyLarge and its detail in bodyMedium read as two
      // headlines stacked, which is what made the empty states look oversized at 1.6.
      ConstrainedBox(constraints: const BoxConstraints(maxWidth: 340), child: Text(text, textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium?.copyWith(color: ink2))),
      if (detail != null) ...[
        const SizedBox(height: 8),
        ConstrainedBox(constraints: const BoxConstraints(maxWidth: 340), child: Text(detail!, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: ink3))),
      ],
      if (onClear != null) ...[const SizedBox(height: 16), SecondaryAction(clearLabel ?? t('Show everything'), onPressed: onClear, icon: const Icon(Icons.close))],
      if (actionLabel != null && onAction != null) ...[const SizedBox(height: 16), PrimaryAction(t(actionLabel!), onPressed: onAction, icon: actionIcon == null ? null : Icon(actionIcon))],
    ]);
    return LayoutBuilder(builder: (c, box) {
      final centred = Center(child: Padding(padding: EdgeInsets.all(spaceFor(context, 8)), child: words));
      // Inside a list the height is unbounded and the list already scrolls; inside a tab it is not,
      // and a long sentence at a large text scale needs a scroll of its own.
      if (!box.hasBoundedHeight) return centred;
      return SingleChildScrollView(child: ConstrainedBox(constraints: BoxConstraints(minHeight: box.maxHeight), child: centred));
    });
  }
}

/// # One primary action per screen, or per region
///
/// A region is a screen body, a card, a sheet or a dialog. Each region has exactly one filled action:
/// the thing that region is for. Every other action there is outlined ([SecondaryAction]), and a
/// destructive one is outlined in the danger colour and sits on its own line ([DestructiveAction]),
/// never beside the primary as an equal.
///
/// These three widgets are the only way the app draws those three weights, so the rule is decided
/// once here instead of again on every screen. A screen whose one action floats above the bar uses
/// [primaryFab]: same colour, same words, same radius, so it reads as the same kind of decision.
///
/// Two actions of equal weight side by side with nothing primary is what this replaces: the reader
/// could not tell which one the screen was for, and a filled button plus outlined ones with no rule
/// between them read as two competing invitations.
class PrimaryAction extends StatelessWidget {
  const PrimaryAction(this.label, {super.key, required this.onPressed, this.icon, this.expand = false});
  final String label;
  final VoidCallback? onPressed;

  /// An icon that belongs to this action. Pass a [DirectionalIcon] for anything that points.
  final Widget? icon;

  /// Fill the width: the single action at the end of a form or a page.
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final b = icon == null
        ? FilledButton(onPressed: onPressed, child: Text(label))
        : FilledButton.icon(onPressed: onPressed, icon: icon!, label: Text(label));
    return expand ? SizedBox(width: double.infinity, child: b) : b;
  }
}

/// Any number of secondary actions in a region: outlined, never filled, never the same weight as the
/// primary.
class SecondaryAction extends StatelessWidget {
  const SecondaryAction(this.label, {super.key, required this.onPressed, this.icon, this.expand = false});
  final String label;
  final VoidCallback? onPressed;
  final Widget? icon;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final b = icon == null
        ? OutlinedButton(onPressed: onPressed, child: Text(label))
        : OutlinedButton.icon(onPressed: onPressed, icon: icon!, label: Text(label));
    return expand ? SizedBox(width: double.infinity, child: b) : b;
  }
}

/// A destructive action: outlined in the danger colour, on its own line, with the consequence in
/// words under it when there is one. It is never the filled button a thumb lands on out of habit, and
/// it is never next to the primary as an equal.
/// The ink of a destructive action: the overdue badge's pale red, with the text a step darker than
/// [badColor] so it is readable on its own tint.
const destructiveInk = Color(0xFF7A2A17);

/// A destructive action: it takes something away.
///
/// The rule for this token is that a destructive action never shares weight or position with a
/// routine one. It is never the filled action of a region, never the same style as the buttons on
/// either side of it, and it never sits as a peer in a run of identical buttons; where it has to
/// share a region, it goes under a divider ([ActionBar.destructive]). Its label says what it
/// removes, not just "Remove". It wears the overdue badge's pale red with the text a step darker, so
/// it is recognisable before it is read.
///
/// Nothing here confirms for you: a screen that removes something a person cannot put back asks
/// first with confirm(); a screen where the action is undone by adding the thing again does not.
class DestructiveAction extends StatelessWidget {
  const DestructiveAction(this.label, {super.key, required this.onPressed, this.icon, this.hint, this.compact = false, this.expand = false});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;

  /// What happens that cannot be taken back, in one short sentence.
  final String? hint;

  /// Icon size, for a row that already holds the field the action belongs to. The label becomes the
  /// tooltip, so the words are still there for anyone who needs them.
  final bool compact;

  final bool expand;

  static ButtonStyle get style => TextButton.styleFrom(
        foregroundColor: destructiveInk,
        backgroundColor: badTint,
        minimumSize: const Size(0, 48),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rButton), side: BorderSide(color: badColor.withValues(alpha: 0.35))),
      );

  @override
  Widget build(BuildContext context) {
    if (compact) {
      return IconButton(
        tooltip: label,
        onPressed: onPressed,
        style: IconButton.styleFrom(foregroundColor: destructiveInk, backgroundColor: badTint),
        icon: DirectionalIcon(icon ?? Icons.delete_outline, size: 20),
      );
    }
    final b = icon == null
        ? TextButton(style: style, onPressed: onPressed, child: Text(label))
        : TextButton.icon(style: style, onPressed: onPressed, icon: DirectionalIcon(icon!, size: 18), label: Text(label));
    final row = expand ? SizedBox(width: double.infinity, child: b) : b;
    if (hint == null) return row;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      row,
      const SizedBox(height: 6),
      Text(hint!, style: const TextStyle(fontSize: 12.5, color: ink3, height: 1.4)),
    ]);
  }
}

/// The primary action of a whole screen, floating above the bar. Same brand fill, same radius and the
/// same label style as [PrimaryAction]: a screen whose action floats and a screen whose action sits in
/// the body read as the same decision, which is the rule the floating buttons used to break.

/// How much room a list needs at its foot so its last card can be scrolled clear of the floating
/// primary. It is derived from the button's own label at the reader's text scale plus the bar under
/// it, not from a fixed number: at 1.6 the pill is taller than the constant was and sat on top of
/// the last card.
double fabClearance(BuildContext context) {
  final line = MediaQuery.textScalerOf(context).scale(14) * 1.25;
  final fab = (line + 2 * 16).clamp(56.0, 128.0);
  return navBarClearance + fab + sp8;
}

FloatingActionButton primaryFab(String label, {required Widget icon, required VoidCallback? onPressed, String? tooltip}) => FloatingActionButton.extended(
      backgroundColor: brand,
      foregroundColor: Colors.white,
      onPressed: onPressed,
      tooltip: tooltip ?? label,
      icon: icon,
      label: Text(label),
    );

/// The actions of one region in one place: the primary, then the secondary ones, wrapping onto as
/// many lines as the width and the system text size need. A destructive action goes under a divider,
/// apart from the rest, because it is not the same kind of decision.
class ActionBar extends StatelessWidget {
  const ActionBar({super.key, required this.primary, this.secondaries = const [], this.destructive, this.spacing = sp8, this.alignment = WrapAlignment.start});
  final Widget primary;
  final List<Widget> secondaries;
  final Widget? destructive;
  final double spacing;
  final WrapAlignment alignment;

  @override
  Widget build(BuildContext context) {
    assert(secondaries.every((w) => w is! FilledButton && w is! PrimaryAction), 'A region has one filled action: every other action in this bar is a SecondaryAction.');
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: spacing, runSpacing: spacing, alignment: alignment, crossAxisAlignment: WrapCrossAlignment.center, children: [primary, ...secondaries]),
      if (destructive != null) ...[const SizedBox(height: sp16), const Divider(height: 1), const SizedBox(height: sp16), destructive!],
    ]);
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(spaceFor(context, 1), spaceFor(context, 8) + spaceFor(context, 2), spaceFor(context, 1), spaceFor(context, 2)),
        child: LayoutBuilder(builder: (c, box) {
          // A header action keeps its own words: at a large text size it may take at most most of
          // the row, and its label wraps inside that, instead of running off the screen edge and
          // squeezing the title to nothing. At a normal size it is narrower than the cap and
          // nothing changes.
          final cap = box.maxWidth.isFinite && box.maxWidth > 0 ? box.maxWidth * 0.6 : double.infinity;
          return Row(children: [
            Expanded(child: Semantics(header: true, child: Text(text, style: Theme.of(c).textTheme.titleMedium))),
            if (trailing != null) ...[const SizedBox(width: sp8), ConstrainedBox(constraints: BoxConstraints(maxWidth: cap), child: trailing!)],
          ]);
        }),
      );
}

/// The tab strip under the app bar. It gets its own surface and a 1px divider, so it reads as a band
/// of chrome and the content below starts on a clean edge instead of running into the tabs.
class TabBand extends StatelessWidget {
  const TabBand({super.key, required this.child, this.border = true});
  final Widget child;

  /// A band inside a [PinnedStrip] leaves the rule to the strip, so the group draws one line.
  final bool border;
  @override
  Widget build(BuildContext context) => Material(
        color: cardColor,
        child: DecoratedBox(
          decoration: BoxDecoration(border: border ? const Border(bottom: BorderSide(color: lineColor)) : null),
          child: child,
        ),
      );
}

/// The strip that stays on screen above a list: a search field, a band of filter chips, or both.
///
/// It carries the page's own background and a hairline under it, so a card scrolling up goes under
/// a bar instead of being cut flush against the chips. Without a surface of its own the cut text
/// butts straight into the strip and reads as a layout bug rather than as content leaving.
class PinnedStrip extends StatelessWidget {
  const PinnedStrip({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Material(
        color: paper,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          child,
          // The one rule for the whole pinned group sits here, and a few pixels of page background
          // follow it, so content scrolling up is clipped below the line instead of touching it.
          Container(
            height: 6,
            decoration: const BoxDecoration(color: paper, border: Border(top: BorderSide(color: lineColor))),
          ),
        ]),
      );
}

/// The tab strip a screen uses above its list. The tabs scroll sideways and size to their labels
/// instead of sharing the width, so no tab ever shows a word with its tail cut off: "Approva" was
/// what a fixed-width strip did to "Approvals" at 1.6.
class TabStrip extends StatelessWidget {
  const TabStrip({super.key, required this.tabs});
  final List<Widget> tabs;
  @override
  Widget build(BuildContext context) => TabBand(child: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: tabs));
}

/// A band of filter chips on the tab strip: it scrolls sideways when the labels do not fit and it
/// grows downwards with the reader's system text size. A fixed 52-high box around a horizontal list
/// clipped the chip label at 1.6, and a clipped filter is a filter the reader cannot use.
class ChipBand extends StatefulWidget {
  const ChipBand({super.key, required this.children, this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 8), this.border = true});
  final List<Widget> children;
  final EdgeInsets padding;
  final bool border;
  @override
  State<ChipBand> createState() => _ChipBandState();
}

/// The keys on the two edge cues. A test asks for them by name: a band with more chips past an edge
/// has to say so, and a band that fits, or is scrolled to that end, has to stay quiet.
const bandMoreKey = Key('chip-band-more');
const bandStartKey = Key('chip-band-start');

class _ChipBandState extends State<ChipBand> {
  final _scroll = ScrollController();
  bool _more = false, _before = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
  }

  @override
  void didUpdateWidget(ChipBand old) {
    super.didUpdateWidget(old);
    // A new text size or a different set of chips changes the content width after the frame.
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _measure() {
    if (!mounted || !_scroll.hasClients) return;
    final p = _scroll.position;
    // Each edge speaks for itself: the trailing one while there is more past it, the leading one
    // once the first chips have scrolled away. A band with a hard-clipped chip on one side and a cue
    // on the other reads as if the clipped side were the beginning of the list.
    final more = (p.maxScrollExtent - p.pixels) > 0.5;
    final before = p.pixels > 0.5;
    if (more != _more || before != _before) setState(() {
      _more = more;
      _before = before;
    });
  }

  @override
  Widget build(BuildContext context) => TabBand(
        border: widget.border,
        child: Stack(children: [
          NotificationListener<ScrollNotification>(
            onNotification: (_) {
              _measure();
              return false;
            },
            child: SingleChildScrollView(
              controller: _scroll,
              scrollDirection: Axis.horizontal,
              padding: widget.padding,
              child: Row(children: [for (var i = 0; i < widget.children.length; i++) ...[if (i > 0) const SizedBox(width: 8), widget.children[i]]]),
            ),
          ),
          if (_before) PositionedDirectional(start: 0, top: 0, bottom: 0, child: _BandEdge(key: bandStartKey, atStart: true, rtl: Directionality.of(context) == TextDirection.rtl)),
          if (_more) PositionedDirectional(end: 0, top: 0, bottom: 0, child: _BandEdge(key: bandMoreKey, atStart: false, rtl: Directionality.of(context) == TextDirection.rtl)),
        ]),
      );
}

/// The edge of a band that has more chips past it: a fade into the band's own colour and a chevron,
/// so the last chip cut at the screen edge reads as "there is more" instead of as a broken layout.
/// It says nothing when everything fits, and it fades out once the band is scrolled to its end.
class _BandEdge extends StatelessWidget {
  const _BandEdge({super.key, required this.rtl, required this.atStart});
  final bool rtl;

  /// True for the reading-start edge, false for the far one. In Arabic the start is on the right.
  final bool atStart;
  @override
  Widget build(BuildContext context) {
    final outer = atStart == rtl ? Alignment.centerRight : Alignment.centerLeft;
    final inner = atStart == rtl ? Alignment.centerLeft : Alignment.centerRight;
    // Which way the chevron points is decided by the edge, not by the language: both go through
    // DirectionalIcon, so the mirroring for Arabic is still ui.dart's to decide.
    Widget glyph;
    if (atStart) {
      glyph = DirectionalIcon(backChevron, size: 16, color: ink3);
    } else {
      glyph = DirectionalIcon(forwardChevron, size: 16, color: ink3);
    }
    return IgnorePointer(
      child: AnimatedOpacity(
        opacity: 1,
        duration: const Duration(milliseconds: 120),
        child: Container(
          width: 34,
          alignment: AlignmentDirectional.center,
          decoration: BoxDecoration(
            gradient: LinearGradient(begin: outer, end: inner, colors: [cardColor, cardColor.withValues(alpha: 0)]),
          ),
          child: glyph,
        ),
      ),
    );
  }
}

/// A label and the value that belongs to it: the label small and quiet, an explicit 8 gap, then the
/// value at normal weight. Used wherever a row prints "due <date>" so the label reads as a caption
/// instead of running into the date. The icon, when there is one, keeps 6 before the label.
class MetaLine extends StatelessWidget {
  const MetaLine(this.label, this.value, {super.key, this.icon, this.valueStyle, this.labelWidth});
  final String label, value;
  final IconData? icon;
  final TextStyle? valueStyle;

  /// A fixed label width, so the values in a stack of lines start at the same x.
  final double? labelWidth;
  @override
  Widget build(BuildContext context) {
    // Label and value sit on one line while they fit and the value drops to its own line when they
    // do not. A spelled date in a card 148 wide overflowed by 55 at the default text size, and a
    // larger system text only makes the line longer; a Row cannot wrap, a Wrap can.
    final lab = Row(mainAxisSize: MainAxisSize.min, children: [
      if (icon != null) ...[Icon(icon, size: 15, color: ink3), const SizedBox(width: 6)],
      // The label keeps the column width while there is room for it and gives way when the card is
      // narrower than the icon plus the word: a 67-wide cell overflowed by 5 even after the value
      // learned to wrap.
      Flexible(child: ConstrainedBox(constraints: BoxConstraints(maxWidth: labelWidth ?? double.infinity), child: Text(label, style: const TextStyle(fontSize: 12, color: ink3, fontWeight: FontWeight.w500)))),
    ]);
    return Wrap(spacing: 8, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
      lab,
      Text(value, style: valueStyle ?? const TextStyle(fontSize: 13.5, color: ink)),
    ]);
  }
}

/// A date range as two labelled lines, one per end. At 360 a card leaves about 232dp for text, less
/// than one line of two spelled dates, so a range gets a line per end instead of fighting the width.
/// A range is a period, so both ends are plain dates and neither says "Today".
class DateRange extends StatelessWidget {
  const DateRange(this.from, this.to, {super.key, this.icon});
  final String from, to;
  final IconData? icon;
  static const _labelStyle = TextStyle(fontSize: 12, color: ink3, fontWeight: FontWeight.w500);

  double _labelWidth(String s, TextScaler scaler) {
    final p = TextPainter(text: TextSpan(text: s, style: _labelStyle), textDirection: TextDirection.ltr, textScaler: scaler, maxLines: 1)..layout();
    return p.width;
  }

  @override
  Widget build(BuildContext context) {
    // The two labels are different widths ("Starts" and "Ends"), so in a stack the values would
    // start at different x. One width for the column, taken from the wider label, lines them up.
    final scaler = MediaQuery.textScalerOf(context);
    final a = _labelWidth(t('Starts'), scaler), b = _labelWidth(t('Ends'), scaler);
    final w = a > b ? a : b;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      MetaLine(t('Starts'), niceDate(from), icon: icon, labelWidth: w),
      const SizedBox(height: 6),
      MetaLine(t('Ends'), niceDate(to), icon: icon, labelWidth: w),
    ]);
  }
}

/// A card block. Children are laid out in a column.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.children, this.padding = const EdgeInsets.all(gutter)});
  final List<Widget> children;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), boxShadow: cardShadow),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: children),
      );
}

/// A figure that never wraps and never splits. It renders on one line at whatever size fits the
/// width it has, so a money value can never break at the decimal point and read as two numbers.
/// The system text scale is capped for figures: a number that fills the page is not more readable,
/// it just takes the page. Labels are not figures and keep their full scale.
class FigureText extends StatelessWidget {
  const FigureText(this.text, {super.key, required this.style, this.alignment = AlignmentDirectional.centerStart, this.maxScale = 1.15});
  final String text;
  final TextStyle style;
  final AlignmentGeometry alignment;
  final double maxScale;
  @override
  Widget build(BuildContext context) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: maxScale)),
        child: FittedBox(fit: BoxFit.scaleDown, alignment: alignment, child: Text(text, maxLines: 1, softWrap: false, style: style)),
      );
}

/// Big green block with one number. Eyebrow above, the figure in the display face, a line below.
class HeroCard extends StatelessWidget {
  const HeroCard({super.key, required this.eyebrow, required this.figure, this.line, this.unit});
  final String eyebrow, figure;
  final String? line, unit;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: EdgeInsets.symmetric(horizontal: spaceFor(context, 6), vertical: spaceFor(context, 6)),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(rHero), gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [brand, brandDark])),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(eyebrow, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: Colors.white.withValues(alpha: 0.82))),
          const SizedBox(height: 8),
          Row(children: [
            Flexible(child: FigureText(figure, alignment: AlignmentDirectional.centerStart, style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 44, fontWeight: FontWeight.w600, color: Colors.white, height: 1.1, fontFeatures: [FontFeature.liningFigures()]))),
            if (unit != null) ...[const SizedBox(width: 8), Text(unit!, style: TextStyle(fontSize: 17, color: Colors.white.withValues(alpha: 0.85)))],
          ]),
          if (line != null) ...[const SizedBox(height: 6), Text(line!, style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: Colors.white.withValues(alpha: 0.88)))],
        ]),
      );
}

/// Status chip. A dot or icon plus a word, never colour alone.
/// A state you read, not a control: "Paid", "Low", "Overdue". It carries no fill, because a filled
/// pill is what the app uses for a chip you can press, and a state that looks pressable is a lie.
/// The colour is in the text and in a hairline outline.
class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.color = infoColor, this.icon, this.maxLines = 1});
  final String text;

  /// A pill that carries a sentence and a figure wraps to this many lines instead of cutting the figure.
  final int maxLines;
  final Color color;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        decoration: BoxDecoration(
          color: Colors.transparent,
          border: Border.all(color: color.withValues(alpha: 0.45)),
          borderRadius: BorderRadius.circular(99),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) DirectionalIcon(icon!, size: 14, color: color) else Container(width: 7, height: 7, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          const SizedBox(width: 6),
          Flexible(child: FitLabel(text, maxLines: maxLines, textAlign: TextAlign.start, style: TextStyle(color: color, fontSize: 13, fontWeight: FontWeight.w600, height: 1.3))),
        ]),
      );
}



/// A label and a figure side by side. The gap between them never goes below [minGap] at any scale:
/// a figure sitting hard against the last letter of its label reads as part of the word.
class LabelFigureRow extends StatelessWidget {
  const LabelFigureRow({super.key, required this.label, required this.figure, required this.figureStyle, this.leading, this.leadingGap = 14, this.minGap = sp12, this.figureShare = 0.42});
  final Widget label;
  final String figure;
  final TextStyle figureStyle;
  final Widget? leading;
  final double leadingGap, minGap;
  final double figureShare;
  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (c, box) => Row(children: [
        if (leading != null) ...[leading!, SizedBox(width: leadingGap)],
        Expanded(child: label),
        SizedBox(width: minGap),
        ConstrainedBox(
          constraints: BoxConstraints(maxWidth: box.maxWidth * figureShare),
          child: FigureText(figure, alignment: AlignmentDirectional.centerEnd, style: figureStyle),
        ),
      ]));
}

/// A row of stat tiles that lays itself out by the width each tile actually gets, not by the text
/// scale. A tile narrower than [minTileWidth] is not readable, so the row drops to two per line and,
/// if that is still too narrow, to one. The rule is width, so it holds on a narrow phone at 1.0 as
/// well as on a wider one at 1.6, and it does not need a new threshold when a tile is added.
class StatRow extends StatelessWidget {
  const StatRow({super.key, required this.tiles, this.minTileWidth = 96, this.crossAxisAlignment = CrossAxisAlignment.center});
  final List<Widget> tiles;
  final double minTileWidth;
  final CrossAxisAlignment crossAxisAlignment;
  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (c, box) {
        final width = box.maxWidth;
        var per = tiles.length;
        while (per > 1 && width / per < minTileWidth) {
          per = per > 2 ? 2 : 1;
        }
        if (per >= tiles.length) return Row(crossAxisAlignment: crossAxisAlignment, children: tiles);
        final rows = <Widget>[];
        for (var i = 0; i < tiles.length; i += per) {
          final chunk = tiles.sublist(i, i + per > tiles.length ? tiles.length : i + per);
          rows.add(Padding(
            padding: EdgeInsets.only(top: i == 0 ? 0 : gapCard),
            child: Row(crossAxisAlignment: crossAxisAlignment, children: chunk),
          ));
        }
        return Column(children: rows);
      });
}

/// A label that never breaks inside a word. Text wraps between words as usual; when one word is
/// wider than the space, the type shrinks (down to [minScale]) instead of splitting the word, and
/// past that the word is ellipsized. "Applicatio" over "ns" in a stat card is what this stops.
class FitLabel extends StatelessWidget {
  const FitLabel(this.text, {super.key, this.style, this.maxLines = 2, this.minScale = 0.75, this.textAlign = TextAlign.center});
  final String text;
  final TextStyle? style;
  final int maxLines;
  final double minScale;
  final TextAlign textAlign;

  double _widestWord(TextStyle style, TextScaler scaler) {
    var widest = 0.0;
    for (final w in text.split(RegExp(r'\s+'))) {
      if (w.isEmpty) continue;
      final p = TextPainter(text: TextSpan(text: w, style: style), textDirection: TextDirection.ltr, textScaler: scaler, maxLines: 1)..layout();
      if (p.width > widest) widest = p.width;
    }
    return widest;
  }

  @override
  Widget build(BuildContext context) {
    final base = style ?? const TextStyle(fontSize: 12.5);
    final scaler = MediaQuery.textScalerOf(context);
    return LayoutBuilder(builder: (c, box) {
      var size = base.fontSize ?? 12.5;
      if (box.maxWidth.isFinite && box.maxWidth > 0) {
        // A single word has no space to break at, so it keeps shrinking past the usual floor
        // instead of being cut or split. Multi-word labels shrink to the floor and then wrap.
        final floor = (base.fontSize ?? 12.5) * (text.trim().contains(' ') ? minScale : 0.3);
        // Two things can go wrong and both lose words: a word wider than the column (split in half)
        // and a block that needs more lines than it is given (cut with an ellipsis). Shrink until
        // neither holds, down to the floor, so a long name is set smaller instead of being cut.
        for (var i = 0; i < 24; i++) {
          final s = base.copyWith(fontSize: size);
          final widest = _widestWord(s, scaler);
          if (widest > box.maxWidth + 0.5) {
            final next = (size * (box.maxWidth / widest * 0.95)).clamp(floor, size);
            if (next >= size - 0.01) break;
            size = next;
            continue;
          }
          final p = TextPainter(text: TextSpan(text: text, style: s), textDirection: Directionality.of(c), textScaler: scaler, maxLines: maxLines)..layout(maxWidth: box.maxWidth);
          if (!p.didExceedMaxLines) break;
          final next = size * 0.94;
          if (next < floor) break;
          size = next;
        }
      }
      // A word wider than the space it has is split by the text layoutter, which is how "Applicati"
      // and "ons" ended up on two lines. Past the shrink floor the word is clipped with an ellipsis
      // rather than broken in half.
      final stillWide = box.maxWidth.isFinite && box.maxWidth > 0 && _widestWord(base.copyWith(fontSize: size), scaler) > box.maxWidth;
      // One word cannot wrap between words, so it is never allowed to split: it shrinks, and past
      // the floor it is ellipsized.
      final singleWord = !text.trim().contains(' ');
      return Text(text, maxLines: maxLines, softWrap: !(stillWide || singleWord), overflow: TextOverflow.ellipsis, textAlign: textAlign, style: base.copyWith(fontSize: size));
    });
  }
}

class StatTile extends StatelessWidget {
  const StatTile(this.value, this.label, {super.key, this.color, this.flush = false});
  final String value;
  final String label;
  final Color? color;

  /// Drop the outer half of the gap so a row of tiles lines up with the page gutter instead of sitting 4 in.
  final bool flush;
  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          margin: EdgeInsets.symmetric(horizontal: flush ? 0 : 4),
          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
          decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), boxShadow: cardShadow),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            // A money figure such as 10000.00 is wider than the cell at 25 and used to wrap onto two lines.
            FigureText(value, alignment: AlignmentDirectional.center, style: TextStyle(fontFamily: displayFont, fontFamilyFallback: const [arabicFont], fontSize: 25, fontWeight: FontWeight.w600, color: color ?? ink, height: 1.2)),
            const SizedBox(height: 6),
            // Two lines are reserved even when the label needs one, so the cards in a row are the
            // same height and the row cannot go ragged. The label itself never splits a word.
            ConstrainedBox(constraints: BoxConstraints(minHeight: MediaQuery.textScalerOf(context).scale(12.5) * 1.25 * 2), child: Align(alignment: Alignment.topCenter, child: FitLabel(label, maxLines: 2, minScale: 0.45, style: const TextStyle(fontSize: 12.5, color: ink2, height: 1.25)))),
          ]),
        ),
      );
}

/// Shows only when a request just failed because the phone could not reach the server.
class OfflineBanner extends StatelessWidget {
  const OfflineBanner({super.key});
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<bool>(
        valueListenable: Api.offline,
        builder: (c, off, _) => off
            ? Semantics(
                liveRegion: true,
                child: Container(
                  width: double.infinity,
                  margin: const EdgeInsets.fromLTRB(gutter, 0, gutter, 8),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(color: saffronTint, borderRadius: BorderRadius.circular(14)),
                  child: Row(children: [const Icon(Icons.wifi_off, size: 20, color: warnColor), const SizedBox(width: 10), Expanded(child: Text(t('You are offline. Showing what is on screen.'), style: const TextStyle(color: warnColor, fontWeight: FontWeight.w600, fontSize: 13.5)))]),
                ),
              )
            : const SizedBox.shrink(),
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
        decoration: InputDecoration(labelText: label),
        items: items,
        onChanged: onChanged,
      );
}

/// The one text style of every slot in the bar, in every role and both languages.
/// One family, one size, one weight: the selected slot differs by its pill and colour
/// only, so selecting a slot never changes its width.
const barLabelStyle = TextStyle(fontFamily: arabicFont, fontSize: 11.5, height: 1.3, fontWeight: FontWeight.w600);

/// The chevron that says "this opens something", and the one that says "back".
///
/// One place decides which way they point: forward is right in English and left in
/// Arabic, and Material's chevron glyphs already mirror themselves in right-to-left
/// (IconData.matchTextDirection is true for both). Naming a side by hand therefore
/// flips them twice and points them backwards in Arabic. Never pick a chevron with
/// Directionality; use these.
const IconData forwardChevron = Icons.chevron_right;
const IconData backChevron = Icons.chevron_left;

/// An icon that points somewhere: an arrow, a send, a sign-in or a sign-out.
///
/// This is the only place in the app allowed to flip an icon. Material marks most
/// direction icons as mirroring themselves in right-to-left (`matchTextDirection`),
/// and those are left alone so the framework mirrors them once. The few that show a
/// reading direction without being marked are flipped here. Never wrap an icon in a
/// flip yourself, and never pick a side with Directionality.
///
/// The test is meaning, not shape: an icon that says "onward" or "in" follows the
/// reader, so login and logout flip. An icon that is a symbol in its own right keeps
/// the orientation it was drawn in, so play_arrow stays pointing right even in
/// Arabic: a left-pointing triangle reads as back, and media controls are the same
/// in every language.
class DirectionalIcon extends StatelessWidget {
  const DirectionalIcon(this.icon, {super.key, this.size, this.color, this.semanticLabel});
  final IconData icon;
  final double? size;
  final Color? color;
  final String? semanticLabel;

  /// Icons that point somewhere but are not marked as mirroring themselves.
  static const pointsSomewhere = <IconData>[Icons.login, Icons.logout];

  @override
  Widget build(BuildContext context) {
    final drawn = Icon(icon, size: size, color: color, semanticLabel: semanticLabel);
    final flip = pointsSomewhere.contains(icon) && Directionality.of(context) == TextDirection.rtl;
    return flip ? Transform.flip(flipX: true, child: drawn) : drawn;
  }
}

/// One list row in the v6 look: icon tile, title, a quieter second line, a status or figure at the end and a mirrored chevron when the row opens something.
class RowCard extends StatelessWidget {
  const RowCard({super.key, this.leading, this.title, this.subtitle, this.trailing, this.onTap, this.margin = const EdgeInsets.symmetric(vertical: 4), this.enabled = true, this.selected = false, this.isThreeLine, this.minVerticalPadding, this.dense, this.contentPadding, this.onLongPress});
  final Widget? leading, title, subtitle, trailing;
  final VoidCallback? onTap, onLongPress;
  final EdgeInsetsGeometry margin;
  final bool enabled, selected;
  final bool? isThreeLine, dense;
  final double? minVerticalPadding;
  final EdgeInsetsGeometry? contentPadding;

  @override
  Widget build(BuildContext context) {
    Widget? lead = leading;
    if (lead is Icon) {
      lead = Container(width: 44, height: 44, decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(rChip + 2)), child: IconTheme.merge(data: const IconThemeData(color: brandDark, size: 22), child: lead));
    }
    final body = Row(children: [
      if (lead != null) ...[lead, const SizedBox(width: 12)],
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          if (title != null) DefaultTextStyle.merge(style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5, color: enabled ? ink : ink3), child: title!),
          if (subtitle != null) DefaultTextStyle.merge(style: const TextStyle(fontSize: 13.5, color: ink2, height: 1.45), child: subtitle!),
        ]),
      ),
      if (trailing != null) ...[const SizedBox(width: 12), DefaultTextStyle.merge(style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: ink), child: trailing!)]
      else if (onTap != null) ...[const SizedBox(width: 8), const Icon(forwardChevron, color: ink3)],
    ]);
    return Padding(
      padding: margin,
      child: Material(
        color: selected ? brandTint : cardColor,
        borderRadius: BorderRadius.circular(rCard),
        child: InkWell(
          borderRadius: BorderRadius.circular(rCard),
          onTap: enabled ? onTap : null,
          onLongPress: enabled ? onLongPress : null,
          child: Container(
            constraints: const BoxConstraints(minHeight: 68),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: selected ? brand : lineColor)),
            child: body,
          ),
        ),
      ),
    );
  }
}

/// A form or action error: an icon and the words on a soft red ground, never colour alone.
class InlineError extends StatelessWidget {
  const InlineError(this.message, {super.key});
  final String message;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: badTint, borderRadius: BorderRadius.circular(rChip + 2)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.error_outline, size: 18, color: badColor),
          const SizedBox(width: 8),
          Expanded(child: Text(message, style: const TextStyle(color: badColor, fontSize: 13.5, height: 1.45, fontWeight: FontWeight.w500))),
        ]),
      );
}

/// A found or saved result: an icon and the words on a soft green ground.
class InlineOk extends StatelessWidget {
  const InlineOk(this.message, {super.key});
  final String message;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: okTint, borderRadius: BorderRadius.circular(rChip + 2)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.check_circle_outline, size: 18, color: okColor),
          const SizedBox(width: 8),
          Expanded(child: Text(message, style: const TextStyle(color: okColor, fontSize: 14, height: 1.45, fontWeight: FontWeight.w600))),
        ]),
      );
}

/// Card for a list row: a tinted icon tile, title and quiet lines, a status or figure at the end, an optional footer row. Taps like the RowCard it replaces.
class InfoCard extends StatelessWidget {
  const InfoCard({super.key, required this.icon, required this.title, this.lines = const [], this.trailing, this.footer, this.tint = brandTint, this.iconColor = brandDark, this.onTap, this.tileText, this.meta});
  final IconData icon;
  final String title;
  // A line is a string, or a list of parts joined by a middot that is only drawn between two parts
  // that land on the same line (see PhraseLine).
  final List<Object> lines;
  final Widget? trailing, footer, meta;
  final Color tint, iconColor;
  final VoidCallback? onTap;
  final String? tileText;
  static bool _lineHasText(Object l) => l is List ? l.any((p) => '$p'.trim().isNotEmpty) : '$l'.trim().isNotEmpty;

  static Widget _lineWidget(BuildContext c, Object l) => l is List
      ? PhraseLine([for (final p in l) '$p'], style: const TextStyle(color: ink2))
      : _ltrAware('$l', const TextStyle(color: ink2));

  @override
  Widget build(BuildContext context) {
    // Past 1.25 the badge moves under the title instead of beside it. A status pill is secondary
    // information and at a larger system text it was taking the width the description needed,
    // leaving one word per line.
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.25;
    final head = <Widget>[
      Container(width: 44, height: 44, decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(12)), child: tileText != null ? Center(child: Text(tileText!, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: iconColor))) : Icon(icon, color: iconColor)),
      const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        _ltrAware(title, Theme.of(context).textTheme.titleMedium),
        for (final l in lines.where(_lineHasText)) Padding(padding: EdgeInsets.only(top: spaceFor(context, 1)), child: _lineWidget(context, l)),
        if (meta != null) Padding(padding: const EdgeInsets.only(top: 4), child: meta!),
      ])),
    ];
    final card = Panel(children: [
      if (stacked)
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: lines.any(_lineHasText) ? CrossAxisAlignment.start : CrossAxisAlignment.center, children: head),
          if (trailing != null) Padding(padding: const EdgeInsetsDirectional.only(start: 56, top: 8), child: trailing),
        ])
      else
        Row(crossAxisAlignment: lines.any(_lineHasText) ? CrossAxisAlignment.start : CrossAxisAlignment.center, children: [...head, if (trailing != null) Padding(padding: const EdgeInsetsDirectional.only(start: sp12), child: trailing)]),
      if (footer != null) ...[const Divider(height: 28), footer!],
    ]);
    if (onTap == null) return card;
    return Material(color: Colors.transparent, child: InkWell(borderRadius: BorderRadius.circular(rCard), onTap: onTap, child: card));
  }
}
