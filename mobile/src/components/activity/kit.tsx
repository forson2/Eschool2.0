import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { tint } from '@/components/courses/parts';
import { Avatar } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { font, palette, radii, type } from '@/constants/theme';
import { getFriends, type Friend } from '@/lib/activities';
import { useSession } from '@/lib/session';
import { Tap, PopIn } from '@/components/motion';
import { bgc } from '@/lib/appearance';

/** A countdown that calls onEnd once at 0 (startTimer() on the page: it ticks from the clock, so it stays right). */
export function useCountdown(seconds: number, onEnd: () => void, running = true) {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    if (!running) return;
    const stop = Date.now() + seconds * 1000;
    let fired = false;
    const tick = () => {
      const l = Math.max(0, Math.round((stop - Date.now()) / 1000));
      setLeft(l);
      if (l <= 0 && !fired) {
        fired = true;
        clearInterval(h);
        end.current();
      }
    };
    const h = setInterval(tick, 250);
    tick();
    return () => clearInterval(h);
  }, [seconds, running]);
  return left;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The time left, with a bar that empties and turns red near the end. */
export function Clock({ left, total, color }: { left: number; total: number; color: string }) {
  const low = left <= Math.min(10, total / 4);
  return (
    <View style={styles.clock} accessible accessibilityRole="timer" accessibilityLabel={`${left} seconds left`}>
      <Text style={[styles.clockText, low && { color: palette.danger }]}>{mmss(left)}</Text>
      <View style={styles.clockTrack}>
        <View style={[styles.clockFill, { width: `${(left / total) * 100}%`, backgroundColor: low ? palette.danger : color }]} />
      </View>
    </View>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={[type.overline, { marginTop: 18, marginBottom: 8 }]}>{children}</Text>;
}

export function Lead({ children }: { children: ReactNode }) {
  return <Text style={styles.lead}>{children}</Text>;
}

/** A choice from a list, shown in a sheet (the page's <select>). */
export function Select<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void; label: string;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const cur = options.find((o) => o.value === value);
  return (
    <>
      <Pressable
        onPress={() => {
          tap('light');
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${cur?.label ?? ''}`}
        style={({ pressed }) => [styles.select, pressed && { backgroundColor: bgc('#FBFAF7') }]}
      >
        <Text style={styles.selectText} numberOfLines={1}>
          {cur?.label ?? 'Choose'}
        </Text>
        <Icon name="chevronRight" size={18} color={palette.inkMuted} stroke={2} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <PopIn from="bottom" style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]} onStartShouldSetResponder={() => true}>
            <Text style={[type.overline, { marginBottom: 8 }]}>{label}</Text>
            <FlatList
              data={options}
              keyExtractor={(o) => String(o.value)}
              initialScrollIndex={Math.max(0, options.findIndex((o) => o.value === value))}
              getItemLayout={(_, i) => ({ length: 54, offset: 54 * i, index: i })}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    tap('select');
                    onChange(item.value);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: item.value === value }}
                  style={({ pressed }) => [styles.option, pressed && { backgroundColor: palette.blueSoft }]}
                >
                  <Text style={[styles.optionText, item.value === value && { color: palette.blue }]} numberOfLines={1}>
                    {item.label}
                    {item.hint ? <Text style={styles.optionHint}>{`  ${item.hint}`}</Text> : null}
                  </Text>
                  {item.value === value ? <Icon name="check" size={18} color={palette.blue} stroke={2.4} /> : null}
                </Pressable>
              )}
            />
          </PopIn>
        </Pressable>
      </Modal>
    </>
  );
}

export function TextBox({ value, onChange, placeholder, short, maxLength, autoFocus }: {
  value: string; onChange: (t: string) => void; placeholder: string; short?: boolean; maxLength?: number; autoFocus?: boolean;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={palette.inkFaint}
      multiline
      textAlignVertical="top"
      maxLength={maxLength}
      autoFocus={autoFocus}
      style={[styles.text, { minHeight: short ? 110 : 200 }]}
    />
  );
}

export type NoteTone = 'ok' | 'bad' | 'info';
export function Note({ text, tone = 'info' }: { text: string | null; tone?: NoteTone }) {
  if (!text) return null;
  const c = tone === 'ok' ? palette.teal : tone === 'bad' ? palette.danger : palette.blue;
  return (
    <Animated.View entering={FadeIn.duration(150)} style={[styles.note, { backgroundColor: tint(c, 0.1) }]} accessibilityLiveRegion="polite">
      <Icon name={tone === 'ok' ? 'checkCircle' : tone === 'bad' ? 'alert' : 'bulb'} size={17} color={c} stroke={2} />
      <Text style={[styles.noteText, { color: tone === 'ok' ? '#0B6E63' : tone === 'bad' ? palette.danger : palette.blueInk }]}>{text}</Text>
    </Animated.View>
  );
}

export function Btn({ title, onPress, tone = 'primary', icon, disabled, color = palette.blue, flex }: {
  title: string; onPress: () => void; tone?: 'primary' | 'outline'; icon?: IconName; disabled?: boolean; color?: string; flex?: boolean;
}) {
  const primary = tone === 'primary';
  return (
    <Tap
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.btn,
        primary ? { backgroundColor: color } : { backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
        flex && { flex: 1 },
        disabled && { opacity: 0.45 },
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={primary ? '#fff' : palette.ink} stroke={2.1} /> : null}
      <Text style={[styles.btnText, { color: primary ? '#fff' : palette.ink }]}>{title}</Text>
    </Tap>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>{children}</View>;
}

/** The subject over a topic or module name. */
export function TopicCard({ subject, title, color, big }: { subject: string; title: string; color: string; big?: boolean }) {
  return (
    <View style={[styles.topic, { borderColor: tint(color, 0.3), backgroundColor: tint(color, 0.07) }, big && { paddingVertical: 26 }]}>
      <Text style={[type.overline, { color }]}>{subject}</Text>
      <Text style={[styles.topicText, big && { fontSize: 26, lineHeight: 32 }]}>{title}</Text>
    </View>
  );
}

/** The learner's Eschool friends to send something to (messages arrive in their Messages). */
export function FriendPicker({ onPick, picked }: { onPick: (f: Friend) => void; picked?: number | null }) {
  const { api } = useSession();
  const [list, setList] = useState<Friend[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getFriends(api).then(setList).catch(() => setError('Could not load your friends.'));
  }, [api]);
  if (error) return <Note text={error} tone="bad" />;
  if (!list) return <ActivityIndicator color={palette.blue} style={{ marginVertical: 12 }} />;
  if (!list.length) {
    return (
      <Note text="No friends on Eschool yet. Find classmates in the Friends tab and tap Add friend. Once they accept, you can send them activities from here." />
    );
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {list.map((f) => (
        <Pressable
          key={f.id}
          onPress={() => {
            tap('select');
            onPick(f);
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: picked === f.id }}
          accessibilityLabel={`Send to ${f.name}`}
          style={[styles.friend, picked === f.id && { borderColor: palette.blue, backgroundColor: palette.blueSoft }]}
        >
          <Avatar url={f.avatar_url} initials={f.initials} id={f.id} size={28} />
          <Text style={styles.friendText}>{f.name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** "+2 EP for finishing Lucky Dip" (the page's act-ep-toast). */
export function EpToast({ ep, title, bottom }: { ep: number; title: string; bottom: number }) {
  if (!ep) return null;
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={[styles.toast, { bottom }]} accessibilityRole="alert">
      <Icon name="star" size={16} color="#FACC15" stroke={2.2} />
      <Text style={styles.toastText}>
        +{ep} EP for finishing {title}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clock: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 14 },
  clockText: { fontFamily: font.textBold, fontSize: 22, color: palette.ink, minWidth: 56, fontVariant: ['tabular-nums'] },
  clockTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: palette.line, overflow: 'hidden' },
  clockFill: { height: 8, borderRadius: 4 },
  lead: { ...type.body, fontSize: 15.5, lineHeight: 23 },
  select: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16, borderRadius: radii.field,
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong,
  },
  selectText: { flex: 1, fontFamily: font.textSemi, fontSize: 15.5, color: palette.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(13, 23, 48, 0.36)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '70%', backgroundColor: palette.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, padding: 20 },
  option: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: 12 },
  optionText: { flex: 1, fontFamily: font.textSemi, fontSize: 15.5, color: palette.ink },
  optionHint: { fontFamily: font.text, fontSize: 13, color: palette.inkFaint },
  text: {
    borderRadius: 16, borderWidth: 1, borderColor: palette.lineStrong, backgroundColor: palette.surface, padding: 14,
    fontFamily: font.text, fontSize: 16, lineHeight: 23, color: palette.ink,
  },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 12, marginTop: 12 },
  noteText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20 },
  btn: { height: 52, borderRadius: 16, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { fontFamily: font.textBold, fontSize: 15.5 },
  topic: { borderRadius: 16, borderWidth: 1.5, padding: 16, gap: 6 },
  topicText: { fontFamily: font.display, fontSize: 21, lineHeight: 27, color: palette.ink },
  friend: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 14, height: 40, borderRadius: 20,
    borderWidth: 1.5, borderColor: 'transparent', backgroundColor: palette.surface,
  },
  friendText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  toast: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 44,
    borderRadius: 22, backgroundColor: palette.blue,
  },
  toastText: { fontFamily: font.textSemi, fontSize: 14, color: '#fff' },
});
