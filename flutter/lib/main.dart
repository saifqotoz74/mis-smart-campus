import 'package:flutter/material.dart';
import 'api.dart';
import 'push.dart';
import 'i18n.dart';
import 'theme.dart';
import 'screens/login.dart';
import 'screens/shell.dart';

final api = Api();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await api.load();
  await I18n.i.load();
  await Push.i.init();
  runApp(const MisApp());
}

class MisApp extends StatefulWidget {
  const MisApp({super.key});
  @override
  State<MisApp> createState() => _MisAppState();
}

class _MisAppState extends State<MisApp> {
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
