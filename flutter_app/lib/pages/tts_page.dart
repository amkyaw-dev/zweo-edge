import 'dart:convert';
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/web_util.dart';
import '../widgets/widgets.dart';

const List<String> kVoices = ['my-MM-ThihaNeural', 'my-MM-NilarNeural'];
const int kMaxChars = 5000;
const int kMaxSrtCues = 40;

class TtsPage extends StatefulWidget {
  const TtsPage({super.key});
  @override
  State<TtsPage> createState() => _TtsPageState();
}

class _TtsPageState extends State<TtsPage> {
  final TextEditingController _text = TextEditingController();
  final TextEditingController _srt = TextEditingController();
  final AudioPlayer _player = AudioPlayer();

  String _voice = kVoices.first;
  int _rate = 0, _pitch = 0, _volume = 0;
  bool _busy = false;
  Uint8List? _lastBytes;
  String _audioName = 'myanmar_voice.mp3';
  String _audioMime = 'audio/mpeg';
  String _msg = '';
  bool _ok = false;

  @override
  void initState() {
    super.initState();
    _player.setReleaseMode(ReleaseMode.stop);
  }

  @override
  void dispose() {
    _text.dispose();
    _srt.dispose();
    _player.dispose();
    super.dispose();
  }

  Map<String, dynamic> _params() => {
        'voice': _voice,
        'rate': (_rate > 0 ? '+' : '') + _rate.toString() + '%',
        'pitch': (_pitch > 0 ? '+' : '') + _pitch.toString() + 'Hz',
        'volume': (_volume > 0 ? '+' : '') + _volume.toString() + '%',
      };

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: AppState.instance,
      builder: (context, _) => _buildBody(context),
    );
  }

  Widget _buildBody(BuildContext context) {
    final state = AppState.instance;
    if (!state.authed) {
      return Center(
        child: ZCard(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.lock_outline, color: ZColors.brand4, size: 40),
              const SizedBox(height: 10),
              const Text('အသံထုတ်ရန် ဝင်ရောက်ရန် လိုအပ်ပါသည်',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () => Navigator.of(context).pushNamed('/login'),
                child: const Text('ဝင်မည်'),
              ),
            ],
          ),
        ),
      );
    }
    return DefaultTabController(
      length: 2,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 4),
            child: PageHeader('အသံထုတ်မည်',
                subtitle: 'စာသား သို့မဟုတ် SRT ဖိုင်ကနေ မြန်မာအသံ ထုတ်ပါ။'),
          ),
          const TabBar(
            tabs: [Tab(text: 'စာသား'), Tab(text: 'SRT')],
            labelColor: ZColors.brand1,
            unselectedLabelColor: ZColors.muted,
            indicatorColor: ZColors.brand1,
          ),
          Expanded(
            child: TabBarView(
              children: [_textTab(), _srtTab()],
            ),
          ),
        ],
      ),
    );
  }

  Widget _controls() {
    return Column(
      children: [
        Row(
          children: [
            const SizedBox(width: 74, child: Text('အသံ', style: TextStyle(color: ZColors.muted))),
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: _voice,
                dropdownColor: ZColors.surface,
                items: kVoices
                    .map((v) => DropdownMenuItem(value: v, child: Text(v, style: monoStyle())))
                    .toList(),
                onChanged: (v) => setState(() => _voice = v ?? _voice),
              ),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ZSliderRow(label: 'အမြန်နှုန်း', value: _rate, min: -50, max: 50, unit: '%', onChanged: (v) => setState(() => _rate = v)),
        ZSliderRow(label: 'အနိမ့်အမြင့်', value: _pitch, min: -50, max: 50, unit: 'Hz', onChanged: (v) => setState(() => _pitch = v)),
        ZSliderRow(label: 'အသံအတိုး', value: _volume, min: -50, max: 50, unit: '%', onChanged: (v) => setState(() => _volume = v)),
      ],
    );
  }

  Widget _textTab() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
      children: [
        ZCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _text,
                maxLines: 8,
                minLines: 4,
                maxLength: kMaxChars,
                decoration: const InputDecoration(
                  hintText: 'မြန်မာစာသားရိုက်ထည့်ပါ…',
                  labelText: 'စာသား',
                  alignLabelWithHint: true,
                ),
              ),
              _controls(),
              const SizedBox(height: 14),
              _generateButton(() async {
                final txt = _text.text.trim();
                if (txt.isEmpty) throw ApiException('စာသား ထည့်ပါ။');
                final bytes = await Api.postAudio('/tts', {..._params(), 'text': txt});
                _msg = 'အောင်မြင်သည် — ' + _kb(bytes) + ' KB (MP3)';
                _ok = true;
                await _ready(bytes, 'မြန်မာ_အသံ.mp3', 'audio/mpeg');
              }),
              _audioBar(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _srtTab() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
      children: [
        ZCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  OutlinedButton.icon(
                    onPressed: _pickSrt,
                    icon: const Icon(Icons.upload_file, size: 18),
                    label: const Text('SRT ဖိုင်ရွေး'),
                  ),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                        'cue 40 ကျော်လျှင် အလိုအလျောက် ခွဲထုတ်ပြီး တစ်ပိုင်းတည်း WAV ဖြစ်အောင် ပေါင်းပေးသည်။',
                        style: TextStyle(color: ZColors.muted, fontSize: 12)),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _srt,
                maxLines: 10,
                minLines: 5,
                style: monoStyle().copyWith(fontSize: 13),
                decoration: const InputDecoration(
                  hintText:
                      '1\n00:00:01,000 --> 00:00:03,500\nမင်္ဂလာပါ\n\n2\n00:00:04,000 --> 00:00:06,500\nဒါကတော့ စမ်းသပ်မှုပါ',
                  labelText: 'SRT စာသား',
                  alignLabelWithHint: true,
                ),
              ),
              _controls(),
              const SizedBox(height: 14),
              _generateButton(() async {
                final txt = _srt.text.trim();
                if (txt.isEmpty) throw ApiException('SRT ဖိုင်/စာသား ထည့်ပါ။');
                if (utf8.encode(txt).length > 200000) {
                  throw ApiException('SRT ဖိုင် 200 KB ထက် မကြီးစေရပါ');
                }
                final cueCount = txt.split('-->').length - 1;
                if (cueCount == 0) throw ApiException('SRT တွင် စာကြောင်း မတွေ့ပါ (format စစ်ပါ)');
                final bytes = await Api.postAudio('/tts-srt-wav', {..._params(), 'srt_text': txt});
                _msg = 'အောင်မြင်သည် — ' + cueCount.toString() + ' cue, ' + _kb(bytes) + ' KB (WAV)';
                _ok = true;
                await _ready(bytes, 'myanmar_srt_voice.wav', 'audio/wav');
              }),
              const SizedBox(height: 10),
              _audioBar(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _generateButton(Future<void> Function() gen) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FilledButton.icon(
          onPressed: _busy ? null : () async {
            setState(() {
              _busy = true;
              _msg = '';
              _ok = false;
            });
            try {
              await gen();
              setState(() {});
            } catch (e) {
              setState(() {
                _msg = 'မအောင်မြင် — $e';
                _ok = false;
              });
            } finally {
              setState(() => _busy = false);
            }
          },
          icon: _busy
              ? const SizedBox(
                  width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.wifi_tethering, size: 18),
          label: Text(_busy ? 'ထုတ်နေသည်…' : 'အသံထုတ်မည်'),
        ),
        const SizedBox(height: 10),
        _statusBox(),
      ],
    );
  }

  Widget _statusBox() {
    if (_msg.isEmpty) return const SizedBox.shrink();
    return _ok ? ZStatus.ok(_msg) : ZStatus.err(_msg);
  }

  Widget _audioBar() {
    if (_lastBytes == null) return const SizedBox.shrink();
    return Row(
      children: [
        Expanded(child: _PlayerBar(player: _player)),
        const SizedBox(width: 10),
        IconButton.outlined(
          onPressed: () {
            final b = _lastBytes;
            if (b != null) downloadBytes(b, _audioName, _audioMime);
          },
          icon: const Icon(Icons.download),
          tooltip: 'ဒေါင်းလုဒ်',
        ),
      ],
    );
  }

  Future<void> _ready(Uint8List bytes, String name, String mime) async {
    _lastBytes = bytes;
    _audioName = name;
    _audioMime = mime;
    final url = blobUrl(bytes, mime);
    await _player.stop();
    await _player.play(UrlSource(url));
  }

  Future<void> _pickSrt() async {
    final files = await FilePicker.pickFiles(
        type: FileType.custom, allowedExtensions: ['srt']);
    if (files.isEmpty) return;
    final bytes = await files.first.readAsBytes();
    if (bytes.isNotEmpty) {
      _srt.text = utf8.decode(bytes);
      setState(() {});
    }
  }

  static String _kb(Uint8List b) => (b.length / 1024).toStringAsFixed(1);
}

class _PlayerBar extends StatefulWidget {
  const _PlayerBar({required this.player});
  final AudioPlayer player;
  @override
  State<_PlayerBar> createState() => _PlayerBarState();
}

class _PlayerBarState extends State<_PlayerBar> {
  bool _playing = false;
  Duration _pos = Duration.zero;
  Duration _dur = Duration.zero;

  @override
  void initState() {
    super.initState();
    widget.player.onPlayerStateChanged.listen((s) {
      if (!mounted) return;
      setState(() => _playing = s == PlayerState.playing);
    });
    widget.player.onPositionChanged.listen((p) {
      if (!mounted) return;
      setState(() => _pos = p);
    });
    widget.player.onDurationChanged.listen((d) {
      if (!mounted) return;
      setState(() => _dur = d);
    });
  }

  @override
  Widget build(BuildContext context) {
    final pct = _dur.inMilliseconds > 0 ? (_pos.inMilliseconds / _dur.inMilliseconds).clamp(0.0, 1.0) : 0.0;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: ZColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: ZColors.border),
      ),
      child: Row(
        children: [
          IconButton(
            visualDensity: VisualDensity.compact,
            onPressed: () async {
              if (_playing) {
                await widget.player.pause();
              } else {
                await widget.player.resume();
              }
            },
            icon: Icon(_playing ? Icons.pause_circle : Icons.play_circle,
                color: ZColors.brand1, size: 32),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: pct,
                minHeight: 6,
                backgroundColor: ZColors.border,
                color: ZColors.brand2,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            _fmt(_pos) + ' / ' + _fmt(_dur),
            style: monoStyle().copyWith(fontSize: 11, color: ZColors.muted),
          ),
        ],
      ),
    );
  }

  static String _fmt(Duration d) {
    final m = d.inMinutes.toString().padLeft(2, '0');
    final s = (d.inSeconds % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }
}
