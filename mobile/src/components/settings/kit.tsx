/**
 * The building blocks of the Settings screens: grouped lists on paper, switches and choices that move with
 * springs (no bounce), a bottom sheet for anything that needs a second look, and a small "Saved" toast.
 */
import { Children, Fragment, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { font, motion, palette, radii, type } from '@/constants/theme';
import { dragSpring, rubber, Tap } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

export const ROW_PRESSED = '#F2F0EA';

// ---------------------------------------------------------------- page

/** A Settings page: back button, serif title, then the content on paper. */
export function SettingsPage({ title, children, refreshing, onRefresh, footer, back = true }: {
  title: string;
  /** false on a tab screen (nothing to go back to) */
  back?: boolean;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Stays above the keyboard at the bottom (e.g. "Save changes"). */
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title={title} back={back} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: (footer ? 120 : 40) + insets.bottom + fabRoom }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={palette.blue} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
}

/** While a page loads, or when it couldn't. */
export function PageState({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (loading) {
    return (
      <View style={{ paddingVertical: 80, alignItems: 'center' }}>
        <ActivityIndicator color={palette.blue} />
      </View>
    );
  }
  return (
    <View style={{ paddingVertical: 60, alignItems: 'center', gap: 14 }}>
      <Icon name="alert" size={28} color={palette.inkMuted} />
      <Text style={[type.body, { textAlign: 'center' }]}>{error}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [styles.smallBtn, pressed && { opacity: 0.7 }]}>
        <Text style={styles.smallBtnText}>Try again</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- groups and rows

/** A titled group: rows on one white surface, split by hairlines. */
export function Group({ title, footer, children, style }: { title?: string; footer?: ReactNode; children: ReactNode; style?: object }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[{ marginTop: 26 }, style]}>
      {title ? <Text style={styles.groupTitle} accessibilityRole="header">{title}</Text> : null}
      <View style={styles.group}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? <View style={styles.hairline} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {typeof footer === 'string' ? <Text style={styles.groupFooter}>{footer}</Text> : footer}
    </View>
  );
}

/** A coloured tile holding a row's icon. */
export function Tile({ icon, color = palette.blue, size = 34 }: { icon: IconName; color?: string; size?: number }) {
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: color }]}>
      <Icon name={icon} size={size * 0.54} color="#fff" stroke={2} />
    </View>
  );
}

/** A row that opens something. */
export function NavRow({ icon, color, title, value, badge, onPress, danger, chevron = true, testID }: {
  icon?: IconName;
  color?: string;
  title: string;
  value?: string | null;
  badge?: number;
  onPress: () => void;
  danger?: boolean;
  chevron?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        tap('light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={[title, value, badge ? `${badge} waiting` : ''].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: ROW_PRESSED }]}
    >
      {icon ? <Tile icon={icon} color={danger ? palette.danger : color} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowTitle, danger && { color: palette.danger }]} numberOfLines={1}>{title}</Text>
        {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
      {chevron ? <Icon name="chevronRight" size={18} color={palette.inkFaint} stroke={2.2} /> : null}
    </Pressable>
  );
}

/** Text in a row with no action (e.g. "Eschool ID   ES-000042"). */
export function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.row, { minHeight: 52 }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.rowValue, { flex: 1, marginTop: 0, fontSize: 15 }]}>{label}</Text>
      <Text style={[styles.rowTitle, { flexShrink: 1, textAlign: 'right' }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------- switch

/** An on/off switch: the knob glides across on a spring and the track fills with blue. */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const reduce = useReducedMotion();
  const on = useDerivedValue(() => (reduce ? withTiming(value ? 1 : 0, { duration: motion.fadeMs }) : withSpring(value ? 1 : 0, motion.spring)), [value, reduce]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], ['#D9DCE4', palette.blue]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: on.value * 20 }] }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        tap('select');
        onChange(!value);
      }}
      style={disabled ? { opacity: 0.45 } : undefined}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Pressable>
  );
}

/** A row with a title, a line that explains it, and a switch. The whole row can be tapped. */
export function ToggleRow({ title, desc, value, onChange, disabled }: { title: string; desc?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        tap('select');
        onChange(!value);
      }}
      accessible={false}
      style={({ pressed }) => [styles.row, { alignItems: desc ? 'flex-start' : 'center' }, pressed && !disabled && { backgroundColor: ROW_PRESSED }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {desc ? <Text style={styles.rowDesc}>{desc}</Text> : null}
      </View>
      <View style={desc ? { paddingTop: 2 } : undefined}>
        <Toggle value={value} onChange={onChange} label={title} disabled={disabled} />
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------- choices

/** One of several choices: a ring that fills when picked. */
export function ChoiceRow({ title, desc, selected, onPress }: { title: string; desc?: string; selected: boolean; onPress: () => void }) {
  const reduce = useReducedMotion();
  const on = useDerivedValue(() => (reduce ? withTiming(selected ? 1 : 0, { duration: motion.fadeMs }) : withSpring(selected ? 1 : 0, motion.spring)), [selected, reduce]);
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: on.value }], opacity: on.value }));
  const ring = useAnimatedStyle(() => ({ borderColor: interpolateColor(on.value, [0, 1], [palette.lineStrong, palette.blue]) }));
  return (
    <Pressable
      onPress={() => {
        tap('select');
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      accessibilityLabel={title}
      accessibilityHint={desc}
      style={({ pressed }) => [styles.row, { alignItems: 'flex-start' }, pressed && { backgroundColor: ROW_PRESSED }]}
    >
      <Animated.View style={[styles.radio, ring]}>
        <Animated.View style={[styles.radioDot, dot]} />
      </Animated.View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, selected && { color: palette.blueInk }]}>{title}</Text>
        {desc ? <Text style={styles.rowDesc}>{desc}</Text> : null}
      </View>
    </Pressable>
  );
}

/** A pill that can be picked (several at once, or one). */
export function Pill({ label, selected, onPress, disabled }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Tap scaleTo={0.97}
      onPress={() => {
        tap('select');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      aria-checked={selected}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.pill, selected && styles.pillOn, disabled && !selected && { opacity: 0.4 }]}
    >
      {selected ? <Icon name="check" size={14} color="#fff" stroke={2.6} /> : null}
      <Text style={[styles.pillText, selected && { color: fgc('#fff') }]}>{label}</Text>
    </Tap>
  );
}

// ---------------------------------------------------------------- text field

/** A labelled field on a white card, with a counter and the server's message under it. */
export function FormField({ label, error, hint, max, value, ...props }: TextInputProps & { label: string; error?: string | null; hint?: string; max?: number; value: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={styles.fieldHead}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {max && focused ? <Text style={[styles.fieldCount, value.length > max && { color: palette.danger }]}>{value.length}/{max}</Text> : null}
      </View>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={palette.inkFaint}
        value={value}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        {...props}
        style={[styles.input, props.multiline && { minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }, focused && styles.inputFocused, !!error && styles.inputError]}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

// ---------------------------------------------------------------- bottom sheet

/** A sheet that slides up from the bottom over a dimmed screen. Tapping the dim area closes it. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const y = useSharedValue(600);
  useEffect(() => {
    if (visible) y.set(reduce ? withTiming(0, { duration: motion.fadeMs }) : withSpring(0, motion.spring));
    else y.set(600);
  }, [visible, reduce, y]);
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  // drag the top bar down to close: it follows your finger, a flick keeps its speed, and pulling up meets resistance
  const drag = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
        onPanResponderMove: (_, g) => y.set(g.dy >= 0 ? g.dy : -rubber(-g.dy, 24)),
        onPanResponderRelease: (_, g) => {
          const v = g.vy * 1000;
          if (g.dy > 120 || (g.dy > 20 && g.vy > 0.8)) {
            y.set(withSpring(900, { ...dragSpring(Math.max(v, 0)), overshootClamping: true }));
            onClose();
          } else y.set(withSpring(0, { ...dragSpring(v), overshootClamping: true }));
        },
        onPanResponderTerminate: () => y.set(withSpring(0, dragSpring(0))),
      }),
    [y, onClose],
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <Animated.View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }, sheet]} accessibilityViewIsModal>
          <View {...drag.panHandlers} style={styles.dragZone}>
            <View style={styles.grabber} />
            {title ? <Text style={styles.sheetTitle} accessibilityRole="header">{title}</Text> : null}
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type Ask = { title: string; message?: string; confirm: string; danger?: boolean; password?: boolean; typeWord?: string };
type Answer = { ok: boolean; password: string };

/**
 * "Are you sure?" as a sheet (it works the same on phones and on the web). With `password`, it asks for it
 * there, so the old site's "type your password before big changes" checks can be answered.
 */
export function useConfirm() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [password, setPassword] = useState('');
  const resolver = useRef<((a: Answer) => void) | null>(null);
  const finish = useCallback((ok: boolean, pw = '') => {
    resolver.current?.({ ok, password: pw });
    resolver.current = null;
    setAsk(null);
    setPassword('');
  }, []);
  const confirm = useCallback((a: Ask) => new Promise<Answer>((resolve) => {
    resolver.current = resolve;
    setPassword('');
    setAsk(a);
  }), []);
  const blocked = !!ask && ((ask.password && !password) || (ask.typeWord ? password.trim() !== ask.typeWord : false));
  const element = (
    <Sheet visible={!!ask} onClose={() => finish(false)} title={ask?.title}>
      {ask?.message ? <Text style={[type.body, { marginBottom: 18 }]}>{ask.message}</Text> : null}
      {ask?.password || ask?.typeWord ? (
        <FormField
          label={ask.typeWord ? `Type ${ask.typeWord} to confirm` : 'Your password'}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!ask.typeWord}
          autoCapitalize={ask.typeWord ? 'characters' : 'none'}
          autoComplete={ask.typeWord ? 'off' : 'current-password'}
          autoFocus
        />
      ) : null}
      <View style={{ gap: 10, marginTop: 4 }}>
        <Pressable
          onPress={() => {
            tap(ask?.danger ? 'error' : 'light');
            finish(true, password);
          }}
          disabled={blocked}
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked }}
          style={({ pressed }) => [styles.sheetBtn, { backgroundColor: ask?.danger ? palette.danger : palette.blue }, blocked && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.sheetBtnText}>{ask?.confirm}</Text>
        </Pressable>
        <Pressable onPress={() => finish(false)} accessibilityRole="button" style={({ pressed }) => [styles.sheetBtn, styles.sheetBtnQuiet, pressed && { backgroundColor: ROW_PRESSED }]}>
          <Text style={[styles.sheetBtnText, { color: palette.ink }]}>Cancel</Text>
        </Pressable>
      </View>
    </Sheet>
  );
  return { confirm, element };
}

// ---------------------------------------------------------------- toast

/** A short message that rises from the bottom and leaves by itself ("Saved", or what went wrong). */
export function useToast() {
  const [msg, setMsg] = useState<{ text: string; bad?: boolean; n: number } | null>(null);
  const show = useCallback((text: string, bad = false) => {
    tap(bad ? 'error' : 'success');
    setMsg((m) => ({ text, bad, n: (m?.n ?? 0) + 1 }));
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.bad ? 4200 : 2400);
    return () => clearTimeout(t);
  }, [msg]);
  const element = msg ? <ToastView key={msg.n} text={msg.text} bad={msg.bad} /> : null;
  return { show, element };
}

function ToastView({ text, bad }: { text: string; bad?: boolean }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const y = useSharedValue(reduce ? 0 : 40);
  const o = useSharedValue(0);
  useEffect(() => {
    y.set(withSpring(0, motion.spring));
    o.set(withTiming(1, { duration: motion.fadeMs }));
  }, [y, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.toast, { bottom: 24 + insets.bottom }, style]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Icon name={bad ? 'alert' : 'checkCircle'} size={18} color={bad ? '#FFB4AC' : '#7FE3D4'} />
      <Text style={styles.toastText}>{text}</Text>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- buttons

/** A small outlined button inside a row ("Sign out", "Copy"). */
export function SmallButton({ title, onPress, danger, busy, icon }: { title: string; onPress: () => void; danger?: boolean; busy?: boolean; icon?: IconName }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy }}
      hitSlop={6}
      style={({ pressed }) => [styles.smallBtn, danger && { borderColor: bgc('rgba(200,55,45,0.35)') }, pressed && { backgroundColor: danger ? palette.dangerSoft : palette.blueSoft }]}
    >
      {busy ? <ActivityIndicator size="small" color={danger ? palette.danger : palette.blue} /> : icon ? <Icon name={icon} size={15} color={danger ? palette.danger : palette.blue} /> : null}
      <Text style={[styles.smallBtnText, danger && { color: palette.danger }]}>{title}</Text>
    </Pressable>
  );
}

/** The bar that rises at the bottom while there are unsaved changes. */
export function SaveBar({ visible, busy, onSave, onDiscard }: { visible: boolean; busy: boolean; onSave: () => void; onDiscard: () => void }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const y = useDerivedValue(() => (reduce ? withTiming(visible ? 0 : 140, { duration: motion.fadeMs }) : withSpring(visible ? 0 : 140, motion.spring)), [visible, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[styles.saveBar, { paddingBottom: 14 + insets.bottom }, style]} pointerEvents={visible ? 'auto' : 'none'}>
      <Pressable onPress={onDiscard} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [{ paddingHorizontal: 8, paddingVertical: 10 }, pressed && { opacity: 0.6 }]}>
        <Text style={[styles.smallBtnText, { color: palette.onBlueSoft }]}>Discard</Text>
      </Pressable>
      <Pressable
        onPress={() => {
          tap('light');
          onSave();
        }}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Save changes"
        style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.9 }]}
      >
        {busy ? <ActivityIndicator size="small" color={palette.blue} /> : null}
        <Text style={styles.saveBtnText}>{busy ? 'Saving…' : 'Save changes'}</Text>
      </Pressable>
    </Animated.View>
  );
}

export const styles = StyleSheet.create({
  groupTitle: { ...type.overline, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: palette.surface, borderRadius: 20, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  groupFooter: { ...type.small, marginTop: 8, marginHorizontal: 4, lineHeight: 19 },
  hairline: { height: StyleSheet.hairlineWidth, backgroundColor: palette.lineStrong, marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 13, minHeight: 58 },
  rowTitle: { fontFamily: font.textSemi, fontSize: 15.5, lineHeight: 21, color: palette.ink },
  rowValue: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 18, color: palette.inkMuted, marginTop: 1 },
  rowDesc: { fontFamily: font.text, fontSize: 13.5, lineHeight: 19, color: palette.inkMuted, marginTop: 3 },
  tile: { alignItems: 'center', justifyContent: 'center' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: palette.danger, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.textBold, fontSize: 12, color: '#fff' },
  track: { width: 50, height: 30, borderRadius: 15, padding: 3 },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', boxShadow: '0px 2px 5px rgba(13,23,48,0.25)' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: palette.blue },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: radii.pill,
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong,
  },
  pillOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  pillText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  fieldHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7, marginHorizontal: 2 },
  fieldLabel: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft },
  fieldCount: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkFaint },
  input: {
    minHeight: 52, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, backgroundColor: palette.surface,
    paddingHorizontal: 15, fontFamily: font.textMedium, fontSize: 16, color: palette.ink,
    outlineWidth: 0, // the blue focus ring below replaces the browser's black one
  },
  inputFocused: { borderColor: palette.blue, boxShadow: `0px 0px 0px 4px ${palette.blueGlow}` },
  inputError: { borderColor: palette.danger },
  fieldError: { fontFamily: font.textMedium, fontSize: 13, color: palette.danger, marginTop: 6, marginHorizontal: 2 },
  fieldHint: { fontFamily: font.text, fontSize: 13, color: palette.inkMuted, marginTop: 6, marginHorizontal: 2, lineHeight: 18 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8, 14, 32, 0.45)' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: palette.paper,
    borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, paddingHorizontal: 22, paddingTop: 10,
  },
  // the grabber and title: the part you drag down to close (it reaches the sheet's edges so it's easy to catch)
  dragZone: { marginTop: -10, paddingTop: 10, marginHorizontal: -22, paddingHorizontal: 22 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: palette.lineStrong, marginBottom: 16 },
  sheetTitle: { ...type.title, fontSize: 22, lineHeight: 28, marginBottom: 10 },
  sheetBtn: { height: 54, borderRadius: radii.button, alignItems: 'center', justifyContent: 'center' },
  sheetBtnQuiet: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  sheetBtnText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  toast: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 9, maxWidth: '88%',
    backgroundColor: palette.ink, paddingHorizontal: 18, paddingVertical: 13, borderRadius: radii.pill,
    boxShadow: '0px 12px 30px -10px rgba(13,23,48,0.5)',
  },
  toastText: { fontFamily: font.textSemi, fontSize: 14.5, color: '#fff', flexShrink: 1 },
  smallBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radii.pill,
    borderWidth: 1, borderColor: 'rgba(37,99,235,0.35)', backgroundColor: palette.surface,
  },
  smallBtnText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  saveBar: {
    position: 'absolute', left: 12, right: 12, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: palette.ink, borderRadius: 22, paddingHorizontal: 14, paddingTop: 12, marginBottom: 10,
    boxShadow: '0px 16px 36px -12px rgba(13,23,48,0.55)',
  },
  saveBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: radii.pill, paddingHorizontal: 20, height: 44 },
  saveBtnText: { fontFamily: font.textBold, fontSize: 15, color: palette.blueInk },
});
