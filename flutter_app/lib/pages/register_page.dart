import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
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
  final _code = TextEditingController();
  final _codeFocus = FocusNode();
  Timer? _cdTimer;
  int _cooldownSec = 0;
  bool _busy = false;
  bool _sending = false;
  String _msg = '';
  String _tgMsg = '';

  @override
  void dispose() {
    _cdTimer?.cancel();
    _gmail.dispose();
    _password.dispose();
    _code.dispose();
    _codeFocus.dispose();
    super.dispose();
  }

  void _startCooldown(int sec) {
    _cdTimer?.cancel();
    setState(() => _cooldownSec = sec);
    _cdTimer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return;
      if (_cooldownSec <= 1) {
        t.cancel();
        setState(() => _cooldownSec = 0);
      } else {
        setState(() => _cooldownSec--);
      }
    });
  }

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

  Future<void> _requestCode() async {
    final gmail = _gmail.text.trim();
    if (gmail.isEmpty) {
      setState(() => _tgMsg = 'Gmail ထည့်ပါ။');
      return;
    }
    setState(() {
      _sending = true;
      _tgMsg = '';
    });
    try {
      final res = await Api.post('/api/tg/code', {'gmail': gmail, 'purpose': 'register'});
      final mins = ((res['ttl'] as num?)?.toInt() ?? 600) ~/ 60;
      final where = res['channel'] == 'email'
          ? '${res['to']?.toString() ?? gmail} Email'
          : '@${res['to']?.toString() ?? res['bot']?.toString() ?? 'Zero_Reset_Bot'} (Telegram)';
      setState(() => _tgMsg = 'ကုဒ်ကို $where သို့ ပို့ထားပါသည် — $mins မိနစ်အတွင်း ထည့်ပါ။');
      _codeFocus.requestFocus();
    } catch (e) {
      final m = RegExp(r'(\d+)\s*စက္ကန့်').firstMatch(e.toString());
      if (m != null) {
        _startCooldown(int.parse(m.group(1)!));
      }
      setState(() => _tgMsg = '$e');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _tgRegister() async {
    final gmail = _gmail.text.trim();
    final password = _password.text;
    final code = _code.text.replaceAll(RegExp(r'\s+'), '');
    if (gmail.isEmpty || !RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _tgMsg = 'Gmail နှင့် ၆ လုံးကုဒ် ထည့်ပါ။');
      return;
    }
    if (password.length < 6) {
      setState(() => _tgMsg = 'စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်။');
      return;
    }
    setState(() {
      _busy = true;
      _tgMsg = '';
    });
    try {
      final res = await Api.post('/api/register/tg', {
        'gmail': gmail,
        'code': code,
        'username': _username.text.trim(),
        'password': password,
      });
      await AppState.instance.afterLogin(res['token']?.toString());
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('အကောင့် ဖွင့်ပြီးပါပြီ — ဝင်လို့ရပါပြီ။')),
        );
        Navigator.of(context).pop();
      }
    } catch (e) {
      setState(() => _tgMsg = '$e');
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
          const SizedBox(height: 16),
          ZCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Telegram Bot ဖြင့် အကောင့်ဖွင့်မည်',
                    style: TextStyle(fontWeight: FontWeight.w700, color: ZColors.brand1, fontSize: 16)),
                const SizedBox(height: 6),
                const Text(
                  'ကုဒ်ကို သင့် Email (သို့) Telegram @Zero_Reset_Bot ကနေ ပို့ပေးမည်။',
                  style: TextStyle(color: ZColors.muted, fontSize: 12, height: 1.5),
                ),
                const SizedBox(height: 12),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _code,
                        focusNode: _codeFocus,
                        keyboardType: TextInputType.number,
                        maxLength: 6,
                        decoration: const InputDecoration(
                          labelText: 'ကုဒ် (၆ လုံး)',
                          hintText: '123456',
                          counterText: '',
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    OutlinedButton.icon(
                      onPressed: (_sending || _cooldownSec > 0) ? null : _requestCode,
                      icon: _sending
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.send, size: 16),
                      label: Text(_cooldownSec > 0 ? '… $_cooldownSec' : 'ကုဒ် တောင်းမည်'),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                FilledButton.tonalIcon(
                  onPressed: _busy ? null : _tgRegister,
                  icon: const Icon(Icons.telegram, size: 18),
                  label: const Text('ကုဒ်ဖြင့် စာရင်းသွင်းမည်'),
                ),
                const SizedBox(height: 12),
                if (_tgMsg.isNotEmpty) ZStatus.ok(_tgMsg),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
