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
      floatingActionButton: canStart ? FloatingActionButton.extended(onPressed: start, icon: const Icon(Icons.edit_outlined), label: Text(t('New message'))) : null,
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
          if (l.isEmpty) return EmptyBox(icon: Icons.chat_bubble_outline, text: t('No conversations yet.'));
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
              itemCount: l.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (c, i) {
                final x = l[i];
                final n = (unread[x['id']] ?? 0) as num;
                return Card(
                  margin: EdgeInsets.zero,
                  child: ListTile(
                    minVerticalPadding: 12,
                    leading: CircleAvatar(backgroundColor: brand, child: Text('${x['other']}'.isEmpty ? '?' : String.fromCharCode('${x['other']}'.runes.first), style: const TextStyle(color: Colors.white))),
                    title: Text('${x['other']}', style: TextStyle(fontWeight: n > 0 ? FontWeight.w800 : FontWeight.w600)),
                    subtitle: Text('${x['student']}${x['last'] != null ? '\n${x['last']}' : ''}', maxLines: 2, overflow: TextOverflow.ellipsis),
                    isThreeLine: x['last'] != null,
                    trailing: n > 0 ? Badge(label: Text('$n')) : null,
                    onTap: () async {
                      await Navigator.push(c, MaterialPageRoute(builder: (_) => ThreadScreen(api: widget.api, id: x['id'] as int, title: '${x['other']}')));
                      if (mounted) setState(() => version++);
                    },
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
            if (l.isEmpty) return EmptyBox(icon: Icons.person_off_outlined, text: t('Nobody to message yet.'));
            return ListView(children: [
              Padding(padding: const EdgeInsets.all(16), child: Text(t('Who do you want to message?'), style: Theme.of(c).textTheme.titleMedium)),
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
            ? const Center(child: CircularProgressIndicator())
            : err != null
                ? ErrorBox(message: niceError(err!), onRetry: () {
                    setState(() {
                      loading = true;
                      err = null;
                    });
                    load();
                  })
                : Column(children: [
                    Expanded(
                      child: msgs.isEmpty
                          ? EmptyBox(icon: Icons.chat_bubble_outline, text: t('Say hello.'))
                          : ListView.builder(
                              controller: scroll,
                              padding: const EdgeInsets.all(12),
                              itemCount: msgs.length,
                              itemBuilder: (c, i) {
                                final m = msgs[i];
                                final mine = m['sender_id'] == me;
                                return Align(
                                  alignment: mine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                                  child: Container(
                                    constraints: BoxConstraints(maxWidth: MediaQuery.of(c).size.width * 0.78),
                                    margin: const EdgeInsets.symmetric(vertical: 4),
                                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                    decoration: BoxDecoration(color: mine ? brand : Colors.white, borderRadius: BorderRadius.circular(16), border: mine ? null : Border.all(color: const Color(0xFFE3DFD7))),
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                      Text('${m['body']}', style: TextStyle(color: mine ? Colors.white : Colors.black87, height: 1.4)),
                                      if (m['status'] == 'held') Padding(padding: const EdgeInsets.only(top: 4), child: Text(t('Held for a moderator'), style: TextStyle(fontSize: 11, color: mine ? Colors.white70 : warnColor))),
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
                          padding: const EdgeInsets.all(8),
                          child: Row(children: [
                            Expanded(child: TextField(controller: box, minLines: 1, maxLines: 4, maxLength: 1000, buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null, decoration: InputDecoration(hintText: t('Write a message'), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white))),
                            const SizedBox(width: 8),
                            IconButton.filled(onPressed: sending ? null : send, tooltip: t('Send'), icon: sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Icon(Directionality.of(context) == TextDirection.rtl ? Icons.send : Icons.send)),
                          ]),
                        ),
                      ),
                  ]),
      );
}
