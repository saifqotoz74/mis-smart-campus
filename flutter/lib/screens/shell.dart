import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../nav.dart';
import '../push.dart';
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
import 'notifications.dart';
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

  @override
  void initState() {
    super.initState();
    Push.i.start(widget.api);
  }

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

  static const _icons = <String, IconData>{
    '': Icons.home_outlined,
    'portal': Icons.family_restroom_outlined,
    'bi': Icons.insights_outlined,
    'students': Icons.groups_outlined,
    'admissions': Icons.how_to_reg_outlined,
    'attendance': Icons.fact_check_outlined,
    'grades': Icons.grade_outlined,
    'library': Icons.local_library_outlined,
    'mylib': Icons.local_library_outlined,
    'events': Icons.event_outlined,
    'smartid': Icons.badge_outlined,
    'comms': Icons.campaign_outlined,
    'chat': Icons.chat_bubble_outline,
    'clinic': Icons.medical_services_outlined,
    'cafeteria': Icons.restaurant_outlined,
    'transport': Icons.directions_bus_outlined,
    'inventory': Icons.inventory_2_outlined,
    'procure': Icons.shopping_cart_outlined,
    'questions': Icons.quiz_outlined,
    'myexams': Icons.edit_note_outlined,
    'lms': Icons.menu_book_outlined,
    'lmsstats': Icons.bar_chart_outlined,
    'myhw': Icons.assignment_outlined,
    'homework': Icons.assignment_outlined,
    'teacher': Icons.cast_for_education_outlined,
    'timetable': Icons.calendar_view_week_outlined,
    'hr': Icons.work_outline,
    'office': Icons.apartment_outlined,
    'fees': Icons.payments_outlined,
    'academics': Icons.school_outlined,
    'admin': Icons.admin_panel_settings_outlined,
    'account': Icons.person_outline,
  };

  IconData iconOf(String r) => _icons[r] ?? Icons.apps;

  /// Four main places in the bar, everything else behind More. Same routes as before.
  Future<void> more(List<List<Object>> rest, String role) async {
    final pick = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (c) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(c).size.height * 0.8),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, sp12),
              child: Row(children: [
                CircleAvatar(radius: 22, backgroundColor: saffronTint, child: Text(('${widget.api.user!['name'] ?? '?'}').characters.first.toUpperCase(), style: const TextStyle(color: warnColor, fontWeight: FontWeight.w700))),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${widget.api.user!['name'] ?? ''}', style: Theme.of(c).textTheme.titleMedium), Text(t(role.replaceAll('_', ' ')), style: Theme.of(c).textTheme.bodySmall)])),
              ]),
            ),
            Flexible(
              child: ListView(shrinkWrap: true, padding: const EdgeInsets.symmetric(horizontal: gutter), children: [
                for (final n in rest)
                  ListTile(
                    minTileHeight: 52,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    leading: Icon(iconOf(n[0] as String)),
                    title: Text(t(n[1] as String)),
                    selected: n[0] == route,
                    selectedColor: brandDark,
                    selectedTileColor: brandTint,
                    onTap: () => Navigator.pop(c, n[0] as String),
                  ),
              ]),
            ),
            const Divider(height: 16),
            Padding(
              padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, sp8),
              child: Row(children: [
                Expanded(child: OutlinedButton.icon(onPressed: () => Navigator.pop(c, ':lang'), icon: const Icon(Icons.language), label: Text(I18n.i.ar ? 'English' : 'العربية'))),
                const SizedBox(width: 12),
                Expanded(child: OutlinedButton.icon(onPressed: () => Navigator.pop(c, ':out'), icon: const Icon(Icons.logout), label: Text(t('Sign out')))),
              ]),
            ),
          ]),
        ),
      ),
    );
    if (pick == null || !mounted) return;
    if (pick == ':lang') {
      await I18n.i.setArabic(!I18n.i.ar);
    } else if (pick == ':out') {
      await widget.api.logout();
      widget.onSignedOut();
    } else {
      setState(() => route = pick);
    }
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.api.user!['role'] as String;
    final items = navFor(role);
    if (!items.any((n) => n[0] == route)) route = items.first[0] as String;
    final main = items.where((n) => n[0] != 'account').take(4).toList();
    final inMain = main.any((n) => n[0] == route);
    final rest = items.where((n) => !main.contains(n)).toList();
    final title = t(items.firstWhere((n) => n[0] == route)[1] as String);
    Widget tab(IconData icon, String label, bool on, VoidCallback onTap) => Expanded(
          child: Semantics(
            button: true,
            selected: on,
            label: label,
            child: InkWell(
              borderRadius: BorderRadius.circular(18),
              onTap: onTap,
              child: Container(
                constraints: const BoxConstraints(minHeight: 52),
                padding: const EdgeInsets.symmetric(vertical: 6),
                decoration: BoxDecoration(color: on ? brandDark : Colors.transparent, borderRadius: BorderRadius.circular(18)),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(icon, size: 22, color: on ? Colors.white : ink2),
                  const SizedBox(height: 2),
                  Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, height: 1.3, fontWeight: on ? FontWeight.w600 : FontWeight.w500, color: on ? Colors.white : ink2)),
                ]),
              ),
            ),
          ),
        );
    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [NotificationBell(api: widget.api), IconButton(tooltip: I18n.i.ar ? 'English' : 'العربية', icon: const Icon(Icons.translate), onPressed: () => I18n.i.setArabic(!I18n.i.ar)), const SizedBox(width: 4)],
      ),
      body: Column(children: [const OfflineBanner(), Expanded(child: page(route))]),
      bottomNavigationBar: SafeArea(
        child: Container(
          margin: const EdgeInsets.fromLTRB(16, 4, 16, 12),
          padding: const EdgeInsets.all(7),
          decoration: BoxDecoration(color: cardColor.withValues(alpha: 0.96), borderRadius: BorderRadius.circular(24), boxShadow: [BoxShadow(color: ink.withValues(alpha: 0.22), blurRadius: 30, spreadRadius: -12, offset: const Offset(0, 12))], border: Border.all(color: ink.withValues(alpha: 0.05))),
          child: Row(children: [
            for (final n in main) tab(iconOf(n[0] as String), t(n[1] as String), n[0] == route, () => setState(() => route = n[0] as String)),
            tab(Icons.more_horiz, t('More'), !inMain, () => more(rest, role)),
          ]),
        ),
      ),
    );
  }
}
