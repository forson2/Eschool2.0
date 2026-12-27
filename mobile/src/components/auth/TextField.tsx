import { forwardRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming, Easing } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { font, palette, radii } from '@/constants/theme';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  /** Message under the field; turns the field red. */
  error?: string | null;
  /** Small helper text under the field when there's no error. */
  hint?: string;
  /** A short "all good" message under the field (teal, with a tick). */
  success?: string;
  /** Things inside the field on the right (show-password eye, "Forgot?"). */
  right?: ReactNode;
};

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * A text field whose label sits inside it and moves up when you type, so the label is never lost.
 * Focus shows a blue border with a soft ring; an error shows a red border and a message that says what to do.
 */
export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, error, hint, success, right, value, onFocus, onBlur, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const raised = focused || !!value;
  const progress = useDerivedValue(() => withTiming(raised ? 1 : 0, { duration: 180, easing: EASE }), [raised]);

  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -11 * progress.value }, { scale: 1 - 0.22 * progress.value }],
  }));

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.box,
          focused && styles.boxFocused,
          !!error && styles.boxError,
          focused && !!error && styles.boxErrorFocused,
        ]}
      >
        <View style={styles.inner}>
          <Animated.Text
            numberOfLines={1}
            style={[styles.label, labelStyle, raised && { color: error ? palette.danger : focused ? palette.blue : palette.inkMuted }]}
            importantForAccessibility="no"
            accessibilityElementsHidden
          >
            {label}
          </Animated.Text>
          <TextInput
            ref={ref}
            value={value}
            accessibilityLabel={label}
            accessibilityHint={error ?? hint}
            placeholderTextColor={palette.inkFaint}
            selectionColor={palette.blue}
            cursorColor={palette.blue}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={styles.input}
            {...props}
          />
        </View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {error ? (
        <View style={styles.msgRow} accessibilityLiveRegion="polite" accessibilityRole="alert">
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={palette.danger} strokeWidth={2.2} strokeLinecap="round">
            <Circle cx={12} cy={12} r={9} />
            <Path d="M12 7.5v5.5M12 16.5h.01" />
          </Svg>
          <Text style={[styles.msg, { color: palette.danger }]}>{error}</Text>
        </View>
      ) : success ? (
        <View style={styles.msgRow} accessibilityLiveRegion="polite">
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={palette.teal} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M4 12.5 9.5 18 20 6" />
          </Svg>
          <Text style={[styles.msg, { color: palette.teal }]}>{success}</Text>
        </View>
      ) : hint ? (
        <Text style={[styles.msg, styles.hint]}>{hint}</Text>
      ) : null}
    </View>
  );
});

/** The eye button inside password fields. */
export function RevealButton({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={shown ? 'Hide password' : 'Show password'}
      style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: palette.blueSoft }]}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={palette.inkMuted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
        <Circle cx={12} cy={12} r={3} />
        {shown ? <Path d="M3.5 3.5l17 17" /> : null}
      </Svg>
    </Pressable>
  );
}

/** A small text button inside a field ("Forgot?"). */
export function FieldLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  box: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderRadius: radii.field,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingLeft: 16,
    paddingRight: 8,
    boxShadow: '0px 1px 2px rgba(13, 23, 48, 0.04)',
  },
  boxFocused: {
    borderColor: palette.blue,
    borderWidth: 1.5,
    paddingLeft: 15.5,
    paddingRight: 7.5,
    boxShadow: '0px 0px 0px 4px rgba(37, 99, 235, 0.14)',
  },
  boxError: { borderColor: palette.danger, borderWidth: 1.5, paddingLeft: 15.5, paddingRight: 7.5 },
  boxErrorFocused: { boxShadow: '0px 0px 0px 4px rgba(200, 55, 45, 0.12)' },
  inner: { flex: 1, justifyContent: 'center', minHeight: 58 },
  label: {
    position: 'absolute',
    top: 19,
    left: 0,
    right: 0,
    lineHeight: 20,
    fontFamily: font.textMedium,
    fontSize: 16,
    color: palette.inkMuted,
    transformOrigin: 'left center',
  },
  input: {
    fontFamily: font.textMedium,
    fontSize: 16,
    color: palette.ink,
    paddingTop: 22,
    paddingBottom: 8,
    paddingHorizontal: 0,
    outlineStyle: 'none',
  } as object,
  right: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  link: { paddingHorizontal: 8, height: 40, justifyContent: 'center' },
  linkText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8, paddingHorizontal: 2 },
  msg: { flex: 1, fontFamily: font.textMedium, fontSize: 13, lineHeight: 18 },
  hint: { color: palette.inkMuted, marginTop: 8, paddingHorizontal: 2 },
});
