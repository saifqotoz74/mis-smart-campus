import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:shared_preferences/shared_preferences.dart';
import 'ar_extra.dart';

/// Same idea as the web apps: the English text is the key, Arabic comes from a dictionary.
/// assets/ar.json is the web dictionary (copied), ar_extra.dart adds the app-only texts.
class I18n extends ChangeNotifier {
  I18n._();
  static final I18n i = I18n._();
  bool ar = true;
  final Map<String, String> _dict = {};

  Future<void> load({String? json}) async {
    final raw = json ?? await rootBundle.loadString('assets/ar.json');
    _dict
      ..clear()
      ..addAll((jsonDecode(raw) as Map).map((k, v) => MapEntry('$k', '$v')))
      ..addAll(arExtra);
    final p = await SharedPreferences.getInstance();
    ar = (p.getString('lang') ?? 'ar') == 'ar';
  }

  Future<void> setArabic(bool v) async {
    ar = v;
    final p = await SharedPreferences.getInstance();
    await p.setString('lang', v ? 'ar' : 'en');
    notifyListeners();
  }

  String tr(String s) => ar ? (_dict[s] ?? s) : s;
  bool has(String s) => _dict.containsKey(s);
}

String t(String s) => I18n.i.tr(s);

/// Replaces {name} placeholders after translating.
/// The fee plan name the school types against an invoice, as the phrases it is made of, each in the
/// reader's language. A plan is usually named for its grade as well as its term ("Term 1 tuition -
/// Grade 1"), so the name is split on its separators and each part is translated on its own: no
/// translated suffix is glued to a translated term, and a reader never has to reassemble a phrase.
/// The screen renders the phrases with PhraseLine, which keeps each one whole.
List<String> invoiceParts(String raw) => raw
    .split(RegExp(r'\s+[-\u2013\u2014]+\s+'))
    .map((p) => p.trim().replaceAll(RegExp(r'^[-\u2013\u2014]+\s*|\s*[-\u2013\u2014]+$'), ''))
    .where((p) => p.isNotEmpty)
    .map(gradeLabel)
    .toList();

/// The same phrases as one string, for anywhere that needs the text rather than a widget.
String invoiceBody(String raw) => invoiceParts(raw).join(' · ');

/// A grade name in the reader's language, the one table every screen and the invoice body share.
/// "Grade 1" to "Grade 12" are ordinals in the dictionary; a bare number is mapped the same way;
/// anything else, KG or a curriculum name or a grade added later, stays exactly as written. The
/// section and the student number beside it are the school's, so they are never touched.
String gradeLabel(String raw) {
  final s = raw.trim();
  if (s.isEmpty) return s;
  final hit = I18n.i.tr(s);
  if (hit != s) return hit;
  final n = RegExp(r'^(?:Grade\s*)?(\d{1,2})$').firstMatch(s);
  if (n != null && I18n.i.ar) return '${I18n.i.tr('Grade')} ${n.group(1)}';
  return s;
}

String tf(String s, Map<String, Object?> vars) {
  var out = t(s);
  vars.forEach((k, v) => out = out.replaceAll('{$k}', '$v'));
  return out;
}
