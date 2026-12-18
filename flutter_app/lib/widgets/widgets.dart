import 'package:flutter/material.dart';
import '../theme.dart';

class ZCard extends StatelessWidget {
  const ZCard({super.key, this.padding = const EdgeInsets.all(18), required this.child});
  final EdgeInsetsGeometry padding;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: padding,
      decoration: BoxDecoration(
        color: ZColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: ZColors.border),
      ),
      child: child,
    );
  }
}

class ZStatus extends StatelessWidget {
  const ZStatus.ok(String text, {super.key})
      : text = text,
        kind = _Kind.ok,
        show = true;
  const ZStatus.err(String text, {super.key})
      : text = text,
        kind = _Kind.err,
        show = true;
  const ZStatus.hidden({super.key})
      : text = '',
        kind = _Kind.info,
        show = false;

  final bool show;
  final String text;
  final _Kind kind;

  @override
  Widget build(BuildContext context) {
    if (!show) return const SizedBox.shrink();
    final color = switch (kind) {
      _Kind.ok => ZColors.brand3,
      _Kind.err => ZColors.error,
      _Kind.info => ZColors.brand1,
    };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withValues(alpha: 0.5)),
      ),
      child: Text(text, style: TextStyle(color: color, height: 1.4)),
    );
  }
}

enum _Kind { ok, err, info }

class ZSliderRow extends StatelessWidget {
  const ZSliderRow({
    super.key,
    required this.label,
    required this.value,
    required this.min,
    required this.max,
    required this.unit,
    required this.onChanged,
  });

  final String label;
  final int value;
  final int min;
  final int max;
  final String unit;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(width: 74, child: Text(label, style: const TextStyle(color: ZColors.muted))),
        Expanded(
          child: SliderTheme(
            data: SliderTheme.of(context).copyWith(
              activeTrackColor: ZColors.brand2,
              thumbColor: ZColors.brand1,
            ),
            child: Slider(
              min: min.toDouble(),
              max: max.toDouble(),
              divisions: (max - min) ~/ 5,
              value: value.toDouble(),
              onChanged: (v) => onChanged(v.round()),
            ),
          ),
        ),
        SizedBox(
          width: 76,
          child: Text(
            (value > 0 ? '+' : '') + value.toString() + unit,
            textAlign: TextAlign.end,
            style: monoStyle().copyWith(color: ZColors.brand4),
          ),
        ),
      ],
    );
  }
}

class PageHeader extends StatelessWidget {
  const PageHeader(this.title, {super.key, this.subtitle});
  final String title;
  final String? subtitle;
  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title,
            style: Theme.of(context)
                .textTheme
                .headlineLarge
                ?.copyWith(fontSize: 30, fontWeight: FontWeight.w700)),
        if (subtitle != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(subtitle!,
                style: const TextStyle(color: ZColors.muted, height: 1.5)),
          ),
      ],
    );
  }
}

class CenterMessage extends StatelessWidget {
  const CenterMessage(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Text(text, textAlign: TextAlign.center, style: const TextStyle(color: ZColors.muted, fontSize: 16)),
      ),
    );
  }
}
