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
/// The invoice body the school types against a fee plan, shown as one piece of text: a trailing
/// separator is dropped, a known plan name comes back in the reader's language, and anything else
/// stays exactly as the school wrote it. Never glue a translated term to a translated suffix.
String invoiceBody(String raw) => t(raw.replaceAll(RegExp(r'[\s\-\u2013\u2014]+$'), ''));

String tf(String s, Map<String, Object?> vars) {
  var out = t(s);
  vars.forEach((k, v) => out = out.replaceAll('{$k}', '$v'));
  return out;
}
