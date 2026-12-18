import 'package:flutter/material.dart';

import '../theme.dart';
import '../widgets/widgets.dart';

class HomePage extends StatelessWidget {
  const HomePage({super.key});
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
      children: [
        _hero(context),
        const SizedBox(height: 26),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          alignment: WrapAlignment.center,
          children: const [
            _Stat(label: 'အသံ ၂', sub: 'voices'),
            _Stat(label: '၁ ကြိမ်အတွင်း', sub: 'generation'),
            _Stat(label: '၂၄/၇', sub: 'online'),
            _Stat(label: '၁၀၀%', sub: 'free'),
          ],
        ),
        const SizedBox(height: 26),
        _feature(
          icon: Icons.graphic_eq,
          color: ZColors.brand1,
          title: 'Text → MP3',
          desc: 'မြန်မာစာသားတွေကို သဘာဝအသံဖြင့် MP3 အဖြစ် ချက်ချင်းပြောင်းပါ။',
        ),
        const SizedBox(height: 14),
        _feature(
          icon: Icons.subtitles_outlined,
          color: ZColors.brand3,
          title: 'SRT → Voice-over',
          desc: 'စာတန်းဖိုင်တွေကနေ အသံထုတ်ပြီး အချိန်ဇယားအတိုင်း ပေါင်းစပ်ပေးသည်။ (cue 40 ကျော်လျှင် အလိုအလျောက် ခွဲထုတ်)',
        ),
        const SizedBox(height: 14),
        _feature(
          icon: Icons.tune,
          color: ZColors.brand4,
          title: 'အသံပြောင်း',
          desc: 'အမြန်နှုန်း (rate)၊ အနိမ့်အမြင့် (pitch) နှင့် အသံအတိုးအကျယ် (volume) တို့ကို စိတ်ကြိုက်ပြင်ပါ။',
        ),
      ],
    );
  }

  Widget _hero(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF0B1B33), Color(0xFF0B1424)],
        ),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: ZColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Zero MT',
              style: Theme.of(context)
                  .textTheme
                  .displayMedium
                  ?.copyWith(fontSize: 42, fontWeight: FontWeight.w800)),
          const Text('Zero Myanmar Technology',
              style: TextStyle(color: ZColors.brand1, letterSpacing: 1.2)),
          const SizedBox(height: 14),
          const Text(
            'မြန်မာအသံဖြင့် Text-to-Speech — စာသားကို အသံအဖြစ် ပြောင်း၍ MP3 သို့မဟုတ် SRT voice-over တစ်ပိုင်းတည်း WAV ဖြင့် ဒေါင်းလုဒ်လုပ်နိုင်သည်။',
            style: TextStyle(color: ZColors.muted, height: 1.6),
          ),
          const SizedBox(height: 18),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              FilledButton.icon(
                onPressed: () => Navigator.of(context).pushNamed('/login'),
                icon: const Icon(Icons.record_voice_over, size: 18),
                label: const Text('စတင်သုံးမည်'),
              ),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context).pushNamed('/register'),
                icon: const Icon(Icons.person_add_outlined, size: 18),
                label: const Text('အကောင့်ဖွင့်မည်'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _feature(
      {required IconData icon,
      required Color color,
      required String title,
      required String desc}) {
    return ZCard(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: color),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: ZColors.text)),
                const SizedBox(height: 4),
                Text(desc,
                    style: const TextStyle(color: ZColors.muted, height: 1.5)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.sub});
  final String label;
  final String sub;
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
      decoration: BoxDecoration(
        color: ZColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: ZColors.border),
      ),
      child: Column(
        children: [
          Text(label,
              style: const TextStyle(color: ZColors.brand1, fontSize: 18, fontWeight: FontWeight.w800)),
          Text(sub, style: const TextStyle(color: ZColors.muted, fontSize: 12)),
        ],
      ),
    );
  }
}
