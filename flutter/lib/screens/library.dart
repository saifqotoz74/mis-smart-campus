import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

String bookCount(Map b) => tf('{a} of {n} available', {'a': '${b['available'] ?? 0}', 'n': '${b['copies'] ?? 0}'});

Widget _tabs(List<String> names, List<Widget> views) => DefaultTabController(
      length: names.length,
      child: Column(children: [
        Material(color: Colors.white, child: TabBar(tabs: [for (final n in names) Tab(text: t(n))])),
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
          padding: const EdgeInsets.all(12),
          child: TextField(
            decoration: InputDecoration(hintText: t('Search title, author or ISBN'), prefixIcon: const Icon(Icons.search), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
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
              if (l.isEmpty) return EmptyBox(icon: Icons.menu_book_outlined, text: t('No books found.'));
              return RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (c, i) {
                    final b = l[i];
                    final av = ((b['available'] as num?) ?? 0) > 0;
                    return Card(
                      margin: EdgeInsets.zero,
                      child: ListTile(
                        minVerticalPadding: 12,
                        title: Text('${b['title']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${b['author'] ?? ''}${(b['category'] ?? '') == '' ? '' : ' · ${b['category']}'}'),
                        trailing: Pill(bookCount(b), color: av ? okColor : warnColor),
                        onTap: () => Navigator.push(c, MaterialPageRoute(builder: (_) => BookScreen(api: widget.api, id: b['id'] as int))),
                      ),
                    );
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
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Panel(children: [
                  Text('${b['title']}', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                  if ('${b['author'] ?? ''}'.isNotEmpty) Text('${b['author']}', style: const TextStyle(color: Colors.black54)),
                  if ('${b['isbn'] ?? ''}'.isNotEmpty) Text('ISBN ${b['isbn']}', style: const TextStyle(color: Colors.black54)),
                ]),
                SectionTitle(t('Copies')),
                if (copies.isEmpty) Text(t('No copies yet.')),
                for (final x in copies)
                  Card(
                    child: ListTile(
                      title: Text('${x['barcode']}'),
                      subtitle: x['borrower'] == null ? null : Text('${x['borrower']} · ${t('Due')} ${x['due_on']}'),
                      trailing: Pill(t(x['status'] == 'available' ? 'Available' : x['status'] == 'loaned' ? 'On loan' : 'Not available'), color: x['status'] == 'available' ? okColor : warnColor),
                    ),
                  ),
                if (res.isNotEmpty) SectionTitle(t('Reservations')),
                for (final r in res) Card(child: ListTile(title: Text('${r['full_name']}'), trailing: Pill(t(r['status'] == 'ready' ? 'Ready' : 'Waiting'), color: r['status'] == 'ready' ? okColor : infoColor))),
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
    final ok = await confirm(context, t('Mark fine as paid?'), '${l['full_name']} · ${money(l['fine_cents'] as num?)}', ok: t('Mark as paid'));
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
        SizedBox(
          height: 52,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), children: [
            for (final s in const [('open', 'On loan'), ('overdue', 'Overdue'), ('fines', 'Unpaid fines'), ('all', 'All')])
              Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(label: Text(t(s.$2)), selected: st == s.$1, onSelected: (_) => setState(() => st = s.$1))),
          ]),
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
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  itemCount: l.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (c, i) {
                    final x = l[i];
                    final late = ((x['overdue_days'] as num?) ?? 0) > 0;
                    final fine = ((x['fine_cents'] as num?) ?? 0) > 0 && x['fine_paid'] != 1 && x['fine_paid'] != true;
                    return Card(
                      margin: EdgeInsets.zero,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${x['title']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text('${x['full_name']} · ${x['barcode']}', style: const TextStyle(color: Colors.black54)),
                          const SizedBox(height: 6),
                          Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                            Text('${t('Due')} ${x['due_on']}'),
                            if (x['returned_on'] != null) Pill(t('Returned'), color: okColor),
                            if (late) Pill(tf('{n} days late', {'n': '${x['overdue_days']}'}), color: badColor),
                            if (fine) Pill('${t('Fine')} ${money(x['fine_cents'] as num?)}', color: badColor),
                          ]),
                          if (fine) Align(alignment: AlignmentDirectional.centerEnd, child: TextButton(onPressed: () => finePaid(x), child: Text(t('Mark as paid')))),
                        ]),
                      ),
                    );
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
          done = tf('Checked out. Due {d}.', {'d': '${r['due_on']}'});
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
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(16), children: [
        TextField(controller: bar, decoration: InputDecoration(labelText: t('Book barcode'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
        const SizedBox(height: 12),
        TextField(controller: stu, decoration: InputDecoration(labelText: t('Student number (for check out)'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white)),
        if (err != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(err!, style: const TextStyle(color: badColor))),
        if (done != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(done!, style: const TextStyle(color: okColor, fontWeight: FontWeight.w600))),
        const SizedBox(height: 16),
        SizedBox(height: 52, child: FilledButton.icon(onPressed: busy ? null : () => go(true), icon: const Icon(Icons.logout), label: Text(t('Check out')))),
        const SizedBox(height: 10),
        SizedBox(height: 52, child: OutlinedButton.icon(onPressed: busy ? null : () => go(false), icon: const Icon(Icons.login), label: Text(t('Return')))),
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
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, 24), children: [
              SectionTitle(t('My loans')),
              if (loans.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('No loans yet.'))),
              for (final l in loans)
                Card(
                  child: ListTile(
                    title: Text('${l['title']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${t('Due')} ${l['due_on']}'),
                    trailing: l['returned_on'] != null
                        ? Pill(t('Returned'), color: okColor)
                        : ('${l['due_on']}'.compareTo(today) < 0 ? Pill(t('Overdue'), color: badColor) : Pill(t('On loan'), color: infoColor)),
                  ),
                ),
              if (res.isNotEmpty) SectionTitle(t('Reservations')),
              for (final r in res) Card(child: ListTile(title: Text('${r['title']}'), trailing: Pill(t(r['status'] == 'ready' ? 'Ready' : 'Waiting'), color: r['status'] == 'ready' ? okColor : infoColor))),
              SectionTitle(t('Catalogue')),
              for (final b in cat)
                Card(
                  child: ListTile(
                    title: Text('${b['title']}'),
                    subtitle: Text('${b['author'] ?? ''}'),
                    trailing: ((b['available'] as num?) ?? 0) > 0
                        ? Pill(t('Available'), color: okColor)
                        : OutlinedButton(onPressed: () => reserve(b), child: Text(t('Reserve'))),
                  ),
                ),
            ]),
          );
        },
      );
}
