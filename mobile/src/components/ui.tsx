import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { colors, radius } from '@/constants/theme';

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: React.ReactNode }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && styles.inputFocused]}
        {...props}
      />
      {hint}
    </View>
  );
}

export function Button({
  title,
  onPress,
  busy,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  variant?: 'primary' | 'outline' | 'link';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        variant === 'primary' && styles.btn,
        variant === 'outline' && styles.btnOutline,
        variant === 'link' && styles.btnLink,
        pressed && { opacity: 0.85 },
        busy && { opacity: 0.7 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? '#fff' : colors.primary} />
      ) : (
        <Text
          style={[
            variant === 'primary' && styles.btnText,
            variant === 'outline' && styles.btnOutlineText,
            variant === 'link' && styles.btnLinkText,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'ok'; children: React.ReactNode }) {
  return (
    <View
      accessibilityRole="alert"
      style={[styles.alert, kind === 'ok' ? { backgroundColor: colors.successSoft } : { backgroundColor: colors.dangerSoft }]}
    >
      <Text style={{ color: kind === 'ok' ? colors.success : colors.danger }}>{children}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  field: { marginBottom: 16 },
  label: { marginBottom: 6, fontSize: 14, fontWeight: '500', color: colors.inkSoft },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
  },
  inputFocused: { borderColor: colors.primary },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  btnOutline: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    backgroundColor: colors.card,
  },
  btnOutlineText: { color: colors.ink, fontWeight: '600' },
  btnLink: { paddingVertical: 8, alignItems: 'center' },
  btnLinkText: { color: colors.primary, fontWeight: '600' },
  alert: { borderRadius: radius.md, padding: 12, marginBottom: 16 },
});
