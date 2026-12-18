import 'package:flutter/material.dart';

import '../api.dart';
import '../widgets/widgets.dart';

class RegisterPage extends StatefulWidget {
  const RegisterPage({super.key});
  @override
  State<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends State<RegisterPage> {
  final _gmail = TextEditingController();
  final _password = TextEditingController();
  final _username = TextEditingController();
  bool _busy = false;
  String _msg = '';

  Future<void> _submit() async {
    final gmail = _gmail.text.trim();
    final password = _password.text;
    if (gmail.isEmpty || password.length < 6) {
      setState(() => _msg = 'Gmail နှင့် စကားဝှက် (အနည်းဆုံး ၆ လုံး) ထည့်ပါ။');
      return;
    }
    setState(() {
      _busy = true;
      _msg = '';
    });
    try {
      await Api.post('/api/register', {
        'gmail': gmail,
        'password': password,
        'username': _username.text.trim(),
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('စာရင်းသွင်းပြီးပါပြီ — ဝင်မည်')),
        );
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
      appBar: AppBar(title: const Text('စာရင်းသွင်းမည်')),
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
                  controller: _username,
                  decoration: const InputDecoration(labelText: 'အသုံးပြုသူအမည် (optional)'),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'စကားဝှက်',
                    helperText: 'အနည်းဆုံး ၆ လုံး ရှိရပါမယ်',
                  ),
                ),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: _busy ? null : _submit,
                  icon: _busy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.person_add, size: 18),
                  label: const Text('စာရင်းသွင်းမည်'),
                ),
                const SizedBox(height: 12),
                if (_msg.isNotEmpty) ZStatus.err(_msg),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
