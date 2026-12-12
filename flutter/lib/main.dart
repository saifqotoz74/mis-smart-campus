import 'package:flutter/material.dart';
import 'api.dart';
import 'push.dart';
import 'i18n.dart';
import 'theme.dart';
import 'screens/login.dart';
import 'screens/shell.dart';

/// The app's own client. [MisApp] takes another one when a test mounts the app itself.
final appApi = Api();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await appApi.load();
  await I18n.i.load();
  await Push.i.init();
  runApp(const MisApp());
}

class MisApp extends StatefulWidget {
  const MisApp({super.key, this.api});

  /// The client the app runs on. A test hands in its own so it can drive a session ending inside
  /// the real widget tree; the app passes nothing and gets [appApi].
  final Api? api;

  @override
  State<MisApp> createState() => _MisAppState();
}

class _MisAppState extends State<MisApp> {
  Api get api => widget.api ?? appApi;

  @override
  void initState() {
    super.initState();
    api.onSignedOut = () => setState(() {});
    I18n.i.addListener(_lang);
    api.refreshIfNeeded();
  }

  void _lang() => setState(() {});

  @override
  void dispose() {
    I18n.i.removeListener(_lang);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: Push.i.navigatorKey,
      scaffoldMessengerKey: Push.i.messengerKey,
      title: 'MIS Smart Campus',
      locale: Locale(I18n.i.ar ? 'ar' : 'en'),
      builder: (c, child) => Directionality(textDirection: I18n.i.ar ? TextDirection.rtl : TextDirection.ltr, child: child!),
      theme: buildTheme(I18n.i.ar),
      home: api.token == null ? LoginScreen(api: api, onDone: () => setState(() {})) : Shell(api: api, onSignedOut: () => setState(() {})),
    );
  }
}
