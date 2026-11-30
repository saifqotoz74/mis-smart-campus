import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../nav.dart';
import '../ui.dart';
import 'account.dart';
import 'attendance.dart';
import 'admissions.dart';
import 'cafeteria.dart';
import 'bi.dart';
import 'chat.dart';
import 'inventory.dart';
import 'smartid.dart';
import 'procure.dart';
import 'lmsstats.dart';
import 'hr.dart';
import 'office.dart';
import 'academics.dart';
import 'admin.dart';
import 'teaching.dart';
import 'portal.dart';
import 'comms.dart';
import 'exams.dart';
import 'questions.dart';
import 'transport.dart';
import 'clinic.dart';
import 'events.dart';
import 'library.dart';
import 'fees.dart';
import 'courses.dart';
import 'homework.dart';
import 'timetable.dart';
import 'grades.dart';
import 'home.dart';
import 'students.dart';

class Shell extends StatefulWidget {
  const Shell({super.key, required this.api, required this.onSignedOut});
  final Api api;
  final VoidCallback onSignedOut;
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  String route = '';

  /// Screens that exist in the app. The rest of the menu shows the "not in the app yet" page.
  Widget page(String r) {
    switch (r) {
      case '':
        return HomeScreen(api: widget.api);
      case 'students':
        return StudentsScreen(api: widget.api);
      case 'attendance':
        return AttendanceScreen(api: widget.api);
      case 'grades':
        return GradesScreen(api: widget.api);
      case 'lms':
        return CoursesScreen(api: widget.api);
      case 'myhw':
        return MyHomeworkScreen(api: widget.api);
      case 'homework':
        return HomeworkScreen(api: widget.api);
      case 'timetable':
        return TimetableScreen(api: widget.api);
      case 'fees':
        return FeesScreen(api: widget.api);
      case 'chat':
        return ChatScreen(api: widget.api);
      case 'library':
        return LibraryScreen(api: widget.api);
      case 'mylib':
        return MyLibraryScreen(api: widget.api);
      case 'events':
        return EventsScreen(api: widget.api);
      case 'clinic':
        return ClinicScreen(api: widget.api);
      case 'admissions':
        return AdmissionsScreen(api: widget.api);
      case 'cafeteria':
        return CafeteriaScreen(api: widget.api);
      case 'transport':
        return TransportScreen(api: widget.api);
      case 'myexams':
        return MyExamsScreen(api: widget.api);
      case 'questions':
        return QuestionsScreen(api: widget.api);
      case 'comms':
        return CommsScreen(api: widget.api);
      case 'portal':
        return PortalScreen(api: widget.api);
      case 'bi':
        return BiScreen(api: widget.api);
      case 'inventory':
        return InventoryScreen(api: widget.api);
      case 'smartid':
        return SmartIdScreen(api: widget.api);
      case 'procure':
        return ProcureScreen(api: widget.api);
      case 'lmsstats':
        return LmsStatsScreen(api: widget.api);
      case 'hr':
        return HrScreen(api: widget.api);
      case 'office':
        return OfficeScreen(api: widget.api);
      case 'academics':
        return AcademicsScreen(api: widget.api);
      case 'admin':
        return AdminScreen(api: widget.api);
      case 'teacher':
        return TeachingScreen(api: widget.api);
      case 'account':
        return AccountScreen(api: widget.api, onSignedOut: widget.onSignedOut);
      default:
        return EmptyBox(icon: Icons.construction_outlined, text: '${t('This screen is not in the app yet. Open the website in the browser to use it.')}\n$baseUrl');
    }
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.api.user!['role'] as String;
    final items = navFor(role);
    if (!items.any((n) => n[0] == route)) route = items.first[0] as String;
    return Scaffold(
      appBar: AppBar(title: Text(t(items.firstWhere((n) => n[0] == route)[1] as String))),
      drawer: Drawer(
        child: SafeArea(
          child: ListView(children: [
            ListTile(title: Text(widget.api.user!['name'] ?? ''), subtitle: Text(t(role.replaceAll('_', ' ')))),
            const Divider(),
            for (final n in items)
              ListTile(
                title: Text(t(n[1] as String)),
                selected: n[0] == route,
                onTap: () {
                  setState(() => route = n[0] as String);
                  Navigator.pop(context);
                },
              ),
            const Divider(),
            ListTile(leading: const Icon(Icons.language), title: Text(I18n.i.ar ? 'English' : 'العربية'), onTap: () { I18n.i.setArabic(!I18n.i.ar); Navigator.pop(context); }),
            ListTile(
              leading: const Icon(Icons.logout),
              title: Text(t('Sign out')),
              onTap: () async {
                await widget.api.logout();
                widget.onSignedOut();
              },
            ),
          ]),
        ),
      ),
      body: page(route),
    );
  }
}
