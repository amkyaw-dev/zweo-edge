import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../widgets/widgets.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _gmail = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String _msg = '';

  Future<void> _submit() async {
    final gmail = _gmail.text.trim();
    final password = _password.text;
    if (gmail.isEmpty || password.isEmpty) {
      setState(() => _msg = 'Gmail နှင့် စကားဝှက် ထည့်ပါ။');
      return;
    }
    setState(() {
      _busy = true;
      _msg = '';
    });
    try {
      final res = await Api.post('/api/login', {'gmail': gmail, 'password': password});
      await AppState.instance.afterLogin(res['token']?.toString());
      if (mounted) {
        Navigator.of(context).pop();
      }
    } catch (e) {
      setState(() => _msg = 'မအောင်မြင် — $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('ဝင်မည်')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          ZCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: _gmail,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Gmail', hintText: 'name@example.com'),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'စကားဝှက်'),
                ),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: _busy ? null : _submit,
                  icon: _busy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.login, size: 18),
                  label: const Text('ဝင်မည်'),
                ),
                const SizedBox(height: 12),
                if (_msg.isNotEmpty) ZStatus.err(_msg),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () => Navigator.of(context).pushNamed('/register'),
                  child: const Text('အကောင့်မရှိသေးဘူးလား — စာရင်းသွင်းမည်'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
