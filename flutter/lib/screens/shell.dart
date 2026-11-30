import 'package:flutter/material.dart';
import '../api.dart';
import '../nav.dart';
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

  Widget page(String r) {
    switch (r) {
      case '':
        return HomeScreen(api: widget.api);
      case 'students':
        return StudentsScreen(api: widget.api);
      default:
        return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text('This screen is not in the app yet. Open $baseUrl in the browser to use it.', textAlign: TextAlign.center)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.api.user!['role'] as String;
    final items = navFor(role);
    if (!items.any((n) => n[0] == route)) route = items.first[0] as String;
    return Scaffold(
      appBar: AppBar(title: Text(items.firstWhere((n) => n[0] == route)[1] as String)),
      drawer: Drawer(
        child: SafeArea(
          child: ListView(children: [
            ListTile(title: Text(widget.api.user!['name'] ?? ''), subtitle: Text(role.replaceAll('_', ' '))),
            const Divider(),
            for (final n in items) ListTile(title: Text(n[1] as String), selected: n[0] == route, onTap: () { setState(() => route = n[0] as String); Navigator.pop(context); }),
            const Divider(),
            ListTile(title: const Text('Sign out'), onTap: () async { await widget.api.logout(); widget.onSignedOut(); }),
          ]),
        ),
      ),
      body: page(route),
    );
  }
}
