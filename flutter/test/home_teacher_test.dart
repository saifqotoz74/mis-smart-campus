// A teacher's home has to carry their own class's attendance: it used to read as "nothing today"
// while every student in the class was marked.
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/screens/home.dart';
import 'screens_test.dart' as s;

void main() {
  testWidgets('teacher home: the attendance figure counts their own classes', (t) async {
    final api = Api(client: MockClient((r) async {
      final p = r.url.path.replaceFirst('/api/v1', '');
      if (p == '/dashboard') {
        return http.Response(
            jsonEncode({
              'day': '2026-12-07',
              'students': 2,
              'my_classes': [
                {'id': 1, 'name': 'A', 'grade_name': 'Grade 5', 'students': 2, 'marked_today': 2}
              ],
              'attendance_today': {'present': 1, 'absent': 1},
            }),
            200,
            headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode({'error': 'Not found'}), 404, headers: {'content-type': 'application/json'});
    }));
    api.token = 'x';
    api.user = {'role': 'teacher', 'name': 'U'};
    api.perms = ['attendance:read', 'students:read'];
    await s.boot(t, HomeScreen(api: api), ar: false);
    expect(find.text('Present today (marked)'), findsOneWidget);
    expect(find.textContaining('of 2'), findsOneWidget);
    expect(find.text('No attendance, applications or fees to report today.'), findsNothing);
    // The hero is the teacher's own students, not the school's.
    expect(find.text('My students'), findsOneWidget);
    expect(find.text('Active students'), findsNothing);
  });
}
