import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets/web_util.dart';
import '../widgets/widgets.dart';

class DownloadItem {
  const DownloadItem({required this.id, required this.title, required this.desc, required this.url, required this.label, required this.icon, this.visible = true});
  final String id, title, desc, url, label, icon;
  final bool visible;
  factory DownloadItem.fromJson(Map<String, dynamic> j) => DownloadItem(
        id: j['id']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        desc: j['desc']?.toString() ?? '',
        url: j['url']?.toString() ?? '',
        label: j['label']?.toString() ?? '',
        icon: j['icon']?.toString() ?? '',
        visible: j['visible'] != false,
      );
}

IconData _iconFor(String name) => switch (name) {
      'android' => Icons.android,
      'desktop' => Icons.desktop_windows,
      'web' => Icons.language,
      'api' => Icons.code,
      'audio' => Icons.audiotrack,
      'file' => Icons.description,
      'srt' => Icons.subtitles,
      'video' => Icons.movie,
      'tool' => Icons.handyman,
      'shield' => Icons.shield,
      'music' => Icons.music_note,
      _ => Icons.apps,
    };

class DownloadPage extends StatefulWidget {
  const DownloadPage({super.key});
  @override
  State<DownloadPage> createState() => _DownloadPageState();
}

class _DownloadPageState extends State<DownloadPage> {
  List<DownloadItem>? _items;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await Api.getJson('/api/downloads');
      final list = (data['items'] as List? ?? [])
          .whereType<Map>()
          .map((m) => DownloadItem.fromJson(Map<String, dynamic>.from(m)))
          .where((i) => i.visible)
          .toList();
      setState(() {
        _items = list;
        _error = '';
      });
    } catch (e) {
      setState(() => _error = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        const PageHeader('ဒေါင်းလုဒ်', subtitle: 'Zero MT အက်ပ်၊ API လမ်းညွှန် စသည်တို့ကို ဒေါင်းလုဒ်လုပ်ပါ။'),
        const SizedBox(height: 16),
        if (_error.isNotEmpty)
          ZStatus.err('ဒေါင်းလုဒ်စာရင်း မရယူနိုင်ပါ — $_error')
        else if (_items == null)
          const CenterMessage('ဖတ်နေသည်…')
        else if (_items!.isEmpty)
          const CenterMessage('ဒေါင်းလုဒ်စာရင်း မရှိသေးပါ')
        else
          ..._items!.map((item) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: ZCard(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 46,
                        height: 46,
                        decoration: BoxDecoration(
                          color: ZColors.brand2.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(_iconFor(item.icon), color: ZColors.brand2),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(item.title,
                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                            const SizedBox(height: 4),
                            Text(item.desc,
                                style: const TextStyle(color: ZColors.muted, height: 1.5)),
                          ],
                        ),
                      ),
                      const SizedBox(width: 10),
                      if (item.url.isNotEmpty)
                        OutlinedButton(
                          onPressed: () => openInNewTab(Api.resolveUrl(item.url)),
                          child: Text(item.label.isEmpty ? 'ဖွင့်မည်' : item.label),
                        )
                      else
                        const Chip(
                          label: Text('မကြာမီ'),
                          backgroundColor: Color(0xFF18233F),
                          side: BorderSide(color: ZColors.border),
                        ),
                    ],
                  ),
                ),
              )),
      ],
    );
  }
}
