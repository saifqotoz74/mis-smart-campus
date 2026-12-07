// The spacing scale is only worth having if something holds it. There was no scale before: six
// constants existed, but 523 of the 823 spacing values in lib were raw numbers, and 149 of those
// were not even on the 4 grid, so a gap of 6 sat beside a gap of 8 with nothing to say which was
// meant. These tests fix the vocabulary, prove it grows with the text up to a cap, and put a
// ratchet under the raw numbers so the count can only go down.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mis_campus/theme.dart';

/// How many spacing values in lib are neither a step nor allowlisted. Measured when the ratchet was
/// set, after the five shared components were brought onto the scale. It may fall; it may not rise.
const offScaleCeiling = 73;

/// Positions that carry spacing. A SizedBox is left out on purpose: its height and width are as
/// often an element's size as a gap, and a ratchet that cannot tell the two apart would need an
/// allowlist longer than the code.
final _positions = [
  RegExp(r'EdgeInsets\.(?:all|symmetric|only|fromLTRB)\(([^()]*)\)'),
  RegExp(r'\b(?:run)?[sS]pacing:\s*([^,()]*?)\s*[,)]'),
];

/// A line whose off-scale value is decided, with the reason it is decided. Matched on the trimmed
/// source line, so the entry survives the file growing above it.
const _allowed = <String, String>{
  'padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),':
      'Pill is a decided exception: 10/3 was chosen on this branch when it lost its fill.',
};

void main() {
  test('a step is a multiple of four and the six constants are its whole vocabulary', () {
    expect([for (final s in [1, 2, 3, 4, 6, 8]) space(s)], [4.0, 8.0, 12.0, 16.0, 24.0, 32.0]);
    expect(space(1), sp4);
    expect(space(4), sp16);
    expect(space(8), sp32);
    expect(() => space(5), throwsArgumentError, reason: '20 is not a step: the scale jumps 16 to 24');
    expect(() => space(0), throwsArgumentError);
  });

  testWidgets('spacing grows with the text, and stops at the cap', (t) async {
    Future<double> at(double scale) async {
      late double got;
      await t.pumpWidget(MediaQuery(
        data: MediaQueryData(textScaler: TextScaler.linear(scale)),
        child: Builder(builder: (c) {
          got = spaceFor(c, 4);
          return const SizedBox();
        }),
      ));
      return got;
    }

    expect(await at(1.0), 16.0, reason: 'at 1.0 the scale is unchanged');
    expect(await at(1.3), 20.0, reason: 'a 16 gap grows to 20 at 1.3');
    expect(await at(1.6), 20.0, reason: 'and stops there: 16 at the 1.25 cap, not 25.6');
    expect(await at(2.0), 20.0, reason: 'the cap holds however far the system text goes');
  });

  test('no spacing value leaves the scale without a reason', () {
    final off = <String>[];
    var zeros = 0;
    for (final f in Directory('lib').listSync(recursive: true).whereType<File>()) {
      if (!f.path.endsWith('.dart')) continue;
      var src = f.readAsStringSync();
      // A step inside space() or spaceFor() is not a pixel value; the function owns the number.
      src = src.replaceAll(RegExp(r'spaceFor\([^,]*,\s*\d+\)'), 'STEP');
      src = src.replaceAll(RegExp(r'\bspace\(\d+\)'), 'STEP');
      for (final p in _positions) {
        for (final m in p.allMatches(src)) {
          final line = src.substring(0, m.start).split('\n').length;
          final text = src.split('\n')[line - 1].trim();
          for (var t in m.group(1)!.split(',')) {
            t = t.trim();
            if (t.contains(':')) t = t.split(':').last.trim();
            if (t.isEmpty || t == 'STEP') continue;
            if (RegExp(r'[A-Za-z_]').hasMatch(t)) continue; // sp8, gutter, gapCard: already a name
            if (!RegExp(r'^\d+(?:\.\d+)?$').hasMatch(t)) continue; // an expression, not a value
            final v = double.parse(t);
            // An asymmetric inset with nothing on one side is not a spacing decision.
            if (v == 0) {
              zeros++;
              continue;
            }
            if ([4.0, 8.0, 12.0, 16.0, 24.0, 32.0].contains(v)) continue;
            // A clearance measured from a bar: the bottom bar is 88 to 96 high and the list has to
            // end above it, so those numbers are a height, not a step.
            if (v >= 88) continue;
            if (_allowed.containsKey(text)) continue;
            off.add('${f.path}:$line  $v  $text');
          }
        }
      }
    }
    // ignore: avoid_print
    print('off-scale spacing values in lib: ${off.length} (ceiling $offScaleCeiling); '
        '$zeros zero insets allowed');
    expect(off.length, lessThanOrEqualTo(offScaleCeiling),
        reason: 'a spacing value left the scale: ${off.join(' ; ')}');
  });
}
