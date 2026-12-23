import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import Animated, {
  Easing,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ApiError, passwordChecks, type SignupRole } from '@eschool/shared';

import { ArrowRight, PrimaryButton, tap } from '@/components/auth/Buttons';
import { CountryField } from '@/components/auth/CountryPicker';
import { Backdrop, SHEET_OVERLAP } from '@/components/auth/Hero';
import { RevealButton, TextField } from '@/components/auth/TextField';
import { font, palette, radii, type } from '@/constants/theme';
import { useSession } from '@/lib/session';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HERO_BODY = 190;

const STEPS = [
  { title: 'Who’s joining?', sub: 'Pick the one that fits you best.' },
  { title: 'Nice to meet you.', sub: 'Tell us your name and email.' },
  { title: 'Almost there.', sub: 'Choose your country and a password.' },
] as const;

const ROLES: { value: SignupRole; title: string; text: string; icon: (c: string) => React.ReactNode }[] = [
  {
    value: 'student',
    title: 'Learner',
    text: 'Take courses, join live classes and track my progress.',
    icon: (c) => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M22 10 12 5 2 10l10 5 10-5z" />
        <Path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" />
      </Svg>
    ),
  },
  {
    value: 'teacher',
    title: 'Teacher',
    text: 'Teach classes, manage learners and share lessons.',
    icon: (c) => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <Rect x={3} y={4} width={18} height={12} rx={2} />
        <Path d="M12 16v4M8 20h8M7 9h6M7 12h4" />
      </Svg>
    ),
  },
  {
    value: 'parent',
    title: 'Parent',
    text: 'Follow my child’s progress and stay in touch with teachers.',
    icon: (c) => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <Circle cx={9} cy={7} r={4} />
        <Path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </Svg>
    ),
  },
];

type Errors = Partial<Record<'role' | 'firstname' | 'lastname' | 'email' | 'country' | 'password' | 'confirm' | 'form', string>>;

export default function Register() {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { register } = useSession();

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [role, setRole] = useState<SignupRole | null>(null);
  const [firstname, setFirst] = useState('');
  const [lastname, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const lastRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const clear = (k: keyof Errors) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined, form: undefined }));

  const go = useCallback((to: number) => {
    setDir(to > step ? 1 : -1);
    setErrors({});
    setStep(to);
  }, [step]);

  const back = useCallback(() => {
    if (step === 0) router.back();
    else go(step - 1);
  }, [step, go]);

  // Android back button goes to the previous step first
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step === 0) return false;
        go(step - 1);
        return true;
      });
      return () => sub.remove();
    }, [step, go]),
  );

  function check(s: number): Errors {
    const e: Errors = {};
    if (s === 0 && !role) e.role = 'Choose one to continue.';
    if (s === 1) {
      if (!firstname.trim()) e.firstname = 'Enter your first name.';
      if (!lastname.trim()) e.lastname = 'Enter your last name.';
      if (!email.trim()) e.email = 'Enter your email address.';
      else if (!EMAIL_RE.test(email.trim())) e.email = 'That email doesn’t look right. Check for typos.';
    }
    if (s === 2) {
      if (!country) e.country = 'Choose your country.';
      if (!passwordChecks(password).every((c) => c.ok)) e.password = 'Your password needs everything in the list below.';
      if (!confirm) e.confirm = 'Type your password again.';
      else if (confirm !== password) e.confirm = 'The two passwords don’t match.';
    }
    return e;
  }

  async function next() {
    const e = check(step);
    setErrors(e);
    if (Object.keys(e).length) {
      tap('error');
      return;
    }
    if (step < 2) return go(step + 1);

    setBusy(true);
    try {
      await register({
        firstname: firstname.trim(),
        lastname: lastname.trim(),
        email: email.trim(),
        password,
        confirm_password: confirm,
        role: role!,
        country,
      });
      tap('success');
    } catch (err) {
      tap('error');
      setBusy(false);
      const msg = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';
      // send people back to the step where they can fix it
      if (err instanceof ApiError && err.status === 409) {
        setDir(-1);
        setStep(1);
        setErrors({ email: msg });
      } else if (/password/i.test(msg) && /match/i.test(msg)) setErrors({ confirm: msg });
      else if (/password/i.test(msg)) setErrors({ password: msg });
      else if (/email/i.test(msg)) {
        setDir(-1);
        setStep(1);
        setErrors({ email: msg });
      } else setErrors({ form: msg });
    }
  }

  const entering = reduce
    ? undefined
    : (dir === 1 ? FadeInRight : FadeInLeft).duration(320).easing(Easing.bezier(0.22, 1, 0.36, 1).factory());
  const exiting = reduce ? undefined : FadeOut.duration(120);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} alwaysBounceVertical={false}>
          {/* hero: back, progress, the step's question */}
          <View style={{ height: insets.top + HERO_BODY }}>
            <Backdrop />
            <View style={[styles.topRow, { top: insets.top + 10 }]}>
              <Pressable
                onPress={() => {
                  tap('light');
                  back();
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={step === 0 ? 'Back to sign in' : 'Previous step'}
                style={({ pressed }) => [styles.backBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.24)' }]}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M15 18l-6-6 6-6" />
                </Svg>
              </Pressable>
              <Text style={styles.stepText} accessibilityLabel={`Step ${step + 1} of 3`}>
                Step {step + 1} of 3
              </Text>
            </View>
            <Progress step={step} top={insets.top + 64} />
            <View style={[styles.heroText, { bottom: SHEET_OVERLAP + 22 }]}>
              <Animated.Text key={`t${step}`} entering={entering} style={styles.heroTitle} accessibilityRole="header">
                {STEPS[step].title}
              </Animated.Text>
              <Animated.Text key={`s${step}`} entering={entering} style={styles.heroSub}>
                {STEPS[step].sub}
              </Animated.Text>
            </View>
          </View>

          <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
            {errors.form ? (
              <View style={styles.banner} accessibilityRole="alert">
                <Text style={styles.bannerText}>{errors.form}</Text>
              </View>
            ) : null}

            <Animated.View key={step} entering={entering} exiting={exiting}>
              {step === 0 && (
                <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
                  {ROLES.map((r) => (
                    <RoleOption
                      key={r.value}
                      title={r.title}
                      text={r.text}
                      icon={r.icon}
                      selected={role === r.value}
                      onPress={() => {
                        tap('select');
                        setRole(r.value);
                        clear('role');
                      }}
                    />
                  ))}
                  {errors.role ? <Text style={styles.errorText}>{errors.role}</Text> : null}
                </View>
              )}

              {step === 1 && (
                <>
                  <View style={styles.nameRow}>
                    <View style={{ flex: 1 }}>
                      <TextField
                        label="First name"
                        value={firstname}
                        onChangeText={(v) => {
                          setFirst(v);
                          clear('firstname');
                        }}
                        error={errors.firstname}
                        autoComplete="given-name"
                        textContentType="givenName"
                        autoCapitalize="words"
                        maxLength={80}
                        returnKeyType="next"
                        submitBehavior="submit"
                        onSubmitEditing={() => lastRef.current?.focus()}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TextField
                        ref={lastRef}
                        label="Last name"
                        value={lastname}
                        onChangeText={(v) => {
                          setLast(v);
                          clear('lastname');
                        }}
                        error={errors.lastname}
                        autoComplete="family-name"
                        textContentType="familyName"
                        autoCapitalize="words"
                        maxLength={80}
                        returnKeyType="next"
                        submitBehavior="submit"
                        onSubmitEditing={() => emailRef.current?.focus()}
                      />
                    </View>
                  </View>
                  <TextField
                    ref={emailRef}
                    label="Email address"
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      clear('email');
                    }}
                    error={errors.email}
                    hint="You’ll use it to sign in."
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    onSubmitEditing={next}
                  />
                </>
              )}

              {step === 2 && (
                <>
                  <CountryField
                    value={country}
                    onChange={(c) => {
                      setCountry(c);
                      clear('country');
                    }}
                    error={errors.country}
                  />
                  <TextField
                    label="Password"
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      clear('password');
                    }}
                    error={errors.password}
                    secureTextEntry={!shown}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    maxLength={128}
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => confirmRef.current?.focus()}
                    right={<RevealButton shown={shown} onPress={() => setShown((v) => !v)} />}
                  />
                  <Strength password={password} />
                  <TextField
                    ref={confirmRef}
                    label="Confirm password"
                    value={confirm}
                    onChangeText={(v) => {
                      setConfirm(v);
                      clear('confirm');
                    }}
                    error={errors.confirm}
                    success={confirm && confirm === password ? 'Passwords match.' : undefined}
                    secureTextEntry={!shown}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    maxLength={128}
                    returnKeyType="done"
                    onSubmitEditing={next}
                  />
                  <Text style={styles.terms}>
                    By creating an account you agree to Eschool’s <Text style={styles.termsStrong}>Terms</Text> and{' '}
                    <Text style={styles.termsStrong}>Privacy Policy</Text>.
                  </Text>
                </>
              )}
            </Animated.View>

            <View style={{ flex: 1, minHeight: 28 }} />

            <PrimaryButton
              title={step < 2 ? 'Continue' : 'Create account'}
              busyTitle="Creating your account…"
              busy={busy}
              onPress={next}
              icon={step < 2 ? <ArrowRight /> : undefined}
            />
            {step === 0 ? (
              <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="link" style={styles.haveAccount}>
                <Text style={type.small}>
                  Already have an account? <Text style={styles.termsLink}>Sign in</Text>
                </Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Three segments that fill as you move through the steps. */
function Progress({ step, top }: { step: number; top: number }) {
  return (
    <View style={[styles.progress, { top }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2].map((i) => (
        <Segment key={i} on={i <= step} />
      ))}
    </View>
  );
}

function Segment({ on }: { on: boolean }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.set(withTiming(on ? 1 : 0, { duration: reduce ? 0 : 420, easing: Easing.bezier(0.22, 1, 0.36, 1) }));
  }, [on, fill, reduce]);
  const style = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View style={styles.segment}>
      <Animated.View style={[styles.segmentFill, style]} />
    </View>
  );
}

function RoleOption({
  title,
  text,
  icon,
  selected,
  onPress,
}: {
  title: string;
  text: string;
  icon: (color: string) => React.ReactNode;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${text}`}
      style={({ pressed }) => [styles.role, selected && styles.roleOn, pressed && !selected && { backgroundColor: '#FBFAF7' }]}
    >
      <View style={[styles.roleIcon, selected && { backgroundColor: palette.blue }]}>{icon(selected ? '#fff' : palette.blue)}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.roleTitle}>{title}</Text>
        <Text style={styles.roleText}>{text}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
    </Pressable>
  );
}

/** Strength bar + the four rules, each turning green as soon as it's met. */
function Strength({ password }: { password: string }) {
  const checks = passwordChecks(password);
  const score = checks.filter((c) => c.ok).length;
  const label = !password ? ' ' : ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score];
  const color = [palette.danger, palette.danger, palette.amber, palette.blue, palette.teal][score];
  return (
    <View style={styles.strength}>
      <View style={styles.bars}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.bar, password && i < score && { backgroundColor: color }]} />
        ))}
        <Text style={[styles.strengthLabel, { color: password ? color : palette.inkFaint }]}>{label}</Text>
      </View>
      <View style={styles.rules}>
        {checks.map((c) => (
          <View key={c.label} style={styles.rule} accessible accessibilityLabel={`${c.label}: ${c.ok ? 'done' : 'not yet'}`}>
            <View style={[styles.ruleDot, c.ok && { backgroundColor: palette.teal, borderColor: palette.teal }]}>
              {c.ok ? (
                <Svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M4 12.5 9.5 18 20 6" />
                </Svg>
              ) : null}
            </View>
            <Text style={[styles.ruleText, c.ok && { color: palette.ink }]}>{c.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.blue },
  topRow: { position: 'absolute', left: 16, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontFamily: font.textSemi, fontSize: 13, letterSpacing: 0.3, color: palette.onBlueSoft },
  progress: { position: 'absolute', left: 24, right: 24, flexDirection: 'row', gap: 6 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  segmentFill: { height: 4, borderRadius: 2, backgroundColor: '#fff' },
  heroText: { position: 'absolute', left: 24, right: 24 },
  heroTitle: { ...type.title, fontSize: 32, lineHeight: 36, color: palette.onBlue },
  heroSub: { fontFamily: font.textMedium, fontSize: 15.5, lineHeight: 22, color: palette.onBlueSoft, marginTop: 6 },
  sheet: {
    flex: 1,
    marginTop: -SHEET_OVERLAP,
    backgroundColor: palette.paper,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: 24,
    paddingTop: 28,
  },
  banner: { backgroundColor: palette.dangerSoft, borderRadius: radii.field, padding: 14, marginBottom: 16 },
  bannerText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  errorText: { fontFamily: font.textMedium, fontSize: 13, color: palette.danger, paddingHorizontal: 2 },
  nameRow: { flexDirection: 'row', gap: 12 },
  role: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 18,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    boxShadow: '0px 1px 2px rgba(13, 23, 48, 0.04)',
  },
  roleOn: {
    borderColor: palette.blue,
    borderWidth: 1.5,
    padding: 15.5,
    backgroundColor: '#F6F9FF',
    boxShadow: '0px 0px 0px 4px rgba(37, 99, 235, 0.12)',
  },
  roleIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  roleTitle: { fontFamily: font.textBold, fontSize: 16.5, color: palette.ink, marginBottom: 2 },
  roleText: { fontFamily: font.text, fontSize: 13.5, lineHeight: 19, color: palette.inkMuted },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: palette.blue },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: palette.blue },
  strength: { marginTop: -2, marginBottom: 16 },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 12 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: palette.line },
  strengthLabel: { width: 64, textAlign: 'right', fontFamily: font.textBold, fontSize: 12.5 },
  rules: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  rule: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: palette.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleText: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted },
  terms: { ...type.small, marginTop: 4 },
  termsLink: { fontFamily: font.textBold, color: palette.blue },
  termsStrong: { fontFamily: font.textSemi, color: palette.inkSoft },
  haveAccount: { alignSelf: 'center', paddingVertical: 16 },
});
