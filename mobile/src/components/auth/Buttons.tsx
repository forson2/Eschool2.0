import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, Easing } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { font, motion, palette, radii } from '@/constants/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Taps don't vibrate: buttons answer with the press animation alone. Set to true to bring the buzz back. */
const VIBRATE_ON_TAP = false;

export function tap(kind: 'light' | 'select' | 'success' | 'error' = 'light') {
  if (!VIBRATE_ON_TAP || Platform.OS === 'web') return;
  if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  else if (kind === 'select') Haptics.selectionAsync().catch(() => {});
  else Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
}

/** Scales down the moment a finger touches it (not on release), and settles back without bouncing. */
export function usePress(to: number = motion.pressScale) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return {
    style,
    onPressIn: () => {
      scale.set(withTiming(to, { duration: motion.pressMs, easing: Easing.out(Easing.quad) }));
    },
    onPressOut: () => {
      scale.set(withSpring(1, motion.spring));
    },
  };
}

type ButtonProps = {
  title: string;
  /** Text colour, for the white button on blue screens. */
  color?: string;
  onPress: () => void;
  busy?: boolean;
  busyTitle?: string;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function PrimaryButton({ title, onPress, busy, busyTitle, disabled, icon, style, color }: ButtonProps) {
  const press = usePress();
  const off = busy || disabled;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: off }}
      accessibilityLabel={busy && busyTitle ? busyTitle : title}
      disabled={off}
      onPress={() => {
        tap('light');
        onPress();
      }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[styles.primary, disabled && !busy && styles.disabled, press.style, style]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={color ?? palette.onBlue} size="small" /> : null}
        <Text style={[styles.primaryText, color ? { color } : null]}>{busy && busyTitle ? busyTitle : title}</Text>
        {!busy && icon ? icon : null}
      </View>
    </AnimatedPressable>
  );
}

export function SecondaryButton({ title, onPress, style, icon, testID }: Omit<ButtonProps, 'busy' | 'busyTitle'>) {
  const press = usePress();
  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => {
        tap('light');
        onPress();
      }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[styles.secondary, press.style, style]}
    >
      <View style={styles.row}>
        <Text style={styles.secondaryText}>{title}</Text>
        {icon}
      </View>
    </AnimatedPressable>
  );
}

export function ArrowRight({ color = palette.onBlue, size = 18 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 12h14M13 6l6 6-6 6" />
    </Svg>
  );
}

/** A square checkbox whose tick draws in. */
export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        tap('select');
        onChange(!checked);
      }}
      style={styles.checkRow}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? (
          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M4 12.5 9.5 18 20 6" />
          </Svg>
        ) : null}
      </View>
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  primary: {
    height: 56,
    borderRadius: radii.button,
    backgroundColor: palette.blue,
    justifyContent: 'center',
    paddingHorizontal: 20,
    boxShadow: '0px 10px 24px -12px rgba(37, 99, 235, 0.7), inset 0px 1px 0px rgba(255, 255, 255, 0.18)',
  },
  disabled: { backgroundColor: '#A9BCEB', boxShadow: 'none' },
  primaryText: { fontFamily: font.textBold, fontSize: 16, color: palette.onBlue, letterSpacing: 0.1 },
  secondary: {
    height: 56,
    borderRadius: radii.button,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.lineStrong,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  secondaryText: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', paddingVertical: 6 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: palette.lineStrong,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  checkLabel: { fontFamily: font.textMedium, fontSize: 15, color: palette.inkSoft },
});
