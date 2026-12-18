import 'package:flutter/material.dart';

import '../state.dart';
import '../theme.dart';
import 'about_page.dart';
import 'download_page.dart';
import 'home_page.dart';
import 'tts_page.dart';

class AppShell extends StatefulWidget {
  const AppShell({super.key});
  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  int _index = 0;
  final List<Widget> _pages = const [HomePage(), TtsPage(), DownloadPage(), AboutPage()];

  @override
  Widget build(BuildContext context) {
    final state = AppState.instance;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            _header(context, state),
            Expanded(child: IndexedStack(index: _index, children: _pages)),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
              icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'မူလ'),
          NavigationDestination(
              icon: Icon(Icons.record_voice_over_outlined),
              selectedIcon: Icon(Icons.record_voice_over),
              label: 'အသံထုတ်'),
          NavigationDestination(
              icon: Icon(Icons.download_outlined),
              selectedIcon: Icon(Icons.download),
              label: 'ဒေါင်းလုဒ်'),
          NavigationDestination(
              icon: Icon(Icons.info_outline), selectedIcon: Icon(Icons.info), label: 'အကြောင်း'),
        ],
      ),
    );
  }

  Widget _header(BuildContext context, AppState state) {
    return AnimatedBuilder(
      animation: state,
      builder: (_, __) {
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: const BoxDecoration(
            color: ZColors.surface,
            border: Border(bottom: BorderSide(color: ZColors.border)),
          ),
          child: Row(
            children: [
              InkWell(
                onTap: () => setState(() => _index = 0),
                child: Row(
                  children: [
                    Container(
                      width: 30,
                      height: 30,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [ZColors.brand1, ZColors.brand2],
                        ),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Center(
                        child: Text('Z',
                            style: TextStyle(color: Color(0xFF02131A), fontWeight: FontWeight.w900)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text('Zero MT',
                        style: Theme.of(context)
                            .textTheme
                            .titleLarge
                            ?.copyWith(fontWeight: FontWeight.w800)),
                  ],
                ),
              ),
              const Spacer(),
              if (state.admin)
                TextButton(
                  onPressed: () => Navigator.of(context).pushNamed('/admin'),
                  child: const Text('Admin'),
                ),
              if (state.authed)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Text(
                    state.user?['username']?.toString() ?? '',
                    style: const TextStyle(color: ZColors.brand2, fontSize: 13),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              if (!state.authed) ...[
                TextButton(
                  onPressed: () => Navigator.of(context).pushNamed('/register'),
                  child: const Text('စာရင်းသွင်း'),
                ),
                FilledButton(
                  onPressed: () => Navigator.of(context).pushNamed('/login'),
                  child: const Text('ဝင်မည်'),
                ),
              ] else
                TextButton(
                  onPressed: () => state.logout(),
                  child: const Text('ထွက်မည်'),
                ),
            ],
          ),
        );
      },
    );
  }
}
