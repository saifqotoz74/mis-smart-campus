import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'driver.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.api, required this.onDone});
  final Api api;
  final VoidCallback onDone;
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final u = TextEditingController(), p = TextEditingController(), c = TextEditingController();
  bool needsCode = false, busy = false, hide = true;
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
          error = t('Enter the code from your authenticator app');
        } else {
          error = e.message;
        }
      });
    } catch (_) {
      setState(() => error = t('No connection. Check the internet and try again.'));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final th = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: gutter + 4, vertical: sp24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Rise(
                    child: Column(children: [
                      Container(width: 64, height: 64, decoration: BoxDecoration(color: brandDark, borderRadius: BorderRadius.circular(20)), child: const Icon(Icons.school_outlined, color: Colors.white, size: 32)),
                      const SizedBox(height: 18),
                      Text(t('MIS Smart Campus'), style: th.textTheme.headlineMedium, textAlign: TextAlign.center),
                      const SizedBox(height: 6),
                      Text(t('Sign in to see your school day.'), style: th.textTheme.bodyLarge?.copyWith(color: ink2), textAlign: TextAlign.center),
                    ]),
                  ),
                  const SizedBox(height: sp24),
                  Rise(index: 1, child: _LangSwitch(onChanged: () => setState(() {}))),
                  const SizedBox(height: sp16),
                  Rise(
                    index: 2,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      TextField(controller: u, textInputAction: TextInputAction.next, decoration: InputDecoration(labelText: t('Username'), prefixIcon: const Icon(Icons.person_outline)), autofillHints: const [AutofillHints.username]),
                      const SizedBox(height: sp12),
                      TextField(
                        controller: p,
                        obscureText: hide,
                        onSubmitted: (_) => busy ? null : go(),
                        decoration: InputDecoration(labelText: t('Password'), prefixIcon: const Icon(Icons.lock_outline), suffixIcon: IconButton(tooltip: t(hide ? 'Show password' : 'Hide password'), icon: Icon(hide ? Icons.visibility_outlined : Icons.visibility_off_outlined), onPressed: () => setState(() => hide = !hide))),
                        autofillHints: const [AutofillHints.password],
                      ),
                      if (needsCode) ...[const SizedBox(height: sp12), TextField(controller: c, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: t('Authentication code'), prefixIcon: const Icon(Icons.shield_outlined)))],
                    ]),
                  ),
                  if (error.isNotEmpty)
                    Semantics(
                      liveRegion: true,
                      child: Container(
                        margin: const EdgeInsets.only(top: sp12),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: badTint, borderRadius: BorderRadius.circular(14)),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.error_outline, color: badColor, size: 20), const SizedBox(width: 10), Expanded(child: Text(error, style: const TextStyle(color: badColor, fontWeight: FontWeight.w600)))]),
                      ),
                    ),
                  const SizedBox(height: sp24),
                  Rise(index: 3, child: FilledButton(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54)), onPressed: busy ? null : go, child: busy ? Row(mainAxisAlignment: MainAxisAlignment.center, children: [const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white)), const SizedBox(width: 12), Text(t('Signing in...'))]) : Text(t('Sign in')))),
                  // A bus driver is not one of the school's user roles, so they come in through their own door.
                  Rise(index: 4, child: TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => DriverLoginScreen(api: widget.api))), child: Text(t('Bus driver sign in')))),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// English or Arabic. Always shows both names.
class _LangSwitch extends StatelessWidget {
  const _LangSwitch({required this.onChanged});
  final VoidCallback onChanged;
  @override
  Widget build(BuildContext context) {
    Widget item(String label, bool on, bool ar) => Expanded(
          child: Semantics(
            button: true,
            selected: on,
            child: InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: on ? null : () async {
                await I18n.i.setArabic(ar);
                onChanged();
              },
              child: Container(
                constraints: const BoxConstraints(minHeight: 44),
                alignment: Alignment.center,
                decoration: BoxDecoration(color: on ? brandDark : Colors.transparent, borderRadius: BorderRadius.circular(10)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [if (on) const Padding(padding: EdgeInsetsDirectional.only(end: 6), child: Icon(Icons.check, size: 16, color: Colors.white)), Text(label, style: TextStyle(color: on ? Colors.white : ink2, fontWeight: FontWeight.w600, fontSize: 14))]),
              ),
            ),
          ),
        );
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(14), boxShadow: cardShadow),
      child: Row(children: [item('English', !I18n.i.ar, false), const SizedBox(width: 4), item('العربية', I18n.i.ar, true)]),
    );
  }
}
