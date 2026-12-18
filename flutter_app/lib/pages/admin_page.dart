import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/widgets.dart';

class AdminPage extends StatefulWidget {
  const AdminPage({super.key});
  @override
  State<AdminPage> createState() => _AdminPageState();
}

class _AdminPageState extends State<AdminPage> {
  final _secret = TextEditingController();
  final _gmail = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String _msg = '';

  List<Map<String, dynamic>> _users = [];
  List<Map<String, dynamic>> _dl = [];
  Map<String, dynamic> _tg = {};
  bool _tgBusy = false;
  String _tgMsg = '';
  bool _loading = false;

  Future<void> _login() async {
    setState(() {
      _busy = true;
      _msg = '';
    });
    try {
      final res = await Api.post('/api/admin/check', {
        'secret': _secret.text.trim(),
        'gmail': _gmail.text.trim(),
        'password': _password.text,
      });
      await AppState.instance.afterLogin(res['token']?.toString());
      _initialLoad();
    } catch (e) {
      setState(() => _msg = 'မအောင်မြင် — $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _initialLoad() async {
    setState(() => _loading = true);
    try {
      final u = await Api.post('/api/admin/users');
      final d = await Api.post('/api/admin/downloads', {'action': 'list'});
      final tg = await Api.post('/api/admin/telegram', {'action': 'status'});
      setState(() {
        _users = (u['users'] as List? ?? []).whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
        _dl = (d['items'] as List? ?? []).whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
        _tg = tg;
      });
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _dlAction(String action, {String? id, Map<String, dynamic>? item}) async {
    try {
      final res = await Api.post('/api/admin/downloads', {
        'action': action,
        if (id != null) 'id': id,
        if (item != null) 'item': item,
      });
      setState(() {
        _dl = (res['items'] as List? ?? _dl).whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
      });
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _tgAction(String action, {String? email}) async {
    setState(() {
      _tgBusy = true;
      _tgMsg = '';
    });
    try {
      final res = await Api.post('/api/admin/telegram', {
        'action': action,
        if (email != null) 'gmail': email,
      });
      setState(() {
        if (action == 'link') _tg = {..._tg, 'configured': true, 'chat_id': res['chat_id'], 'source': 'panel'};
        _tgMsg = action == 'link'
            ? 'Telegram ချိတ်ဆက်ပြီးပါပြီ — chat id: ${res['chat_id']}'
            : action == 'mail_test'
                ? 'Email စမ်းသပ်မက်ဆေ့ချ် ပို့ပြီးပါပြီ — ${res['gmail']}'
                : 'စမ်းသပ်မက်ဆေ့ချ် ပို့ပြီးပါပြီ';
      });
    } catch (e) {
      setState(() => _tgMsg = '$e');
    } finally {
      if (mounted) setState(() => _tgBusy = false);
    }
  }

  Future<void> _mailTestDialog() async {
    final ctl = TextEditingController(text: '');
    final email = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: ZColors.surface,
        title: const Text('Email စမ်းသပ်ပို့မည်'),
        content: TextField(
          controller: ctl,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(labelText: 'Email', hintText: 'name@example.com'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('မလုပ်တော့')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(ctl.text.trim()), child: const Text('ပို့မည်')),
        ],
      ),
    );
    if (email != null && email.isNotEmpty) _tgAction('mail_test', email: email);
  }

  Future<void> _editDialog([Map<String, dynamic>? existing]) async {
    final title = TextEditingController(text: existing?['title']?.toString() ?? '');
    final desc = TextEditingController(text: existing?['desc']?.toString() ?? '');
    final url = TextEditingController(text: existing?['url']?.toString() ?? '');
    final label = TextEditingController(text: existing?['label']?.toString() ?? '');
    final icon = TextEditingController(text: existing?['icon']?.toString() ?? '');
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: ZColors.surface,
        title: Text(existing == null ? 'အသစ်ထည့်မည်' : 'ပြင်မည်'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: title, decoration: const InputDecoration(labelText: 'ခေါင်းစဉ်')),
              TextField(controller: desc, decoration: const InputDecoration(labelText: 'ဖော်ပြချက်')),
              TextField(controller: url, decoration: const InputDecoration(labelText: 'URL (/files/… သို့မဟုတ် https://)')),
              TextField(controller: label, decoration: const InputDecoration(labelText: 'ခလုတ်စာသား')),
              TextField(controller: icon, decoration: const InputDecoration(labelText: 'အိုင်ကွန် (android/api/desktop/…)')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('မလုပ်တော့')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('သိမ်းမည်')),
        ],
      ),
    );
    if (saved != true) return;
    await _dlAction('save', item: {
      'id': existing?['id']?.toString() ?? '',
      'title': title.text.trim(),
      'desc': desc.text.trim(),
      'url': url.text.trim(),
      'label': label.text.trim(),
      'icon': icon.text.trim(),
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Admin Panel')),
      body: AnimatedBuilder(
        animation: AppState.instance,
        builder: (_, __) {
          if (!AppState.instance.admin) return _loginView();
          return _panel();
        },
      ),
    );
  }

  Widget _loginView() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        ZCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _secret,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Secret'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _gmail,
                decoration: const InputDecoration(labelText: 'Admin Gmail'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Admin စကားဝှက်'),
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: _busy ? null : _login,
                icon: _busy
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.admin_panel_settings, size: 18),
                label: const Text('Admin ဝင်မည်'),
              ),
              const SizedBox(height: 12),
              if (_msg.isNotEmpty) ZStatus.err(_msg),
            ],
          ),
        ),
      ],
    );
  }

  Widget _panel() {
    return DefaultTabController(
      length: 3,
      child: Column(
        children: [
          const TabBar(
            tabs: [Tab(text: 'အသုံးပြုသူများ'), Tab(text: 'ဒေါင်းလုဒ်စာရင်း'), Tab(text: 'Telegram')],
            labelColor: ZColors.brand1,
            unselectedLabelColor: ZColors.muted,
            indicatorColor: ZColors.brand1,
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    children: [
                      _usersView(),
                      _downloadsView(),
                      _telegramView(),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _telegramView() {
    final bot = _tg['bot']?.toString() ?? 'Zero_Reset_Bot';
    final tokenSet = _tg['token_set'] == true;
    final configured = _tg['configured'] == true;
    final chatId = _tg['chat_id']?.toString() ?? '';
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        ZCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Reset Code Bot — @$bot',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              const SizedBox(height: 8),
              Text(
                !tokenSet
                    ? 'Secret မထည့်ရသေးပါ — Cloudflare မှာ TELEGRAM_BOT_TOKEN secret ထည့်ပါ။'
                    : !configured
                        ? 'Bot ချိတ်ဆက်မထားပါ — Telegram မှာ @$bot ကို /start ပို့ပြီး 「ချိတ်ဆက်မည်」 နှိပ်ပါ။'
                        : 'ချိတ်ဆက်ထားသည် — chat id: $chatId${_tg['source'] == 'secret' ? ' (secret)' : ''}',
                style: TextStyle(
                    color: configured ? ZColors.brand3 : ZColors.muted, fontSize: 13, height: 1.5),
              ),
              const SizedBox(height: 4),
              Text(
                _tg['mail_set'] == true
                    ? 'Email ပို့နိုင်သည် (GAS_MAIL_URL ✓)'
                    : 'Email: GAS_MAIL_URL မထည့်ရသေးပါ',
                style: const TextStyle(color: ZColors.muted, fontSize: 13),
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  FilledButton.icon(
                    onPressed: _tgBusy ? null : () => _tgAction('link'),
                    icon: _tgBusy
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.link, size: 18),
                    label: const Text('Telegram ချိတ်ဆက်မည်'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _tgBusy ? null : () => _tgAction('test'),
                    icon: const Icon(Icons.send, size: 16),
                    label: const Text('Telegram စမ်းသပ်မည်'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _tgBusy ? null : _mailTestDialog,
                    icon: const Icon(Icons.mail_outline, size: 16),
                    label: const Text('Email စမ်းသပ်မည်'),
                  ),
                ],
              ),
              if (_tgMsg.isNotEmpty) ...[
                const SizedBox(height: 12),
                _tgMsg.startsWith('Telegram ချိတ်ဆက်ပြီးပါပြီ') || _tgMsg.startsWith('စမ်းသပ်')
                    ? ZStatus.ok(_tgMsg)
                    : ZStatus.err(_tgMsg),
              ],
              const SizedBox(height: 12),
              const Text(
                'စကားဝှက် ပြန်သတ်ရန် ကုဒ်များကို ဤ bot မှတဆင့် ပို့ပေးမည်။ Reset page မှာ gmail ထည့်ပြီး 「ကုဒ် တောင်းမည်」 ကို နှိပ်ပါ။',
                style: TextStyle(color: ZColors.muted, fontSize: 12, height: 1.5),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _usersView() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Text('စုစုပေါင်း ${_users.length} ယောက်',
            style: const TextStyle(color: ZColors.muted, fontSize: 13)),
        const SizedBox(height: 8),
        ..._users.map((u) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: ZCard(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(u['username']?.toString() ?? '',
                              style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text(u['gmail']?.toString() ?? '',
                              style: monoStyle().copyWith(fontSize: 12, color: ZColors.muted)),
                        ],
                      ),
                    ),
                    Text(u['admin'] == true ? 'Admin' : 'User',
                        style: TextStyle(
                            color: u['admin'] == true ? ZColors.brand4 : ZColors.muted, fontSize: 12)),
                  ],
                ),
              ),
            )),
      ],
    );
  }

  Widget _downloadsView() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(
            onPressed: () => _editDialog(),
            icon: const Icon(Icons.add, size: 18),
            label: const Text('အသစ်ထည့်မည်'),
          ),
        ),
        const SizedBox(height: 10),
        ..._dl.map((item) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: ZCard(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Icon(item['visible'] == false ? Icons.visibility_off : Icons.visibility,
                        color: item['visible'] == false ? ZColors.muted : ZColors.brand3, size: 20),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(item['title']?.toString() ?? '',
                              style: const TextStyle(fontWeight: FontWeight.w700)),
                          if (item['url']?.toString().isNotEmpty == true)
                            Text(Api.resolveUrl(item['url'].toString()),
                                style: monoStyle().copyWith(fontSize: 11, color: ZColors.muted)),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: 'ပြင်မည်',
                      icon: const Icon(Icons.edit, size: 18),
                      onPressed: () => _editDialog(item),
                    ),
                    IconButton(
                      tooltip: 'မြင်ရ/မမြင်ရ',
                      icon: const Icon(Icons.toggle_on, size: 20),
                      onPressed: () => _dlAction('toggle', id: item['id']?.toString()),
                    ),
                    IconButton(
                      tooltip: 'ဖျက်မည်',
                      icon: const Icon(Icons.delete_outline, size: 18, color: ZColors.error),
                      onPressed: () async {
                        final ok = await showDialog<bool>(
                          context: context,
                          builder: (_) => AlertDialog(
                            backgroundColor: ZColors.surface,
                            title: const Text('ဖျက်မှာလား?'),
                            content: Text(item['title']?.toString() ?? ''),
                            actions: [
                              TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('မလုပ်တော့')),
                              FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('ဖျက်မည်')),
                            ],
                          ),
                        );
                        if (ok == true) _dlAction('delete', id: item['id']?.toString());
                      },
                    ),
                  ],
                ),
              ),
            )),
      ],
    );
  }
}
