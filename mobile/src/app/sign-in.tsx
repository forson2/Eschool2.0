import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { Checkbox, PrimaryButton, SecondaryButton, tap } from '@/components/auth/Buttons';
import { Backdrop, Constellation, heroHeight, SHEET_OVERLAP } from '@/components/auth/Hero';
import { FieldLink, RevealButton, TextField } from '@/components/auth/TextField';
import { useEntrance } from '@/components/auth/useEntrance';
import { useShake } from '@/components/motion';
import { Wordmark } from '@/components/brand/Logo';
import { brandBlue, font, palette, radii, type } from '@/constants/theme';
import { useSession } from '@/lib/session';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { signIn, signInWithGoogle } = useSession();
  const [gBusy, setGBusy] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [keep, setKeep] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  const art = useEntrance(0, 10);
  const head = useEntrance(1);
  const form = useEntrance(2);
  const actions = useEntrance(3);
  const footer = useEntrance(4);
  const wrong = useShake();

  async function submit() {
    const e = email.trim();
    const next: typeof errors = {};
    if (!e) next.email = 'Enter the email you signed up with.';
    else if (!EMAIL_RE.test(e)) next.email = 'That email doesn’t look right. Check for typos.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    if (next.email || next.password) {
      tap('error');
      wrong.shake();
      return;
    }
    setBusy(true);
    try {
      await signIn(e, password, keep);
      tap('success');
      // the root layout moves to the app by itself once signed in
    } catch (err) {
      tap('error');
      wrong.shake();
      setErrors({ password: err instanceof ApiError ? err.message : 'Something went wrong. Please try again.' });
      setBusy(false);
    }
  }

  async function google() {
    tap('light');
    setGBusy(true);
    setErrors({});
    try {
      await signInWithGoogle();
    } catch (e) {
      setErrors({ password: e instanceof Error ? e.message : 'Google sign-in failed. Please try again.' });
      wrong.shake();
    }
    setGBusy(false);
  }

  function forgot() {
    tap('light');
    router.push({ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} });
  }

  const hero = heroHeight(insets.top);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
        >
          <View style={{ height: hero }}>
            <Backdrop />
            <Wordmark size={24} style={{ position: 'absolute', left: 24, top: insets.top + 16 }} />
            <Animated.View style={[styles.art, { top: insets.top + 16 }, art]}>
              <Constellation />
            </Animated.View>
            <Animated.View style={[styles.heroText, { bottom: SHEET_OVERLAP + 26 }, head]}>
              <Text style={styles.heroTitle} accessibilityRole="header">
                Welcome <Text style={styles.heroItalic}>back.</Text>
              </Text>
              <Text style={styles.heroSub}>Sign in to pick up where you left off.</Text>
            </Animated.View>
          </View>

          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <Animated.View style={form}>
              <Animated.View style={wrong.style}>
              <TextField
                label="Email address"
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (errors.email) setErrors((x) => ({ ...x, email: undefined }));
                }}
                error={errors.email}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                keyboardType="email-address"
                textContentType="username"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <TextField
                ref={passwordRef}
                label="Password"
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  if (errors.password) setErrors((x) => ({ ...x, password: undefined }));
                }}
                error={errors.password}
                secureTextEntry={!shown}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={submit}
                right={
                  <>
                    <RevealButton shown={shown} onPress={() => setShown((v) => !v)} />
                    <FieldLink label="Forgot?" onPress={forgot} />
                  </>
                }
              />
              </Animated.View>
            </Animated.View>

            <Animated.View style={actions}>
              <Checkbox checked={keep} onChange={setKeep} label="Keep me signed in" />
              <PrimaryButton title="Sign in" busyTitle="Signing in…" busy={busy} onPress={submit} style={{ marginTop: 18 }} />
              <SecondaryButton testID="google-signin" title={gBusy ? 'Opening Google…' : 'Continue with Google'} onPress={google} style={{ marginTop: 12 }} />
            </Animated.View>

            <View style={{ flex: 1, minHeight: 32 }} />

            <Animated.View style={footer}>
              <View style={styles.newRow}>
                <View style={styles.rule} />
                <Text style={styles.newText}>New to Eschool?</Text>
                <View style={styles.rule} />
              </View>
              <SecondaryButton title="Create an account" onPress={() => router.push('/register')} />
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brandBlue },
  art: { position: 'absolute', right: 10 },
  heroText: { position: 'absolute', left: 24, right: 24 },
  heroTitle: { ...type.hero, color: palette.onBlue },
  heroItalic: { fontFamily: 'Nunito_800ExtraBold_Italic' },
  heroSub: { fontFamily: font.textMedium, fontSize: 16, lineHeight: 22, color: palette.onBlueSoft, marginTop: 8 },
  sheet: {
    flex: 1,
    marginTop: -SHEET_OVERLAP,
    backgroundColor: palette.paper,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.lineStrong },
  newText: { ...type.small },
});
