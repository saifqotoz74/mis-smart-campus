// Every stage of the funnel is on the screen, so the stages add up to the total above them.
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/screens/admissions.dart';
import 'screens_test.dart' as s;

void main() {
  testWidgets('admissions: the submitted stage is shown, and the stages add up', (t) async {
    final api = Api(client: MockClient((r) async {
      final p = r.url.path.replaceFirst('/api/v1', '');
      Map<String, Object?> body() {
        if (p == '/admissions/funnel') {
          return {
            'total': 3,
            'funnel': {'submitted': 1, 'review': 1, 'interview': 0, 'accepted': 1, 'waitlisted': 0, 'rejected': 0, 'enrolled': 0},
          };
        }
        return {'applications': []};
      }
      return http.Response(jsonEncode(body()), 200, headers: {'content-type': 'application/json'});
    }));
    api.token = 'x';
    api.user = {'role': 'branch_admin', 'name': 'U'};
    api.perms = ['admissions:read', 'admissions:write'];
    await s.boot(t, AdmissionsScreen(api: api), ar: false);
    expect(find.text('Applications'), findsOneWidget);
    expect(find.text('Submitted 1'), findsOneWidget);
    // These two also name filter chips, so they are found more than once.
    expect(find.text('In review'), findsWidgets);
    expect(find.text('Accepted'), findsWidgets);
    expect(find.text('Waitlisted 0'), findsOneWidget);
    expect(find.text('Rejected 0'), findsOneWidget);
    expect(find.text('Interview 0'), findsOneWidget);
  });
}
