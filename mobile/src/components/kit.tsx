/**
 * Pieces of the "Eschool learner app" design kit that aren't plain buttons: the progress thread (the cap's tassel,
 * amber dots joined by a line), small status tags and the three message boxes.
 */
import { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/Icon';
import { font, palette } from '@/constants/theme';
import { bgc, fgc } from '@/lib/appearance';

const EASE = Easing.bezier(0.32, 0.72, 0, 1);

function Diamond({ on, index, size, onDark, still }: { on: boolean; index: number; size: number; onDark: boolean; still: boolean }) {
  // the done steps light up one after another, a short stagger along the thread
  const lit = useSharedValue(still || !on ? 1 : 0);
  useEffect(() => {
    if (still || !on) return;
    lit.set(withDelay(80 + index * 45, withTiming(1, { duration: 260, easing: EASE })));
  }, [index, lit, on, still]);
  const anim = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * lit.get(), transform: [{ scale: 0.7 + 0.3 * lit.get() }] }));
  const idle = onDark ? 'rgba(255, 255, 255, 0.9)' : palette.inkFaint;
  return (
    <Animated.View
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        on ? { backgroundColor: palette.amber } : { borderWidth: 1.5, borderColor: idle, backgroundColor: onDark ? 'transparent' : palette.surface },
        anim,
      ]}
    />
  );
}

/** The progress thread: one dot per step, amber up to `done`. */
export function Thread({ total, done, onDark = false, size = 9, style }: { total: number; done: number; onDark?: boolean; size?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const n = Math.max(1, Math.min(total, 16));
  const d = Math.max(0, Math.min(n, Math.round((done / Math.max(total, 1)) * n)));
  const idleLine = onDark ? 'rgba(255, 255, 255, 0.55)' : palette.line;
  return (
    <View style={[styles.thread, style]} accessibilityLabel={`${done} of ${total} done`} accessible>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={[styles.step, i === n - 1 && { flex: 0 }]}>
          <Diamond on={i < d} index={i} size={size} onDark={onDark} still={!!reduce} />
          {i < n - 1 ? <View style={[styles.link, { backgroundColor: i < d - 1 ? palette.amber : idleLine }]} /> : null}
        </View>
      ))}
    </View>
  );
}

export type TagKind = 'good' | 'warn' | 'bad' | 'info' | 'muted';
const TAGS: Record<TagKind, { bg: string; fg: string }> = {
  good: { bg: palette.mint, fg: palette.teal },
  warn: { bg: palette.butter, fg: fgc('#7A4B00') },
  bad: { bg: palette.dangerSoft, fg: palette.danger },
  info: { bg: palette.blueSoft, fg: palette.blueDeep },
  muted: { bg: palette.fill, fg: palette.inkSoft },
};

/** A small status tag: On track, Behind, Not passed, From Mum, Locked. */
export function Tag({ label, kind = 'muted', testID }: { label: string; kind?: TagKind; testID?: string }) {
  const t = TAGS[kind];
  return (
    <View style={[styles.tag, { backgroundColor: t.bg }]} testID={testID}>
      <Text style={[styles.tagText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

type NoteKind = 'info' | 'warn' | 'bad';
const NOTES: Record<NoteKind, { bg: string; fg: string; icon: IconName }> = {
  info: { bg: palette.blueSoft, fg: palette.ink, icon: 'info' },
  warn: { bg: bgc('#FFF1D2'), fg: fgc('#7A4B00'), icon: 'alert' },
  bad: { bg: palette.dangerSoft, fg: palette.danger, icon: 'alertCircle' },
};

/** A message box: helpful information, needs attention, something went wrong. */
export function Note({ kind = 'info', text, icon, style }: { kind?: NoteKind; text: string; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const n = NOTES[kind];
  return (
    <View style={[styles.note, { backgroundColor: n.bg }, style]} accessibilityRole={kind === 'bad' ? 'alert' : undefined}>
      <Icon name={icon ?? n.icon} size={18} color={n.fg} />
      <Text style={[styles.noteText, { color: n.fg }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  thread: { flexDirection: 'row', alignItems: 'center' },
  step: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  link: { flex: 1, height: 2, marginHorizontal: 1 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontFamily: font.textSemi, fontSize: 12, lineHeight: 16 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12 },
  noteText: { flex: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20 },
});
