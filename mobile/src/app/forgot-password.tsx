import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, SecondaryButton, tap } from '@/components/auth/Buttons';
import { Backdrop, heroHeight, SHEET_OVERLAP } from '@/components/auth/Hero';
import { TextField } from '@/components/auth/TextField';
import { useEntrance } from '@/components/auth/useEntrance';
import { Icon } from '@/components/Icon';
import { brandBlue, font, palette, radii, type } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { useShake } from '@/components/motion';

/**
 * Forgot your password: the old site's /forgot-password, in the app. It sends the reset email the old way (the same
 * check, the same limits, a confirmed backup email works too) and says the same things. The link in the email opens
 * the website, where the new password is set.
 */
export default function ForgotPassword() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const head = useEntrance(0);
  const form = useEntrance(1, 24);
  const wrong = useShake();
  const fail = (msg: string) => {
    setError(msg);
    wrong.shake();
  };

  async function submit() {
    const e = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) {
      fail('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      // the old page's form, answered with its values (sent / error) instead of the page
      const r = await fetch(`${API_URL}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', 'X-Eschool-Context': '1' },
        body: new URLSearchParams({ email: e }).toString(),
      });
      const d = (await r.json().catch(() => ({}))) as { context?: { sent?: boolean; error?: string } };
      if (d.context?.sent) {
        tap('success');
        setSent(e);
      } else {
        fail(d.context?.error || 'Something went wrong. Please try again.');
      }
    } catch {
      fail('Couldn’t reach Eschool. Check your connection and try again.');
    }
    setBusy(false);
  }

  const hero = heroHeight(insets.top);
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} alwaysBounceVertical={false}>
          <View style={{ height: hero }}>
            <Backdrop />
            <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={[styles.back, { top: insets.top + 12 }]}>
              <Icon name="chevronLeft" size={22} color="#fff" stroke={2.2} />
            </Pressable>
            <Animated.View style={[styles.heroText, { bottom: SHEET_OVERLAP + 26 }, head]}>
              <Text style={styles.heroTitle} accessibilityRole="header">
                Forgot your <Text style={styles.heroItalic}>password?</Text>
              </Text>
              <Text style={styles.heroSub}>We’ll email you a link to choose a new one.</Text>
            </Animated.View>
          </View>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <Animated.View style={form}>
              <Animated.View style={wrong.style}>
              {sent ? (
                <View style={styles.done} accessibilityRole="alert">
                  <View style={styles.doneIcon}><Icon name="mail" size={24} color={palette.teal} /></View>
                  <Text style={styles.doneTitle}>Check your email</Text>
                  <Text style={styles.doneText}>
                    If an eSchool account uses <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{sent}</Text>, a reset link is on its way.
                  </Text>
                  <Text style={[styles.doneText, { fontSize: 13.5, color: palette.inkMuted }]}>
                    The link works for one hour and only once. Check your spam folder if it doesn’t arrive in a few minutes.
                  </Text>
                  <Pressable onPress={() => setSent('')} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.again}>Send it again</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <TextField
                    label="Email address"
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      if (error) setError(undefined);
                    }}
                    error={error}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="username"
                    returnKeyType="send"
                    onSubmitEditing={submit}
                  />
                  <PrimaryButton title="Send reset link" busyTitle="Sending…" busy={busy} onPress={submit} style={{ marginTop: 18 }} />
                </>
              )}
              </Animated.View>
            </Animated.View>
            <View style={{ flex: 1, minHeight: 32 }} />
            <SecondaryButton title="Back to sign in" onPress={() => router.back()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brandBlue },
  back: { position: 'absolute', left: 16, width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  heroText: { position: 'absolute', left: 24, right: 24 },
  heroTitle: { ...type.hero, color: palette.onBlue },
  heroItalic: { fontFamily: 'Nunito_800ExtraBold_Italic' },
  heroSub: { fontFamily: font.textMedium, fontSize: 16, lineHeight: 22, color: palette.onBlueSoft, marginTop: 8 },
  sheet: { flex: 1, marginTop: -SHEET_OVERLAP, backgroundColor: palette.paper, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, paddingHorizontal: 24, paddingTop: 30 },
  done: { alignItems: 'center', gap: 10, padding: 20, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  doneIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: palette.mint, alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  doneText: { ...type.body, fontSize: 15, textAlign: 'center' },
  again: { fontFamily: font.textBold, fontSize: 14.5, color: palette.blue, marginTop: 4 },
});
