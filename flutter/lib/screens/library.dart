import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

String bookCount(Map b) => tf('{a} of {n} available', {'a': '${b['available'] ?? 0}', 'n': '${b['copies'] ?? 0}'});

Widget _tabs(List<String> names, List<Widget> views) => DefaultTabController(
      length: names.length,
      child: Column(children: [
        TabBand(child: TabBar(tabs: [for (final n in names) Tab(text: t(n))])),
        Expanded(child: TabBarView(children: views)),
      ]),
    );

/// Staff: catalogue, loans, and the desk (check out and return by barcode).
class LibraryScreen extends StatelessWidget {
  const LibraryScreen({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => _tabs(['Books', 'Loans', 'Desk'], [_Books(api: api), _Loans(api: api), _Desk(api: api)]);
}

class _Books extends StatefulWidget {
  const _Books({required this.api});
  final Api api;
  @override
  State<_Books> createState() => _BooksState();
}

class _BooksState extends State<_Books> {
  String q = '';
  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(
          padding: const EdgeInsets.all(gutter),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search title, author or ISBN'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: cardColor),
            textInputAction: TextInputAction.search,
            onSubmitted: (v) => setState(() => q = v.trim()),
          ),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: q,
            load: () async => (await widget.api.call('GET', '/books?q=${Uri.encodeQueryComponent(q)}')) as Map,
            builder: (c, d, reload) {
              final l = ((d['books'] as List?) ?? []).cast<Map>();
              if (l.isEmpty) return EmptyBox(icon: q.isEmpty ? Icons.menu_book_outlined : Icons.search_off, text: q.isEmpty ? t('No books yet.') : t('Nothing matches.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(gutter, bandGap, gutter, navBarClearance),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                  itemBuilder: (c, i) {
                    final b = l[i];
                    final av = ((b['available'] as num?) ?? 0) > 0;
                    return Rise(index: i < 6 ? i : 0, child: Material(
                      color: cardColor, borderRadius: BorderRadius.circular(rCard),
                      child: InkWell(borderRadius: BorderRadius.circular(rCard),
                        onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => BookScreen(api: widget.api, id: b['id'] as int))),
                        child: Padding(padding: const EdgeInsets.all(18), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Container(width: 64, height: 92, decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(12), border: const BorderDirectional(start: BorderSide(color: brand, width: 5))), child: const Icon(Icons.menu_book_outlined, color: brandDark, size: 30)),
                          const SizedBox(width: 16),
                          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${b['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 19, fontWeight: FontWeight.w600)),
                            const SizedBox(height: 4),
                            Text('${b['author'] ?? ''}', style: const TextStyle(color: ink2)),
                            if ('${b['category'] ?? ''}'.isNotEmpty) Text('${b['category']}', style: const TextStyle(fontSize: 13, color: ink3)),
                            const SizedBox(height: gapCard),
                            Pill(av ? bookCount(b) : t('Not available'), color: av ? okColor : badColor, icon: av ? Icons.check_circle_outline : Icons.block),
                          ])),
                        ])),
                      ),
                    ));
                  },
                ),
              );
            },
          ),
        ),
      ]);
}

class BookScreen extends StatelessWidget {
  const BookScreen({super.key, required this.api, required this.id});
  final Api api;
  final int id;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('Library'))),
        body: Loader<Map>(
          load: () async => (await api.call('GET', '/books/$id')) as Map,
          builder: (c, d, reload) {
            final b = d['book'] as Map;
            final copies = ((d['copies'] as List?) ?? []).cast<Map>();
            final res = ((d['reservations'] as List?) ?? []).cast<Map>();
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.all(gutter), children: [
                Container(padding: const EdgeInsets.all(24), decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(rHero)), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Icon(Icons.menu_book_outlined, color: brandDark, size: 40),
                  const SizedBox(height: 20),
                  Text('${b['title']}', style: const TextStyle(fontFamily: displayFont, fontFamilyFallback: [arabicFont], fontSize: 25, fontWeight: FontWeight.w600)),
                  if ('${b['author'] ?? ''}'.isNotEmpty) Text('${b['author']}', style: const TextStyle(color: ink2)),
                  if ('${b['isbn'] ?? ''}'.isNotEmpty) Text('ISBN ${b['isbn']}', style: const TextStyle(color: ink2)),
                ])),
                SectionTitle(t('Copies')),
                if (copies.isEmpty) Text(t('No copies yet.')),
                for (final x in copies)
                  RowCard(leading: const Icon(Icons.menu_book_outlined), 
                      title: Text('${x['barcode']}'),
                      subtitle: x['borrower'] == null ? null : Wrap(spacing: 8, runSpacing: gapCard, crossAxisAlignment: WrapCrossAlignment.center, children: [Text('${x['borrower']}'), MetaLine(t('Due'), niceDay('${x['due_on']}'))]),
                      trailing: Pill(t(x['status'] == 'available' ? 'Available' : x['status'] == 'loaned' ? 'On loan' : 'Not available'), color: x['status'] == 'available' ? okColor : warnColor),
                    ),
                if (res.isNotEmpty) SectionTitle(t('Reservations')),
                for (final r in res) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.bookmark_outline, title: '${r['full_name']}', trailing: Pill(t(r['status'] == 'ready' ? 'Ready' : 'Waiting'), color: r['status'] == 'ready' ? okColor : infoColor, icon: r['status'] == 'ready' ? Icons.check_circle : Icons.schedule))),
              ]),
            );
          },
        ),
      );
}

class _Loans extends StatefulWidget {
  const _Loans({required this.api});
  final Api api;
  @override
  State<_Loans> createState() => _LoansState();
}

class _LoansState extends State<_Loans> {
  String st = 'open';
  int version = 0;

  Future<void> finePaid(Map l) async {
    final ok = await confirm(context, t('Mark fine as paid?'), '${atomName('${l['full_name']}')} · ${money(l['fine_cents'] as num?)}', ok: t('Mark as paid'));
    if (!ok) return;
    try {
      await widget.api.call('POST', '/loans/${l['id']}/fine-paid', body: {});
      if (mounted) {
        setState(() => version++);
        showMsg(context, t('Fine marked as paid.'));
      }
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        TabBand(
          child: SizedBox(
            height: 52,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), children: [
              for (final s in const [('open', 'On loan'), ('overdue', 'Overdue'), ('fines', 'Unpaid fines'), ('all', 'All')])
                Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(label: Text(t(s.$2)), selected: st == s.$1, onSelected: (_) => setState(() => st = s.$1))),
            ]),
          ),
        ),
        Expanded(
          child: Loader<Map>(
            reloadKey: '$st-$version',
            load: () async => (await widget.api.call('GET', '/loans?status=$st')) as Map,
            builder: (c, d, reload) {
              final l = ((d['loans'] as List?) ?? []).cast<Map>();
              if (l.isEmpty) return EmptyBox(icon: Icons.swap_horiz, text: t('No loans here.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, bandGap, 12, navBarClearance),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: gapCard),
                  itemBuilder: (c, i) {
                    final x = l[i];
                    final late = ((x['overdue_days'] as num?) ?? 0) > 0;
                    final fine = ((x['fine_cents'] as num?) ?? 0) > 0 && x['fine_paid'] != 1 && x['fine_paid'] != true;
                    return Rise(index: i < 6 ? i : 0, child: Panel(children: [
                      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Container(width: 44, height: 44, decoration: BoxDecoration(color: late ? badTint : brandTint, borderRadius: BorderRadius.circular(12)), child: Icon(late ? Icons.event_busy_outlined : Icons.menu_book_outlined, color: late ? badColor : brandDark)),
                        const SizedBox(width: 12),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${x['title']}', style: Theme.of(c).textTheme.titleMedium),
                          const SizedBox(height: 2),
                          Text('${atomName('${x['full_name']}')} · ${x['barcode']}', style: const TextStyle(color: ink2)),
                        ])),
                      ]),
                      const Divider(height: 28),
                      Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        MetaLine(t('Due'), niceDay('${x['due_on']}'), icon: Icons.calendar_today_outlined, valueStyle: const TextStyle(fontWeight: FontWeight.w600)),
                        if (x['returned_on'] != null) Pill(t('Returned'), icon: Icons.check_circle_outline, color: okColor),
                        if (late) Pill(countOf((x['overdue_days'] as num?) ?? 0, one: '{n} day late', two: 'Two days late', many: '{n} days late'), icon: Icons.schedule, color: badColor),
                        if (fine) Pill('${t('Fine')} ${money(x['fine_cents'] as num?)}', icon: Icons.payments_outlined, color: badColor),
                      ]),
                      if (fine) Padding(padding: const EdgeInsets.only(top: 14), child: SizedBox(width: double.infinity, height: 48, child: OutlinedButton(onPressed: () => finePaid(x), child: Text(t('Mark as paid'))))),
                    ]));
                  },
                ),
              );
            },
          ),
        ),
      ]);
}

/// Check out and return by barcode. Nothing is sent until the button is pressed.
class _Desk extends StatefulWidget {
  const _Desk({required this.api});
  final Api api;
  @override
  State<_Desk> createState() => _DeskState();
}

class _DeskState extends State<_Desk> {
  final bar = TextEditingController(), stu = TextEditingController();
  bool busy = false;
  String? err;
  String? done;

  @override
  void dispose() {
    bar.dispose();
    stu.dispose();
    super.dispose();
  }

  Future<void> go(bool checkout) async {
    final b = bar.text.trim();
    if (b.isEmpty) return setState(() => err = t('Enter the barcode.'));
    if (checkout && stu.text.trim().isEmpty) return setState(() => err = t('Enter the student number.'));
    setState(() {
      busy = true;
      err = null;
      done = null;
    });
    try {
      final r = await widget.api.call(checkout ? 'POST' : 'POST', checkout ? '/loans/checkout' : '/loans/return', body: {'barcode': b, if (checkout) 'student_no': stu.text.trim()}) as Map;
      setState(() {
        busy = false;
        if (checkout) {
          done = tf('Checked out. Due {d}.', {'d': niceDay('${r['due_on']}')});
        } else {
          final fine = ((r['fine_cents'] as num?) ?? 0) > 0;
          done = fine ? tf('Returned {n} days late. Fine {f}.', {'n': '${r['days_late']}', 'f': money(r['fine_cents'] as num?)}) : t('Returned.');
          if (r['reservation_ready'] == true) done = '$done ${t('Next reader on the waiting list has a copy ready.')}';
        }
        bar.clear();
        stu.clear();
      });
    } catch (e) {
      setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.fromLTRB(gutter, gutter, gutter, navBarClearance), children: [
        Panel(children: [
          Center(child: Container(width: 64, height: 64, decoration: BoxDecoration(color: brandTint, borderRadius: BorderRadius.circular(18)), child: const Icon(Icons.qr_code_scanner, color: brandDark, size: 32))),
          const SizedBox(height: 20),
          TextField(controller: bar, decoration: InputDecoration(labelText: t('Book barcode'), prefixIcon: const Icon(Icons.menu_book_outlined), filled: true, fillColor: paper)),
          const SizedBox(height: gapCard),
          TextField(controller: stu, decoration: InputDecoration(labelText: t('Student number (for check out)'), prefixIcon: const Icon(Icons.badge_outlined), filled: true, fillColor: paper)),
          if (err != null) Padding(padding: const EdgeInsets.only(top: 14), child: InlineError(err!)),
          if (done != null) Padding(padding: const EdgeInsets.only(top: 14), child: InlineOk(done!)),
        ]),
        const SizedBox(height: 16),
        SizedBox(height: 52, child: FilledButton.icon(onPressed: busy ? null : () => go(true), icon: const DirectionalIcon(Icons.logout), label: Text(t('Check out')))),
        const SizedBox(height: 10),
        SizedBox(height: 52, child: OutlinedButton.icon(onPressed: busy ? null : () => go(false), icon: const DirectionalIcon(Icons.login), label: Text(t('Return')))),
      ]);
}

/// Student: my loans, my holds, and the catalogue with reserve.
class MyLibraryScreen extends StatefulWidget {
  const MyLibraryScreen({super.key, required this.api});
  final Api api;
  @override
  State<MyLibraryScreen> createState() => _MyLibraryScreenState();
}

class _MyLibraryScreenState extends State<MyLibraryScreen> {
  int version = 0;

  Future<void> reserve(Map b) async {
    try {
      await widget.api.call('POST', '/my/reserve', body: {'book_id': b['id']});
      if (mounted) {
        setState(() => version++);
        showMsg(context, t('Reserved. We will tell you when it is ready.'));
      }
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        reloadKey: version,
        load: () async => (await widget.api.call('GET', '/my/library')) as Map,
        builder: (c, d, reload) {
          final loans = ((d['loans'] as List?) ?? []).cast<Map>();
          final res = ((d['reservations'] as List?) ?? []).cast<Map>();
          final cat = ((d['catalogue'] as List?) ?? []).cast<Map>();
          final today = ymd(DateTime.now());
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, navBarClearance), children: [
              SectionTitle(t('My loans')),
              if (loans.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No loans yet.'))),
              for (final l in loans)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.menu_book_outlined,
                    tint: l['returned_on'] == null && '${l['due_on']}'.compareTo(today) < 0 ? const Color(0xFFF1E0DC) : brandTint,
                    iconColor: l['returned_on'] == null && '${l['due_on']}'.compareTo(today) < 0 ? badColor : brandDark,
                    title: '${l['title']}',
                    meta: MetaLine(t('Due'), niceDay('${l['due_on']}'), icon: Icons.calendar_today_outlined),
                    trailing: l['returned_on'] != null
                        ? Pill(t('Returned'), color: okColor, icon: Icons.check_circle)
                        : ('${l['due_on']}'.compareTo(today) < 0 ? Pill(t('Overdue'), color: badColor, icon: Icons.error_outline) : Pill(t('On loan'), color: infoColor, icon: Icons.schedule)),
                  )),
              if (res.isNotEmpty) SectionTitle(t('Reservations')),
              for (final r in res) Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(icon: Icons.bookmark_outline, title: '${r['title']}', trailing: Pill(t(r['status'] == 'ready' ? 'Ready' : 'Waiting'), color: r['status'] == 'ready' ? okColor : infoColor, icon: r['status'] == 'ready' ? Icons.check_circle : Icons.schedule))),
              SectionTitle(t('Catalogue')),
              if (cat.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No books in the catalogue yet.'))),
              for (final b in cat)
                Padding(padding: const EdgeInsets.only(bottom: gapCard), child: InfoCard(
                    icon: Icons.auto_stories_outlined,
                    tint: infoTint,
                    iconColor: infoColor,
                    title: '${b['title']}',
                    lines: ['${b['author'] ?? ''}'],
                    trailing: ((b['available'] as num?) ?? 0) > 0
                        ? Pill(t('Available'), color: okColor, icon: Icons.check_circle)
                        : OutlinedButton(onPressed: () => reserve(b), child: Text(t('Reserve'))),
                  )),
            ]),
          );
        },
      );
}
