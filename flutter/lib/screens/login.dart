import 'package:flutter/material.dart';
import '../api.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.api, required this.onDone});
  final Api api;
  final VoidCallback onDone;
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final u = TextEditingController(), p = TextEditingController(), c = TextEditingController();
  bool needsCode = false, busy = false;
  String error = '';

  Future<void> go() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.api.login(u.text.trim(), p.text, code: c.text.trim());
      widget.onDone();
    } on ApiError catch (e) {
      setState(() {
        if (e.message.contains('MFA code required')) {
          needsCode = true;
          error = 'Enter the code from your authenticator app';
        } else {
          error = e.message;
        }
      });
    } catch (_) {
      setState(() => error = 'No connection. Check the internet and try again.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text('MIS Smart Campus', style: Theme.of(context).textTheme.headlineMedium, textAlign: TextAlign.center),
                  const SizedBox(height: 24),
                  TextField(controller: u, decoration: const InputDecoration(labelText: 'Username', border: OutlineInputBorder()), autofillHints: const [AutofillHints.username]),
                  const SizedBox(height: 12),
                  TextField(controller: p, obscureText: true, decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder()), autofillHints: const [AutofillHints.password]),
                  if (needsCode) ...[const SizedBox(height: 12), TextField(controller: c, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Authentication code', border: OutlineInputBorder()))],
                  if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error))),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: busy ? null : go, child: Text(busy ? 'Signing in...' : 'Sign in')),
                ]),
              ),
            ),
          ),
        ),
      );
}
