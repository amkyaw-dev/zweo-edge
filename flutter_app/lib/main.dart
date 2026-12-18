import 'package:flutter/material.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'pages/admin_page.dart';
import 'pages/login_page.dart';
import 'pages/register_page.dart';
import 'pages/reset_page.dart';
import 'pages/shell.dart';
import 'state.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  setUrlStrategy(HashUrlStrategy());
  final prefs = await SharedPreferences.getInstance();
  await AppState.instance.init(prefs);
  runApp(const ZeroMtApp());
}

class ZeroMtApp extends StatelessWidget {
  const ZeroMtApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Zero MT — Zero Myanmar Technology',
      debugShowCheckedModeBanner: false,
      theme: zeroMtTheme(),
      initialRoute: '/',
      routes: {
        '/': (_) => const AppShell(),
        '/login': (_) => const LoginPage(),
        '/register': (_) => const RegisterPage(),
        '/reset': (_) => const ResetPage(),
        '/admin': (_) => const AdminPage(),
      },
    );
  }
}
