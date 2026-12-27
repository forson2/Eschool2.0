import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { SlideInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { Tap } from '@/components/motion';
import { FormField, Pill, styles as kit } from '@/components/settings/kit';
import { font, isDark, palette, type } from '@/constants/theme';
import { addDays, longDay } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { LENGTHS, LESSON_MAX, LESSON_MIN, day, full, money, plural, tomorrow, type Eng, type Profile, type Session } from '@/lib/teacher';

/** Eschool keeps this share of each lesson and pays the rest on the 1st of the month (the server's default). */
export const ESCHOOL_SHARE = 0.15;

/**
 * The old teacher pages' forms, each as its own page (no pop-ups): answer a lesson request (accept with a fee, or decline with a reason), book a
 * paid lesson, report a lesson, add notes to a lesson, cancel one, and stop teaching a family. Each calls the old endpoint
 * and gives back the old page's message.
 */
export type Form =
  | { kind: 'accept'; eng: Eng }
  | { kind: 'decline'; eng: Eng }
  | { kind: 'book'; eng: Eng }
  | { kind: 'report'; s: Session; eng: Eng }
  | { kind: 'notes'; id: number; title: string }
  | { kind: 'cancel'; s: Session; eng: Eng }
  | { kind: 'end'; eng: Eng };

const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong. Please try again.');
const TIMES = ['08:00', '10:00', '14:00', '16:00', '17:00', '18:00', '19:00'];

export function TeacherForms({ form, profile, onClose, onDone }: { form: Form | null; profile?: Profile; onClose: () => void; onDone: (msg: string) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!form} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {form ? (
        // a whole page that slides in from the side, with Back: the form is never a pop-up over the screen
        <Animated.View entering={SlideInRight.duration(280)} style={[styles.page, { paddingTop: insets.top }]}>
          <View style={styles.head}>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => [styles.back, pressed && { backgroundColor: palette.blueSoft }]}>
              <Icon name="chevronLeft" size={24} color={palette.ink} stroke={2} />
            </Pressable>
            <Text style={styles.headTitle} accessibilityRole="header" numberOfLines={1}>
              {TITLES[form.kind](form)}
            </Text>
          </View>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Body key={JSON.stringify([form.kind, 'eng' in form ? form.eng.id : 0, 's' in form ? form.s.id : 0])} form={form} profile={profile} onDone={onDone} onClose={onClose} bottom={insets.bottom} />
          </KeyboardAvoidingView>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

const TITLES: Record<Form['kind'], (f: Form) => string> = {
  accept: () => 'Accept request',
  decline: () => 'Decline request',
  book: () => 'Book a lesson',
  report: () => 'Lesson notes',
  notes: () => 'Lesson notes',
  cancel: () => 'Cancel lesson',
  end: () => 'Stop teaching',
};

function Body({ form, profile, onDone, onClose, bottom }: { form: Form; profile?: Profile; onDone: (msg: string) => void; onClose: () => void; bottom: number }) {
  const { api } = useSession();
  const eng = 'eng' in form ? form.eng : null;
  const [rate, setRate] = useState(String(eng?.rate || profile?.rate || ''));
  const [minutes, setMinutes] = useState(eng?.session_minutes || profile?.session_minutes || 60);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(tomorrow());
  const [time, setTime] = useState('17:00');
  const [topic, setTopic] = useState('');
  const [homework, setHomework] = useState('');
  // things that can't be undone (decline, cancel, stop teaching) ask for a second tap instead of a pop-up
  const [armed, setArmed] = useState(false);
  const disarm = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (disarm.current) clearTimeout(disarm.current);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // the server's own message wins when it has one (it says what really happened, e.g. a lesson is marked taught by the call)
  const run = async (check: () => string | null, call: () => Promise<unknown>, msg: string) => {
    const bad = check();
    if (bad) {
      tap('error');
      setError(bad);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = (await call()) as { message?: unknown } | null;
      onDone(form.kind === 'report' && typeof r?.message === 'string' && r.message ? r.message : msg);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode = null;
  let action: { label: string; confirm?: string; keep?: string; danger?: boolean; go: () => void } | null = null;

  if (form.kind === 'accept') {
    const e = form.eng;
    body = (
      <>
        <Who eng={e} />
        <Facts eng={e} />
        <FormField label="Fee per lesson, KES" value={rate} onChangeText={(t) => setRate(t.replace(/[^\d]/g, '').slice(0, 6))} keyboardType="number-pad"
          hint={`From ${money(LESSON_MIN)} to ${money(LESSON_MAX)}.`} />
        <Text style={kit.fieldLabel}>Lesson length</Text>
        <View style={styles.pills}>
          {[...new Set([...LENGTHS, minutes])].sort((a, b) => a - b).map((m) => (
            <Pill key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </View>
        <Split fee={Number(rate) || 0} />
        <FormField label="Note to the family (optional)" value={note} onChangeText={setNote} max={400} multiline placeholder={`When you can start, what ${e.child.first_name} should bring…`} />
      </>
    );
    action = {
      label: `Accept and tell ${e.self_paid ? e.child.first_name : e.parent.name.split(' ')[0]}`,
      go: () => run(
        () => {
          const n = Number(rate);
          return !rate || !Number.isFinite(n) || n < LESSON_MIN || n > LESSON_MAX ? 'Set your fee per lesson, from KES 50 to 100,000.' : null;
        },
        () => api.old(`/api/tutoring/${e.id}/respond`, { method: 'POST', body: { action: 'accept', rate: Math.round(Number(rate)), session_minutes: minutes, note: note.trim() } }),
        `Accepted. ${e.parent.name} has been told and can now pay. ${e.child.first_name} becomes your learner once eSchool confirms the payment.`,
      ),
    };
  } else if (form.kind === 'decline') {
    const e = form.eng;
    body = (
      <>
        <Who eng={e} />
        <FormField label="Reason (optional)" value={note} onChangeText={setNote} max={400} multiline placeholder="e.g. My evenings are full this term. I hope you find someone soon."
          hint={`${e.self_paid ? e.child.first_name : e.parent.name.split(' ')[0]} will see this. Up to 400 characters.`} />
      </>
    );
    action = {
      label: 'Decline',
      confirm: 'Tap again to decline',
      keep: 'Keep the request',
      danger: true,
      go: () => run(() => null, () => api.old(`/api/tutoring/${e.id}/respond`, { method: 'POST', body: { action: 'decline', note: note.trim() } }),
        `Declined. ${e.parent.name} has been told.`),
    };
  } else if (form.kind === 'book') {
    const e = form.eng;
    const first = tomorrow();
    body = (
      <>
        <Text style={styles.lead}>{plural(e.sessions_left, 'paid lesson')} left to book for {e.child.name}.</Text>
        <Text style={kit.fieldLabel}>Date</Text>
        <View style={styles.pills}>
          {[0, 1, 2, 6].map((n) => {
            const d = addDays(first, n);
            return <Pill key={n} label={longDay(d, addDays(first, -1))} selected={date === d} onPress={() => setDate(d)} />;
          })}
        </View>
        <FormField label="Or type a date" value={date} onChangeText={(t) => setDate(t.replace(/[^\d-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
        <Text style={kit.fieldLabel}>Start time (East Africa Time)</Text>
        <View style={styles.pills}>
          {TIMES.map((t) => <Pill key={t} label={t} selected={time === t} onPress={() => setTime(t)} />)}
        </View>
        <FormField label="Or type a time" value={time} onChangeText={(t) => setTime(t.replace(/[^\d:]/g, '').slice(0, 5))} placeholder="HH:MM" keyboardType="numbers-and-punctuation" />
        <Text style={kit.fieldLabel}>Length</Text>
        <View style={styles.pills}>
          {LENGTHS.map((m) => <Pill key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />)}
        </View>
        <FormField label="Topic (optional)" value={topic} onChangeText={setTopic} max={160} placeholder="e.g. Simultaneous equations" hint="Up to 160 characters" />
        <Text style={styles.hint}>{e.child.first_name} is told straight away. You&apos;ll both join an Eschool call at lesson time; Eschool sees from the call that the lesson happened.</Text>
      </>
    );
    action = {
      label: 'Book lesson',
      go: () => {
        const at = `${date}T${time}:00+03:00`;
        const start = new Date(at);
        run(
          () => (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time) ? 'Choose the date and time.'
            : Number.isNaN(start.getTime()) || start.getTime() < Date.now() ? 'Choose a time in the future.' : null),
          () => api.old(`/api/tutoring/${e.id}/sessions`, { method: 'POST', body: { starts_at: at, minutes, topic: topic.trim() } }),
          `Lesson booked for ${full(start.toISOString())}. ${e.parent.name} and ${e.child.first_name} have been told.`,
        );
      },
    };
  } else if (form.kind === 'report') {
    const { s, eng: e } = form;
    body = (
      <>
        <Text style={styles.lead}>{e.child.name} · {e.subject} · {full(s.starts_at)}</Text>
        <Text style={styles.hint}>Eschool decides from the call whether the lesson was taught. Write what you covered so the family gets a report.</Text>
        <FormField label={`What you covered and how ${e.child.first_name} did`} value={note} onChangeText={setNote} max={1000} multiline
          placeholder="e.g. Covered factorising quadratics. Strong on the method, still mixing up signs." hint="The parent sees this report." />
        <FormField label="Homework (optional)" value={homework} onChangeText={setHomework} max={500} placeholder="e.g. Exercise 4B, questions 1-10" />
      </>
    );
    action = {
      label: 'Save and send to parent',
      go: () => run(
        () => (note.trim().length < 10 ? 'Write a short report for the parent (at least 10 characters).' : null),
        // "completed" only asks the server for its notes message: whether a lesson was taught comes from the call
        () => api.old(`/api/tutoring/sessions/${s.id}`, { method: 'PATCH', body: { status: 'completed', teacher_notes: note.trim(), homework: homework.trim() } }),
        'Saved. The parent has your report.',
      ),
    };
  } else if (form.kind === 'notes') {
    body = (
      <>
        <FormField label="What you covered (the learner and the family can read this)" value={note} onChangeText={setNote} max={1000} multiline placeholder="What you covered and how the learner did" />
        <FormField label="Homework (optional)" value={homework} onChangeText={setHomework} max={400} placeholder="e.g. Exercise 4B, questions 1 to 10" />
        <Text style={styles.hint}>Eschool already knows the lesson happened from the call. Just write what you covered.</Text>
      </>
    );
    action = {
      label: 'Save notes',
      go: () => run(() => (!note.trim() ? 'Write what you covered first.' : null),
        () => api.old(`/api/tutoring/sessions/${form.id}`, { method: 'PATCH', body: { teacher_notes: note, homework } }),
        'Lesson notes saved. The learner and the family can read them now.'),
    };
  } else if (form.kind === 'cancel') {
    body = <Text style={styles.lead}>It goes back to the family&apos;s paid lessons, so you can book it again for another day. Tell the parent in Messages why.</Text>;
    action = {
      label: 'Cancel lesson',
      confirm: 'Tap again to cancel',
      keep: 'Keep the lesson',
      danger: true,
      go: () => run(() => null, () => api.old(`/api/tutoring/sessions/${form.s.id}`, { method: 'PATCH', body: { status: 'cancelled' } }),
        "Lesson cancelled. It's back in the family's paid lessons to book again."),
    };
  } else if (form.kind === 'end') {
    const e = form.eng;
    const owed = e.sessions_left + e.sessions_booked;
    body = (
      <>
        <Who eng={e} />
        <Text style={styles.lead}>
          Booked lessons are cancelled and the parent is told why.
          {owed ? ` They have paid for ${plural(owed, 'lesson')} you haven't taught; eSchool support will refund those.` : ''}
        </Text>
        <FormField label="Reason (needed, the parent sees it)" value={note} onChangeText={setNote} max={300} multiline placeholder="e.g. I'm moving to a full-time job and can't keep the evening slots." />
      </>
    );
    action = {
      label: 'Stop teaching',
      confirm: 'Tap again to stop teaching',
      keep: 'Keep teaching',
      danger: true,
      go: () => run(() => (note.trim().length < 5 ? 'Tell the parent why, in a sentence.' : null),
        () => api.old(`/api/tutoring/${e.id}/teacher-end`, { method: 'POST', body: { reason: note.trim() } }),
        `Lessons with ${e.child.name} have ended. ${e.parent.name} has been told.`),
    };
  }

  const press = () => {
    if (!action) return;
    if (action.confirm && !armed) {
      // first tap: the button turns red and asks again; it settles back after a few seconds
      tap('light');
      setArmed(true);
      if (disarm.current) clearTimeout(disarm.current);
      disarm.current = setTimeout(() => setArmed(false), 4000);
      return;
    }
    if (disarm.current) clearTimeout(disarm.current);
    setArmed(false);
    action.go();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 8, paddingBottom: bottom + 32 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {body}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {action ? (
        <View style={{ gap: 12, marginTop: 8 }}>
          <Tap
            testID="form-go"
            onPress={press}
            disabled={busy}
            accessibilityRole="button"
            style={[styles.go, action.confirm && !armed ? { backgroundColor: palette.fill } : action.danger ? { backgroundColor: palette.dangerSoft } : { backgroundColor: palette.blue }, busy && { opacity: 0.85 }]}
          >
            <Text style={[styles.goText, action.confirm && !armed ? { color: palette.ink } : action.danger ? { color: palette.danger } : null]}>
              {busy ? 'Sending…' : armed && action.confirm ? action.confirm : action.label}
            </Text>
          </Tap>
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.textBtn} hitSlop={6}>
            <Text style={styles.textBtnText}>{action.keep ?? 'Cancel'}</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

/** Who is asking: the family's card at the top of a form. */
function Who({ eng: e }: { eng: Eng }) {
  const initials = (e.self_paid ? e.child.name : e.parent.name).split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <View style={styles.who}>
      <View style={styles.whoTop}>
        <View style={styles.initials}>
          <Text style={styles.initialsText}>{initials}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.whoName} numberOfLines={1}>
            {e.self_paid ? e.child.name : e.parent.name}
          </Text>
          <Text style={styles.whoMeta} numberOfLines={2}>
            {e.self_paid ? 'For themselves' : `For ${e.child.first_name}`} · {e.subject}
          </Text>
        </View>
      </View>
      {e.preferred_times ? <Text style={styles.whoTimes}>{e.preferred_times}</Text> : null}
    </View>
  );
}

/** What a lesson is worth to the teacher: the family's fee, Eschool's share and what's left. */
function Split({ fee }: { fee: number }) {
  const cut = Math.round(fee * ESCHOOL_SHARE);
  return (
    <View style={styles.split} testID="fee-split">
      <View style={styles.splitRow}>
        <Text style={styles.splitLabel}>The family pays</Text>
        <Text style={styles.splitValue}>{money(fee)}</Text>
      </View>
      <View style={styles.splitRow}>
        <Text style={styles.splitLabel}>Eschool&apos;s share, {Math.round(ESCHOOL_SHARE * 100)}%</Text>
        <Text style={styles.splitValue}>{money(cut)}</Text>
      </View>
      <View style={[styles.splitRow, styles.splitTotal]}>
        <Text style={styles.splitGetLabel}>You get for each lesson</Text>
        <Text style={styles.splitGet}>{money(fee - cut)}</Text>
      </View>
      <Text style={styles.splitNote}>Paid to your M-Pesa on the 1st, after the lesson is taught.</Text>
    </View>
  );
}

/** What the family asked for, as the old request card listed it. */
export function Facts({ eng: e }: { eng: Eng }) {
  const rows: [string, string][] = [
    ['Subject', e.subject],
    ['How', e.mode_label],
    ['How often', `${plural(e.sessions_per_week, 'lesson')} a week`],
    ['Times that suit them', e.preferred_times || '—'],
    ['Start', e.start_date ? day(e.start_date) : 'As soon as possible'],
  ];
  return (
    <View style={styles.facts}>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.fact}>
          <Text style={styles.factK}>{k}</Text>
          <Text style={styles.factV}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.paper },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 64, paddingHorizontal: 14 },
  back: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  headTitle: { ...type.h3, flex: 1 },
  go: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  goText: { fontFamily: font.textSemi, fontSize: 16, color: '#FFFFFF' },
  textBtn: { alignItems: 'center', justifyContent: 'center', height: 44 },
  textBtnText: { fontFamily: font.textSemi, fontSize: 16, color: palette.blueDeep },
  who: { padding: 16, borderRadius: 16, backgroundColor: palette.surface, marginBottom: 24, gap: 12 },
  whoTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  initials: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  whoName: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 24, color: palette.ink },
  whoMeta: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  whoTimes: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  split: { padding: 20, borderRadius: 16, backgroundColor: isDark ? '#232B52' : '#14193B', marginBottom: 24, gap: 12 },
  splitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  splitLabel: { fontFamily: font.text, fontSize: 14, color: '#C3CAEB' },
  splitValue: { fontFamily: font.textSemi, fontSize: 14, color: '#FFFFFF' },
  splitTotal: { borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.14)', paddingTop: 12 },
  splitGetLabel: { fontFamily: font.textSemi, fontSize: 16, color: '#FFFFFF', flexShrink: 1 },
  splitGet: { fontFamily: font.display, fontSize: 28, lineHeight: 32, color: '#F9B233' },
  splitNote: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: '#C3CAEB' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  lead: { fontFamily: font.text, fontSize: 16, lineHeight: 24, color: palette.inkSoft, marginBottom: 16 },
  hint: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginBottom: 16, textAlign: 'center' },
  error: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.danger, backgroundColor: palette.dangerSoft, padding: 12, borderRadius: 12, marginTop: 4 },
  toggle: { marginBottom: 12, borderRadius: 16, backgroundColor: palette.paper, overflow: 'hidden' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  fact: { width: '48%', flexGrow: 1, backgroundColor: palette.surface, borderRadius: 12, padding: 12, gap: 2 },
  factK: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft },
  factV: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
});
