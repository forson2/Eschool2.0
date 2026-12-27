import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { tap } from '@/components/auth/Buttons';
import { fromFa, Icon } from '@/components/Icon';
import { font, motion, palette, isDark } from '@/constants/theme';
import { Tap } from '@/components/motion';
import { bgc, fgc } from '@/lib/appearance';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** A course's own colour, softened for backgrounds (the course files give strong colours like #7c3aed). */
export const tint = (hex: string, alpha: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(37, 99, 235, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

/** The course's subject icon on a tile of its colour. */
export function CourseGlyph({ icon, color, size = 52, solid }: { icon: string; color: string; size?: number; solid?: boolean }) {
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center',
        backgroundColor: solid ? color : tint(color, 0.12),
        borderWidth: solid ? 0 : 1, borderColor: tint(color, 0.18),
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon name={fromFa(icon)} size={size * 0.48} color={solid ? '#fff' : color} stroke={1.9} />
    </View>
  );
}

/** A ring that fills to `value` percent with a spring (a fade-free jump when reduce motion is on). */
export function ProgressRing({ value, size = 56, stroke = 5, color = palette.blue, track = palette.line, label, textColor = palette.ink }: {
  value: number; size?: number; stroke?: number; color?: string; track?: string; label?: string; textColor?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    const v = Math.max(0, Math.min(100, value)) / 100;
    p.set(reduce ? v : withSpring(v, motion.springSlow));
  }, [value, reduce, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.get()) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={`${Math.round(value)}% done`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} animatedProps={props} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={[styles.ringText, { fontSize: (label?.length ?? 0) > 4 ? size * 0.22 : size * 0.26, color: textColor }]}>{label ?? `${Math.round(value)}%`}</Text>
    </View>
  );
}

/** A choice chip (grades). */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Tap
      onPress={() => {
        tap('light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Tap>
  );
}

/** Tabs as words, the open one on a navy pill that glides across (the kit's tabs). */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; badge?: number }[]; onChange: (v: T) => void }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(idx);
  const w = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    x.set(reduce ? withTiming(idx, { duration: 1 }) : withSpring(idx, motion.spring));
  }, [idx, reduce, x]);
  const thumb = useAnimatedStyle(() => ({ width: w.get() / options.length - 4, transform: [{ translateX: (x.get() * w.get()) / options.length }] }));
  return (
    <View style={styles.seg} onLayout={(e) => w.set(e.nativeEvent.layout.width - 8)} accessibilityRole="tablist">
      <Animated.View style={[styles.segThumb, thumb]} />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              if (!on) tap('light');
              onChange(o.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={styles.segItem}
          >
            <Text style={[styles.segText, on && { color: fgc('#fff') }]}>{o.label}</Text>
            {o.badge ? (
              <View style={[styles.segBadge, on && { backgroundColor: palette.blue }]}>
                <Text style={[styles.segBadgeText, on && { color: fgc('#fff') }]}>{o.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** "29 lessons · 24 hrs"-style facts. */
export function Facts({ items, color = palette.inkMuted }: { items: (string | false | null | undefined)[]; color?: string }) {
  const list = items.filter(Boolean) as string[];
  return (
    <Text style={[styles.facts, { color }]} numberOfLines={1}>
      {list.join(' · ')}
    </Text>
  );
}

const styles = StyleSheet.create({
  ringText: { fontFamily: font.textBold, color: palette.ink, letterSpacing: -0.3 },
  chip: {
    height: 40, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: palette.lineStrong,
    backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center',
  },
  chipOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  chipText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  chipTextOn: { color: '#fff' },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 4, height: 52, marginHorizontal: -4 },
  segThumb: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 12, backgroundColor: isDark ? palette.blue : '#14193B' },
  segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  segText: { fontFamily: font.textSemi, fontSize: 14, color: palette.inkSoft },
  segBadge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: 'rgba(13, 23, 48, 0.08)', alignItems: 'center', justifyContent: 'center' },
  segBadgeText: { fontFamily: font.textBold, fontSize: 11, color: palette.inkSoft },
  facts: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20 },
});

/** A calm colour per subject area (instead of a different colour for every course), so the list reads as one. */
const TONES: [RegExp, { fg: string; bg: string; solid: string }][] = [
  [/social|religio|\bcre\b|geograph|history|business|community/i, { fg: fgc('#B86A12'), bg: bgc('#FCF1E3'), solid: '#B45309' }],
  [/math/i, { fg: fgc('#2F5FD0'), bg: bgc('#EAF0FD'), solid: '#4361EE' }],
  [/scien|ict|computer|tech|agric/i, { fg: fgc('#0F8A77'), bg: bgc('#E4F5F1'), solid: '#0F766E' }],
  [/language|english|kiswahili|french/i, { fg: fgc('#6A4FD0'), bg: bgc('#EFEBFC'), solid: '#6D3FC4' }],
  [/creative|art|music|sport/i, { fg: fgc('#C2417A'), bg: bgc('#FCEAF2'), solid: '#B4306B' }],
];
/** fg/bg: soft tints for text and tiles; solid: the kit's subject colour for a filled tile (the same on both screens). */
export const toneOf = (category: string) => TONES.find(([re]) => re.test(category))?.[1] ?? { fg: fgc('#4B5873'), bg: bgc('#EEF1F6'), solid: '#2B6E99' };
