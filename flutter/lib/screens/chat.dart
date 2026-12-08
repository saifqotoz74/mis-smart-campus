import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';

/// Parents and teachers only. Messages are checked by the server; a held message shows a note.
class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.api});
  final Api api;
  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  int version = 0;

  Future<void> start() async {
    final tid = await showModalBottomSheet<int>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _NewChat(api: widget.api),
    );
    if (tid != null && mounted) {
      await Navigator.push(context, MaterialPageRoute(builder: (_) => ThreadScreen(api: widget.api, id: tid, title: '')));
      if (mounted) setState(() => version++);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canStart = ['parent', 'teacher'].contains(widget.api.user?['role']);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: canStart ? primaryFab(t('New message'), icon: const Icon(Icons.edit_outlined), onPressed: start) : null,
      body: Loader<List>(
        reloadKey: version,
        load: () async {
          final a = await widget.api.call('GET', '/chat/threads') as Map;
          Map unread = {};
          try {
            final u = await widget.api.call('GET', '/chat/unread') as Map;
            unread = {for (final x in (u['threads'] as List)) x['thread_id']: x['unread']};
          } catch (_) {}
          return [(a['threads'] as List), unread];
        },
        builder: (c, d, reload) {
          final l = (d[0] as List).cast<Map>();
          final unread = d[1] as Map;
          if (l.isEmpty) return EmptyBox(icon: Icons.chat_bubble_outline, text: t('You have not started a conversation yet.'), detail: t('Start one with a teacher or the school office.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: EdgeInsets.fromLTRB(gutter, 12, gutter, fabClearance(c)),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: gapCard),
              itemBuilder: (c, i) {
                final x = l[i];
                final n = (unread[x['id']] ?? 0) as num;
                final name = '${x['other']}';
                return Rise(
                  index: i < 8 ? i : 0,
                  child: Material(
                    color: cardColor,
                    borderRadius: BorderRadius.circular(rCard),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(rCard),
                      onTap: () async {
                        await Navigator.push(c, MaterialPageRoute(builder: (_) => ThreadScreen(api: widget.api, id: x['id'] as int, title: name)));
                        if (mounted) setState(() => version++);
                      },
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 72),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(rCard), border: Border.all(color: n > 0 ? brand : lineColor, width: n > 0 ? 1.5 : 1)),
                        child: Row(children: [
                          CircleAvatar(radius: 22, backgroundColor: brandTint, child: Text(name.isEmpty ? '?' : String.fromCharCode(name.runes.first), style: const TextStyle(color: brandDark, fontWeight: FontWeight.w700))),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(name, style: TextStyle(fontWeight: n > 0 ? FontWeight.w800 : FontWeight.w600, fontSize: 15.5)),
                              Text('${x['student']}', style: const TextStyle(color: ink2, fontSize: 13)),
                              if (x['last'] != null) Text('${x['last']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: n > 0 ? ink : ink2, fontSize: 14)),
                            ]),
                          ),
                          if (n > 0) Badge(backgroundColor: brand, label: Text('$n')),
                        ]),
                      ),
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}

class _NewChat extends StatelessWidget {
  const _NewChat({required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => SizedBox(
        height: 420,
        child: Loader<Map>(
          load: () async => (await api.call('GET', '/chat/teachers')) as Map,
          builder: (c, d, _) {
            final l = ((d['people'] as List?) ?? []).cast<Map>();
            if (l.isEmpty) return EmptyBox(icon: Icons.person_off_outlined, text: t('There is nobody you can message yet.'), detail: t('People appear here once the school links them to you.'));
            return ListView(children: [
              Padding(padding: const EdgeInsets.all(16), child: Text(t('Who do you want to message?'), style: const TextStyle(fontFamily: displayFont, fontSize: 19, fontWeight: FontWeight.w600))),
              for (final p in l)
                ListTile(
                  leading: const Icon(Icons.person_outline),
                  title: Text('${p['name']}'),
                  onTap: () async {
                    try {
                      final j = await api.call('POST', '/chat/threads', body: {'student_id': p['student_id'], 'with_user_id': p['user_id']});
                      if (c.mounted) Navigator.pop(c, j['id'] as int);
                    } catch (e) {
                      if (c.mounted) showMsg(c, niceError(e), error: true);
                    }
                  },
                ),
            ]);
          },
        ),
      );
}

class ThreadScreen extends StatefulWidget {
  const ThreadScreen({super.key, required this.api, required this.id, required this.title});
  final Api api;
  final int id;
  final String title;
  @override
  State<ThreadScreen> createState() => _ThreadScreenState();
}

class _ThreadScreenState extends State<ThreadScreen> {
  final msgs = <Map>[];
  int me = 0;
  Object? err;
  bool loading = true, sending = false;
  String title = '';
  final box = TextEditingController();
  final scroll = ScrollController();
  Timer? timer;

  @override
  void initState() {
    super.initState();
    title = widget.title;
    load();
    // Light poll while the conversation is open: only messages after the last one we have.
    timer = Timer.periodic(const Duration(seconds: 8), (_) => poll());
  }

  @override
  void dispose() {
    timer?.cancel();
    box.dispose();
    scroll.dispose();
    super.dispose();
  }

  void toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (scroll.hasClients) scroll.jumpTo(scroll.position.maxScrollExtent);
      });

  Future<void> load() async {
    try {
      final j = await widget.api.call('GET', '/chat/threads/${widget.id}') as Map;
      msgs
        ..clear()
        ..addAll((j['messages'] as List).cast<Map>());
      me = (j['me'] as num).toInt();
      final th = j['thread'] as Map?;
      if (title.isEmpty && th != null) title = '${th['other'] ?? th['student'] ?? ''}';
      if (mounted) setState(() => loading = false);
      toEnd();
      widget.api.call('POST', '/chat/threads/${widget.id}/read', body: {}).catchError((_) => null);
    } catch (e) {
      if (mounted) setState(() {
        err = e;
        loading = false;
      });
    }
  }

  Future<void> poll() async {
    if (loading || err != null || !mounted) return;
    final after = msgs.isEmpty ? 0 : msgs.map((m) => (m['id'] as num).toInt()).reduce((a, b) => a > b ? a : b);
    try {
      final j = await widget.api.call('GET', '/chat/threads/${widget.id}/poll?after=$after') as Map;
      final fresh = (j['messages'] as List).cast<Map>().where((m) => !msgs.any((x) => x['id'] == m['id'])).toList();
      if (fresh.isNotEmpty && mounted) {
        setState(() => msgs.addAll(fresh));
        toEnd();
        widget.api.call('POST', '/chat/threads/${widget.id}/read', body: {}).catchError((_) => null);
      }
    } catch (_) {}
  }

  Future<void> send() async {
    final text = box.text.trim();
    if (text.isEmpty || sending) return;
    setState(() => sending = true);
    try {
      final j = await widget.api.call('POST', '/chat/threads/${widget.id}/messages', body: {'body': text});
      box.clear();
      await load();
      if (mounted && j['status'] == 'held') showMsg(context, t('Your message is held for a moderator to check.'));
    } catch (e) {
      if (mounted) showMsg(context, niceError(e), error: true);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(title.isEmpty ? t('Messages') : title)),
        body: loading
            ? const Skeleton()
            : err != null
                ? ErrorBox(denied: isForbidden(err), message: niceError(err!), onRetry: () {
                    setState(() {
                      loading = true;
                      err = null;
                    });
                    load();
                  })
                : Column(children: [
                    Expanded(
                      child: msgs.isEmpty
                          ? EmptyBox(icon: Icons.chat_bubble_outline, text: t('No message yet. Say hello to start.'), detail: t('Write in the box below to start.'))
                          : ListView.builder(
                              controller: scroll,
                              padding: const EdgeInsets.all(gutter),
                              itemCount: msgs.length,
                              itemBuilder: (c, i) {
                                final m = msgs[i];
                                final mine = m['sender_id'] == me;
                                return Align(
                                  alignment: mine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                                  child: Container(
                                    constraints: BoxConstraints(maxWidth: MediaQuery.of(c).size.width * 0.78),
                                    margin: const EdgeInsets.symmetric(vertical: 4),
                                    padding: EdgeInsets.symmetric(horizontal: spaceFor(c, 4), vertical: spaceFor(c, 3)),
                                    decoration: BoxDecoration(color: mine ? brand : cardColor, borderRadius: BorderRadiusDirectional.only(topStart: const Radius.circular(rButton), topEnd: const Radius.circular(rButton), bottomStart: Radius.circular(mine ? rButton : 4), bottomEnd: Radius.circular(mine ? 4 : rButton)), border: mine ? null : Border.all(color: lineColor)),
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                      Text('${m['body']}', style: TextStyle(color: mine ? Colors.white : ink, height: 1.6, fontSize: 15)),
                                      if (m['status'] == 'held') Padding(padding: const EdgeInsets.only(top: 4), child: Text('⏳ ${t('Held for a moderator')}', style: TextStyle(fontSize: 12, color: mine ? Colors.white70 : warnColor))),
                                    ]),
                                  ),
                                );
                              },
                            ),
                    ),
                    if (widget.api.user?['role'] == 'parent' || widget.api.user?['role'] == 'teacher')
                      SafeArea(
                        top: false,
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(gutter - 6, 8, gutter - 6, 8),
                          child: Row(children: [
                            Expanded(child: TextField(controller: box, minLines: 1, maxLines: 4, maxLength: 1000, buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null, decoration: InputDecoration(hintText: t('Write a message'), filled: true, fillColor: cardColor))),
                            const SizedBox(width: 8),
                            IconButton.filled(onPressed: sending ? null : send, tooltip: t('Send'), icon: sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const DirectionalIcon(Icons.send)),
                          ]),
                        ),
                      ),
                  ]),
      );
}
