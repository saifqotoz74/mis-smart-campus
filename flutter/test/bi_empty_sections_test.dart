// A section on a dashboard with no data says so, instead of showing a heading over a blank card.
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/screens/bi.dart';
import 'screens_test.dart' as s;

void main() {
  testWidgets('principal dashboard: an empty section says why it is empty', (t) async {
    final api = Api(client: MockClient((r) async {
      final p = r.url.path.replaceFirst('/api/v1', '');
      if (p == '/bi/principal') {
        return http.Response(jsonEncode({'classes': [], 'subjects': [], 'teacher_workload': []}), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode({'error': 'Not found'}), 404, headers: {'content-type': 'application/json'});
    }));
    api.token = 'x';
    api.user = {'role': 'principal', 'name': 'U'};
    api.perms = ['reports:read'];
    await s.boot(t, BiScreen(api: api), ar: false);
    // Three sections on this dashboard, all empty: each says so rather than standing over nothing.
    expect(find.text('Nothing was recorded in this period.'), findsNWidgets(3));
    expect(find.text('Teacher workload'), findsOneWidget);
  });
}
