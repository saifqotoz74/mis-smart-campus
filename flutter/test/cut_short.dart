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
