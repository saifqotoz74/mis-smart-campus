import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

/// A label the layout had to cut short. An exception only covers a row that runs past its box; a
/// Text with an ellipsis, or one clipped by a fixed width, keeps quiet and loses words, so read the
/// paragraphs back: what the text wanted against what it was given.
List<String> cutShort(WidgetTester t) {
  final out = <String>[];
  for (final e in find.byType(RichText).evaluate()) {
    final p = e.renderObject;
    if (p is! RenderParagraph || !p.hasSize) continue;
    final wanted = p.getMaxIntrinsicWidth(double.infinity);
    final oneLine = p.maxLines == 1 || !p.softWrap;
    if (p.didExceedMaxLines || (oneLine && wanted > p.size.width + 1)) {
      out.add('"${p.text.toPlainText()}" wants ${wanted.toStringAsFixed(0)}px, has ${p.size.width.toStringAsFixed(0)}px');
    }
  }
  return out;
}

/// A separator that is not between two values. A middot belongs between two values, so one at the
/// end of a line has nothing after it (at 1.6 in Arabic that read «رسوم الفصل الأول ·» with the grade
/// pushed down), one at the start has nothing before it, and two in a row have nothing between them.
/// PhraseLine draws the dot only when both values share a line and only between non-empty values, so
/// any of the three means a join has gone back to a plain string.
List<String> danglingSeparator(WidgetTester t) {
  final out = <String>[];
  for (final e in find.byType(RichText, skipOffstage: false).evaluate()) {
    final p = e.renderObject;
    if (p is! RenderParagraph || !p.hasSize) continue;
    final s = p.text.toPlainText().trim();
    // A paragraph that is only the dot is the dot on its own, which is how PhraseLine draws it.
    if (s.length <= 1) continue;
    if (s.endsWith('\u00b7') || s.startsWith('\u00b7') || s.contains('\u00b7 \u00b7') || s.contains('\u00b7\u00b7')) out.add(s);
  }
  return out;
}
