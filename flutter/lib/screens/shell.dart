import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../icons.dart';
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
    // The menu is built from the permissions the server reports for this role, so they
    // are read again at every start: a stored list may belong to an older session.
    widget.api.loadPerms().then((_) => mounted ? setState(() {}) : null);
  }

  String get role => '${widget.api.user?['role'] ?? ''}';
  List<String> get perms => widget.api.perms;

  /// Screens that exist in the app. The rest of the menu shows the "not in the app yet" page.
  Widget page(String r) {
    if (r.startsWith('d:')) {
      final v = domainView(r.substring(2));
      if (v == null) return EmptyBox(icon: Icons.apps, text: t('This screen is not in the app yet. Open the website in the browser to use it.'));
      return DomainPage(view: v, role: role, onOpen: (x) => setState(() => route = x), name: _name);
    }
    switch (r) {
      case '':
        return HomeScreen(api: widget.api, onOpen: (x) => setState(() => route = x));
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

  IconData iconOf(String r) => navIcon(r);

  /// The domain page shows exactly what the sheet row promised: the places that are
  /// not already in the bar, so the count on the row and the rows on the page agree.
  DomainView? domainView(String key) {
    for (final v in sheetFor(role, perms: perms, fits: _plan?.fits)) {
      if (v.domain.key == key) return v;
    }
    for (final v in domainsFor(role, perms: perms)) {
      if (v.domain.key == key) return v;
    }
    return null;
  }

  /// "7 destinations · Homework, Teaching, Timetable…"
  String domainLine(DomainView v) {
    final names = v.dests.take(3).map(_name).join(I18n.i.ar ? '، ' : ', ');
    final more = v.dests.length > 3 ? '…' : '';
    return '${countOf(v.dests.length, one: '{n} destination', two: 'Two destinations', many: '{n} destinations')} · $names$more';
  }

  Widget _tile(IconData icon, bool grouped) => Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(color: grouped ? brandTint : saffronTint, borderRadius: BorderRadius.circular(13)),
        child: Icon(icon, size: 22, color: grouped ? brandDark : warnColor),
      );

  /// A plain row: icon tile, name, one line under it, a chevron at the end.
  Widget _menuRow(BuildContext c, {required IconData icon, required bool grouped, required String title, required String subtitle, required VoidCallback onTap}) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: spaceFor(context, 3), horizontal: spaceFor(context, 1)),
        child: Row(children: [
          _tile(icon, grouped),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(title, style: Theme.of(c).textTheme.titleMedium),
              if (subtitle.isNotEmpty) Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(c).textTheme.bodySmall),
            ]),
          ),
          const SizedBox(width: 8),
          const Icon(forwardChevron, color: ink3),
        ]),
      ),
    );
  }

  /// One row of the More sheet: a domain, or the single destination it collapsed to.
  Widget _domainRow(BuildContext c, DomainView v, bool first, bool last) {
    final single = v.single;
    final d = single ? v.dests.first : null;
    final title = single ? _name(d!) : t(v.domain.label);
    final subtitle = single ? t(destSubtitle(d!, role)) : domainLine(v);
    return Container(
      decoration: BoxDecoration(border: first ? null : const Border(top: BorderSide(color: lineColor))),
      child: _menuRow(c, icon: single ? navIcon(d!.route) : Icons.grid_view_rounded, grouped: !single, title: title, subtitle: subtitle, onTap: () => Navigator.pop(c, single ? d!.route : 'd:${v.domain.key}')),
    );
  }

  /// The More sheet: domains, not pages. A domain with one destination goes straight there.
  Future<void> more() async {
    final sheet = sheetFor(role, perms: perms, fits: _plan?.fits);
    final pick = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (c) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(c).size.height * 0.85),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            InkWell(
              borderRadius: BorderRadius.circular(rButton),
              onTap: () => Navigator.pop(c, 'account'),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, sp12),
                child: Row(children: [
                  CircleAvatar(radius: 22, backgroundColor: saffronTint, child: Text('${widget.api.user!['name'] ?? '?'}'.characters.first.toUpperCase(), style: const TextStyle(color: warnColor, fontWeight: FontWeight.w700))),
                  const SizedBox(width: 12),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${widget.api.user!['name'] ?? ''}', style: Theme.of(c).textTheme.titleMedium), Text(t(role.replaceAll('_', ' ')), style: Theme.of(c).textTheme.bodySmall)])),
                  const Icon(forwardChevron, color: ink3),
                ]),
              ),
            ),
            Flexible(
              child: ListView(shrinkWrap: true, padding: const EdgeInsets.symmetric(horizontal: gutter), children: [
                for (var i = 0; i < sheet.length; i++) _domainRow(c, sheet[i], i == 0, i == sheet.length - 1),
                // The avatar above is the Account entry. A role with nothing left in the
                // sheet (the parent) keeps the row, so Account is never out of reach.
                if (sheet.isEmpty) ...[
                  const SizedBox(height: sp8),
                  const Divider(height: 24),
                  _menuRow(c, icon: Icons.person_outline, grouped: true, title: t('Account'), subtitle: t('Settings and language'), onTap: () => Navigator.pop(c, 'account')),
                ],
              ]),
            ),
            const Divider(height: 16),
            Padding(
              // The sheet covers the bar, so its footer lands on the same spot as the More tab and the pointer that
              // opened it is left hovering Sign out: the highlight never clears, and the next tap there signs out.
              // This inset is below the buttons, so they sit above the bar band (66 of bar plus its 12 margin)
              // whatever the sheet's height. A spacer above them cannot do it: the column is mainAxisSize.min and
              // the sheet is anchored at the bottom, so extra height only makes the sheet taller and the footer
              // stays on its bottom edge. Capping the height alone does not move it either, for the same reason.
              padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, sp8 + navBarHeight),
              // Both actions take the height of the taller one. A Row centres its children by
              // default, so when «تسجيل الخروج» wrapped at 1.6 and «English» did not, the two buttons
              // sat at different heights and the row looked broken. Stretch inside an IntrinsicHeight
              // makes them one height whatever their labels do; the 12 between them is not the issue.
              child: IntrinsicHeight(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Expanded(child: OutlinedButton.icon(onPressed: () => Navigator.pop(c, ':lang'), icon: const Icon(Icons.language), label: Text(I18n.i.ar ? 'English' : 'العربية'))),
                  const SizedBox(width: 12),
                  Expanded(child: OutlinedButton.icon(onPressed: () => Navigator.pop(c, ':out'), icon: const DirectionalIcon(Icons.logout), label: Text(t('Sign out')))),
                ]),
              ),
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

  /// Which places the bar can hold at this width, and what each one is called there.
  ({List<Dest> dests, Map<String, String> labels, bool Function(Dest) fits}) _barPlan(BuildContext context, double screenWidth) {
    final mq = MediaQuery.of(context);
    final dir = Directionality.of(context);
    double width(String s) {
      final tp = TextPainter(text: TextSpan(text: s, style: barLabelStyle), textDirection: dir, textScaler: mq.textScaler, maxLines: 1)..layout();
      return tp.width;
    }

    _measure = width;
    return _plan = barPlan(role, perms: perms, screenWidth: screenWidth, width: width, tr: t);
  }

  /// How wide a label is in the bar's one style, from the last build.
  LabelWidth _measure = (_) => 0;

  /// The one name of a place, the same in the bar, the sheet, its tile and its page title.
  String _name(Dest d) => destName(d, role, width: _measure, tr: t);

  /// The plan of the last build, for the sheet that opens from it.
  ({List<Dest> dests, Map<String, String> labels, bool Function(Dest) fits})? _plan;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) => _scaffold(context, box.maxWidth));

  Widget _scaffold(BuildContext context, double screenWidth) {
    final bar = _barPlan(context, screenWidth);
    final barDests = bar.dests;
    final visible = destsFor(role, perms: perms);
    final hub = route.startsWith('d:') ? domainView(route.substring(2)) : null;
    if (hub == null && !visible.any((d) => d.route == route)) route = barDests.isEmpty ? '' : barDests.first.route;
    if (route.startsWith('d:') && hub == null) route = barDests.isEmpty ? '' : barDests.first.route;
    final Dest? current = hub != null || visible.isEmpty ? null : visible.firstWhere((d) => d.route == route, orElse: () => visible.first);
    final title = hub != null ? t(hub.domain.label) : (current == null ? '' : _name(current));
    bool tabOn(Dest n) => hub != null ? hub.dests.any((d) => d.route == n.route) : n.route == route;
    final moreOn = hub != null ? !barDests.any((n) => hub.dests.any((d) => d.route == n.route)) : !barDests.any((d) => d.route == route);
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
                padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
                decoration: BoxDecoration(color: on ? brandDark : Colors.transparent, borderRadius: BorderRadius.circular(18)),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(icon, size: 22, color: on ? Colors.white : ink2),
                  const SizedBox(height: 2),
                  Text(label, maxLines: 1, softWrap: false, overflow: TextOverflow.visible, style: barLabelStyle.copyWith(color: on ? Colors.white : ink2)),
                ]),
              ),
            ),
          ),
        );
    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [NotificationBell(api: widget.api), const SizedBox(width: 6), IconButton(tooltip: I18n.i.ar ? 'English' : 'العربية', icon: const Icon(Icons.translate), onPressed: () => I18n.i.setArabic(!I18n.i.ar)), const SizedBox(width: 4)],
      ),
      body: Column(children: [const OfflineBanner(), Expanded(child: page(route))]),
      bottomNavigationBar: SafeArea(
        child: Container(
          key: const ValueKey('bar'),
          margin: const EdgeInsets.fromLTRB(16, 4, 16, 12),
          padding: const EdgeInsets.all(7),
          decoration: BoxDecoration(color: cardColor.withValues(alpha: 0.96), borderRadius: BorderRadius.circular(24), boxShadow: [BoxShadow(color: ink.withValues(alpha: 0.22), blurRadius: 30, spreadRadius: -12, offset: const Offset(0, 12))], border: Border.all(color: ink.withValues(alpha: 0.05))),
          child: Row(children: [
            for (final n in barDests) tab(iconOf(n.route), bar.labels[n.route] ?? _name(n), tabOn(n), () => setState(() => route = n.route)),
            tab(Icons.more_horiz, t('More'), moreOn, more),
          ]),
        ),
      ),
    );
  }
}

/// A row in the domain page: same shape as a row in the sheet.
class _MenuRow extends StatelessWidget {
  const _MenuRow({required this.icon, required this.title, required this.subtitle, required this.onTap});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: spaceFor(context, 3), horizontal: spaceFor(context, 1)),
        child: Row(children: [
          Container(width: 44, height: 44, decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(13)), child: Icon(icon, size: 22, color: brandDark)),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(title, style: Theme.of(context).textTheme.titleMedium),
              if (subtitle.isNotEmpty) Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodySmall),
            ]),
          ),
          const SizedBox(width: 8),
          const Icon(forwardChevron, color: ink3),
        ]),
      ),
    );
  }
}

/// One domain: its destinations as rows, with the domain name above them.
class DomainPage extends StatelessWidget {
  const DomainPage({super.key, required this.view, required this.role, required this.onOpen, required this.name});
  final DomainView view;
  final String role;
  final void Function(String route) onOpen;

  /// The one name of a place, so a row here reads the same as the bar and the page it opens.
  final String Function(Dest) name;

  @override
  Widget build(BuildContext context) {
    final c = context;
    // 96 clears the floating bar so the last row is never under it.
    return ListView(padding: const EdgeInsets.fromLTRB(gutter, 4, gutter, 96), children: [
      Rise(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(4, 4, 4, sp12),
          child: Text(tf('{name} domain', {'name': t(view.domain.label)}), style: Theme.of(c).textTheme.labelMedium?.copyWith(color: ink2)),
        ),
      ),
      Rise(
        index: 1,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: gutter, vertical: 2),
          decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(rCard), boxShadow: cardShadow),
          child: Column(children: [
            for (var i = 0; i < view.dests.length; i++)
              Container(
                decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: lineColor))),
                child: _MenuRow(
                  icon: navIcon(view.dests[i].route),
                  title: name(view.dests[i]),
                  subtitle: t(destSubtitle(view.dests[i], role)),
                  onTap: () => onOpen(view.dests[i].route),
                ),
              ),
          ]),
        ),
      ),
    ]);
  }
}
