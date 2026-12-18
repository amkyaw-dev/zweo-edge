import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets/widgets.dart';

class ResetPage extends StatefulWidget {
  const ResetPage({super.key});
  @override
  State<ResetPage> createState() => _ResetPageState();
}

class _ResetPageState extends State<ResetPage> {
  final _gmail = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _password2 = TextEditingController();
  final _codeFocus = FocusNode();
  Timer? _cdTimer;
  int _cooldownSec = 0;
  bool _busy = false;
  bool _sending = false;
  bool _ok = false;
  String _msg = '';

  @override
  void dispose() {
    _cdTimer?.cancel();
    _gmail.dispose();
    _code.dispose();
    _password.dispose();
    _password2.dispose();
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

  Future<void> _requestCode() async {
    final gmail = _gmail.text.trim();
    if (gmail.isEmpty) {
      setState(() {
        _ok = false;
        _msg = 'Gmail ထည့်ပါ။';
      });
      return;
    }
    setState(() {
      _sending = true;
      _msg = '';
    });
    try {
      final res = await Api.post('/api/reset/request', {'gmail': gmail});
      final mins = ((res['ttl'] as num?)?.toInt() ?? 600) ~/ 60;
      final where = res['channel'] == 'email'
          ? '${res['to']?.toString() ?? gmail} Email'
          : '@${res['to']?.toString() ?? res['bot']?.toString() ?? 'Zero_Reset_Bot'} (Telegram)';
      setState(() {
        _ok = true;
        _msg = 'ကုဒ်ကို $where သို့ ပို့ထားပါသည် — $mins မိနစ်အတွင်း အောက်မှာ ထည့်ပါ။';
      });
      _codeFocus.requestFocus();
    } catch (e) {
      final m = RegExp(r'(\d+)\s*စက္ကန့်').firstMatch(e.toString());
      if (m != null) {
        _startCooldown(int.parse(m.group(1)!));
      }
      setState(() {
        _ok = false;
        _msg = '$e';
      });
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _confirm() async {
    final gmail = _gmail.text.trim();
    final code = _code.text.replaceAll(RegExp(r'\s+'), '');
    final password = _password.text;
    if (gmail.isEmpty || code.isEmpty || password.isEmpty) {
      setState(() {
        _ok = false;
        _msg = 'Gmail၊ ကုဒ်နှင့် စကားဝှက် အကုန်ထည့်ပါ။';
      });
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() {
        _ok = false;
        _msg = 'ကုဒ်က ၆ လုံး ဂဏန်း ဖြစ်ရပါမယ်။';
      });
      return;
    }
    if (password.length < 6) {
      setState(() {
        _ok = false;
        _msg = 'စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်။';
      });
      return;
    }
    if (password != _password2.text) {
      setState(() {
        _ok = false;
        _msg = 'စကားဝှက် နှစ်ခု မတူပါ။';
      });
      return;
    }
    setState(() {
      _busy = true;
      _msg = '';
    });
    try {
      await Api.post('/api/reset/confirm', {'gmail': gmail, 'code': code, 'password': password});
      if (!mounted) return;
      setState(() {
        _ok = true;
        _msg = 'စကားဝှက် ပြောင်းပြီးပါပြီ — ဝင်လို့ရပါပြီ။';
      });
      await Future<void>.delayed(const Duration(milliseconds: 900));
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      setState(() {
        _ok = false;
        _msg = '$e';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('စကားဝှက် ပြန်သတ်မည်')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          ZCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Reset Code System',
                  style: TextStyle(fontFamily: 'Newsreader', fontSize: 20, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                const Text(
                  'ကုဒ်ကို Email (သို့) Telegram ကနေ ပို့ပေးမည်။ (၁၀ မိနစ် သက်တမ်း)',
                  style: TextStyle(color: ZColors.muted, fontSize: 13),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _gmail,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Gmail', hintText: 'name@example.com'),
                ),
                const SizedBox(height: 14),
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
                          labelText: 'Reset ကုဒ် (၆ လုံး)',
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
                TextField(
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'စကားဝှက် အသစ်'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _password2,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'စကားဝှက် အသစ် ထပ်ရိုက်ပါ'),
                ),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: _busy ? null : _confirm,
                  icon: _busy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.lock_reset, size: 18),
                  label: const Text('ပြန်သတ်မည်'),
                ),
                const SizedBox(height: 12),
                if (_msg.isNotEmpty) (_ok ? ZStatus.ok(_msg) : ZStatus.err(_msg)),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('ဝင်ရန် ပြန်သွားပါ'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
