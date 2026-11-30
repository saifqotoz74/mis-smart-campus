import 'package:flutter/material.dart';
import 'api.dart';
import 'screens/login.dart';
import 'screens/shell.dart';

final api = Api();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await api.load();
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
    api.refreshIfNeeded();
  }

  @override
  Widget build(BuildContext context) {
    const green = Color(0xFF0F5C4D);
    return MaterialApp(
      title: 'MIS Smart Campus',
      theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: green), useMaterial3: true, scaffoldBackgroundColor: const Color(0xFFF4F2EE)),
      home: api.token == null ? LoginScreen(api: api, onDone: () => setState(() {})) : Shell(api: api, onSignedOut: () => setState(() {})),
    );
  }
}
