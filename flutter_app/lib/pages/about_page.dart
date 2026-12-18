import 'package:flutter/material.dart';

import '../theme.dart';
import '../widgets/widgets.dart';

class AboutPage extends StatelessWidget {
  const AboutPage({super.key});
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: const [
        PageHeader('Zero MT အကြောင်း',
            subtitle: 'Zero Myanmar Technology — မြန်မာလူမျိုးအတွက် အသံထုတ်စနစ်။'),
        SizedBox(height: 16),
        ZCard(
          child: Text(
            'Zero MT သည် Microsoft Edge TTS (my-MM-ThihaNeural, my-MM-NilarNeural) ကို အခြေခံ၍ '
            'မြန်မာစာသားကို သဘာဝအသံအဖြစ် ပြောင်းပေးသော web service ဖြစ်သည်။\n\n'
            'အဓိက အင်္ဂါရပ်များ:\n'
            '• စာသား → MP3 (အမြန်နှုန်း/အသံအနိမ့်အမြင့်/အတိုးအကျယ် ပြင်နိုင်သည်)\n'
            '• SRT → Voice-over WAV (cue များ အလိုအလျောက် ပေါင်းစပ်ပေးသည်)\n'
            '• REST API — ကိုယ်ပိုင် app များနှင့် ချိတ်ဆက်နိုင်သည်\n'
            '• စာလုံး/ဖိုင်ကန့်သတ်ချက်များဖြင့် လုံခြုံအောင် ဆောင်ရွက်ထားသည်\n\n'
            'အခမဲ့ဖြစ်ပြီး စဉ်ဆက်မပြတ် တိုးတက်အောင် ပြုပြင်နေပါသည်။',
            style: TextStyle(color: ZColors.text, height: 1.7),
          ),
        ),
      ],
    );
  }
}
