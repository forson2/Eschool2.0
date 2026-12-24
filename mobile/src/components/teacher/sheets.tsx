import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { FormField, Pill, Sheet, ToggleRow, styles as kit } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { addDays, longDay } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { LENGTHS, LESSON_MAX, LESSON_MIN, day, full, money, plural, tomorrow, type Eng, type Profile, type Session } from '@/lib/teacher';

/**
 * The old teacher pages' forms, as sheets: answer a lesson request (accept with a fee, or decline with a reason), book a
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
  return (
    <Sheet visible={!!form} onClose={onClose} title={form ? TITLES[form.kind](form) : undefined}>
      {form ? <Body key={JSON.stringify([form.kind, 'eng' in form ? form.eng.id : 0, 's' in form ? form.s.id : 0])} form={form} profile={profile} onDone={onDone} onClose={onClose} /> : null}
    </Sheet>
  );
}

const TITLES: Record<Form['kind'], (f: Form) => string> = {
  accept: () => 'Accept and set your fee',
  decline: () => 'Decline this request',
  book: (f) => `Book a lesson with ${(f as { eng: Eng }).eng.child.first_name}`,
  report: () => 'How did the lesson go?',
  notes: (f) => `Add notes: ${(f as { title: string }).title}`,
  cancel: () => 'Cancel this lesson?',
  end: (f) => `Stop teaching ${(f as { eng: Eng }).eng.child.first_name} ${(f as { eng: Eng }).eng.subject}?`,
};

function Body({ form, profile, onDone, onClose }: { form: Form; profile?: Profile; onDone: (msg: string) => void; onClose: () => void }) {
  const { api } = useSession();
  const eng = 'eng' in form ? form.eng : null;
  const [rate, setRate] = useState(String(eng?.rate || profile?.rate || ''));
  const [minutes, setMinutes] = useState(eng?.session_minutes || profile?.session_minutes || 60);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(tomorrow());
  const [time, setTime] = useState('17:00');
  const [topic, setTopic] = useState('');
  const [link, setLink] = useState('');
  const [status, setStatus] = useState<'completed' | 'missed'>('completed');
  const [attended, setAttended] = useState(true);
  const [homework, setHomework] = useState('');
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
  let action: { label: string; danger?: boolean; go: () => void } | null = null;

  if (form.kind === 'accept') {
    const e = form.eng;
    body = (
      <>
        <Facts eng={e} />
        <FormField label="Fee per lesson (KES)" value={rate} onChangeText={(t) => setRate(t.replace(/[^\d]/g, '').slice(0, 6))} keyboardType="number-pad"
          hint={`From ${money(LESSON_MIN)} to ${money(LESSON_MAX)}. The parent pays eSchool this for each lesson.`} />
        <Text style={kit.fieldLabel}>Lesson length</Text>
        <View style={styles.pills}>
          {[...new Set([...LENGTHS, minutes])].sort((a, b) => a - b).map((m) => (
            <Pill key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </View>
        <FormField label="Message to the parent (optional)" value={note} onChangeText={setNote} max={400} multiline placeholder="e.g. I can start next Monday at 5pm." />
      </>
    );
    action = {
      label: 'Accept request',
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
    body = <FormField label="Reason (the parent sees it)" value={note} onChangeText={setNote} max={400} multiline placeholder="e.g. My evenings are full this term. Try again in January." />;
    action = {
      label: 'Decline request',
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
        <FormField label="Topic (optional)" value={topic} onChangeText={setTopic} max={160} placeholder="e.g. Simultaneous equations" />
        <FormField label="Where (optional)" value={link} onChangeText={setLink} max={300} autoCapitalize="none" keyboardType="url"
          placeholder={e.mode === 'in-person' ? 'Address is agreed with the parent in Messages' : `Paste a meeting link, or call ${e.child.first_name} from Messages`}
          hint="A link must start with https://. You can also call the learner from Messages at lesson time." />
      </>
    );
    action = {
      label: 'Book lesson',
      go: () => {
        const at = `${date}T${time}:00+03:00`;
        const start = new Date(at);
        run(
          () => (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time) ? 'Choose the date and time.'
            : Number.isNaN(start.getTime()) || start.getTime() < Date.now() ? 'Choose a time in the future.'
            : link.trim() && !/^https?:\/\//i.test(link.trim()) ? 'A link must start with https://' : null),
          () => api.old(`/api/tutoring/${e.id}/sessions`, { method: 'POST', body: { starts_at: at, minutes, topic: topic.trim(), link: link.trim() } }),
          `Lesson booked for ${full(start.toISOString())}. ${e.parent.name} and ${e.child.first_name} have been told.`,
        );
      },
    };
  } else if (form.kind === 'report') {
    const { s, eng: e } = form;
    body = (
      <>
        <Text style={styles.lead}>{e.child.name} · {e.subject} · {full(s.starts_at)}</Text>
        <Text style={kit.fieldLabel}>Result</Text>
        <View style={styles.pills}>
          <Pill label="Lesson taught" selected={status === 'completed'} onPress={() => { setStatus('completed'); setAttended(true); }} />
          <Pill label="Missed" selected={status === 'missed'} onPress={() => { setStatus('missed'); setAttended(false); }} />
        </View>
        <View style={styles.toggle}><ToggleRow title={`${e.child.first_name} attended`} value={attended} onChange={setAttended} /></View>
        <FormField label={`What you covered and how ${e.child.first_name} did`} value={note} onChangeText={setNote} max={1000} multiline
          placeholder="e.g. Covered factorising quadratics. Strong on the method, still mixing up signs." hint="The parent sees this report." />
        <FormField label="Homework (optional)" value={homework} onChangeText={setHomework} max={500} placeholder="e.g. Exercise 4B, questions 1-10" />
      </>
    );
    action = {
      label: 'Save and send to parent',
      go: () => run(
        () => (status === 'completed' && note.trim().length < 10 ? 'Write a short report for the parent (at least 10 characters).' : null),
        () => api.old(`/api/tutoring/sessions/${s.id}`, { method: 'PATCH', body: { status, child_attended: attended, teacher_notes: note.trim(), homework: homework.trim() } }),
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
      danger: true,
      go: () => run(() => null, () => api.old(`/api/tutoring/sessions/${form.s.id}`, { method: 'PATCH', body: { status: 'cancelled' } }),
        "Lesson cancelled. It's back in the family's paid lessons to book again."),
    };
  } else if (form.kind === 'end') {
    const e = form.eng;
    const owed = e.sessions_left + e.sessions_booked;
    body = (
      <>
        <Text style={styles.lead}>
          Booked lessons are cancelled and the parent is told why.
          {owed ? ` They have paid for ${plural(owed, 'lesson')} you haven't taught; eSchool support will refund those.` : ''}
        </Text>
        <FormField label="Reason (the parent sees it)" value={note} onChangeText={setNote} max={300} multiline placeholder="e.g. I'm moving to a full-time job and can't keep the evening slots." />
      </>
    );
    action = {
      label: 'Stop teaching',
      danger: true,
      go: () => run(() => (note.trim().length < 5 ? 'Tell the parent why, in a sentence.' : null),
        () => api.old(`/api/tutoring/${e.id}/teacher-end`, { method: 'POST', body: { reason: note.trim() } }),
        `Lessons with ${e.child.name} have ended. ${e.parent.name} has been told.`),
    };
  }

  return (
    <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {body}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {action ? (
        <View style={{ gap: 10, marginTop: 6 }}>
          <Pressable
            testID="form-go"
            onPress={action.go}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [kit.sheetBtn, { backgroundColor: action.danger ? palette.danger : palette.blue }, (pressed || busy) && { opacity: 0.85 }]}
          >
            <Text style={kit.sheetBtnText}>{busy ? 'Sending…' : action.label}</Text>
          </Pressable>
          <Pressable onPress={onClose} accessibilityRole="button" style={[kit.sheetBtn, kit.sheetBtnQuiet]}>
            <Text style={[kit.sheetBtnText, { color: palette.ink }]}>{form.kind === 'end' ? 'Keep teaching' : form.kind === 'cancel' ? 'Keep it' : 'Cancel'}</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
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
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  lead: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft, marginBottom: 14 },
  hint: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted, marginBottom: 8 },
  error: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.danger, backgroundColor: palette.dangerSoft, padding: 12, borderRadius: 12, marginTop: 4 },
  toggle: { marginBottom: 12, borderRadius: 16, backgroundColor: palette.paper, overflow: 'hidden' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  fact: { width: '48%', flexGrow: 1, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 12, padding: 10, gap: 2 },
  factK: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  factV: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
});
