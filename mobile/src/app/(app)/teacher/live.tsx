import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { FormField, Pill, Sheet, styles as kit, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { addDays, longDay } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { dayKey } from '@/lib/teacher';
import { bgc } from '@/lib/appearance';

type Cls = {
  id: number; title: string; subject: string; grade: string; start: string; durationMin: number; mode: string; state?: string;
  description?: string; topics?: string[]; peak_viewers?: number; went_live_at?: string | null; ended_at?: string | null;
};
type St = 'live' | 'soon' | 'up' | 'done' | 'missed';
type Form = { title: string; subject: string; grade: string; now: boolean; date: string; time: string; minutes: number; desc: string; topics: string };

const DURS = [30, 40, 45, 60, 80, 90, 120];
const TIMES = ['08:00', '10:00', '14:00', '16:00', '17:00', '18:00', '19:00'];
const durText = (d: number) => (d >= 60 ? `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ''}` : `${d} min`);
const studio = (id: number) => {
  tap('light');
  router.push({ pathname: '/teacher/studio/[id]', params: { id: String(id) } });
};
const fmtWhen = (t: string) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
function inText(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return `in ${Math.round(h / 24)} day${h < 36 ? '' : 's'}`;
}
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Create Live (the old /teacher-live): your classes (live and upcoming, past), the numbers, planning a class (now or
 * at a time), plan again, delete, and how a live class works. A class opens in the studio.
 */
export default function TeacherLive() {
  const { api } = useSession();
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();
  const [classes, setClasses] = useState<Cls[] | null>(null);
  const [subjects, setSubjects] = useState<[string, string][]>([]);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(0);
  const [tab, setTab] = useState<'up' | 'past'>('up');
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([
        api.old<{ live_classes: Cls[]; server_time?: string }>('/api/live-classes?mine=1'),
        api.page<{ live_subjects?: [string, string][] }>('/teacher-live').catch(() => ({ live_subjects: [] as [string, string][] })),
      ])
        .then(([d, c]) => {
          setClasses(d.live_classes || []);
          const sk = d.server_time ? Date.parse(d.server_time) - Date.now() : 0;
          setSkew(sk);
          setNow(Date.now() + sk);
          setSubjects(c.live_subjects ?? []);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? `Couldn’t load your classes: ${e.message}` : 'Couldn’t load your classes.')),
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const statusOf = (c: Cls): St => {
    const s = Date.parse(c.start);
    const e = s + c.durationMin * 60000;
    if (c.mode === 'studio') {
      if (c.state === 'live') return 'live';
      if (c.state === 'ended') return 'done';
      if (now > e) return 'missed';
      return now >= s - 15 * 60000 ? 'soon' : 'up';
    }
    return now >= e ? 'done' : now >= s ? 'live' : now >= s - 15 * 60000 ? 'soon' : 'up';
  };
  const all = (classes ?? []).map((c) => ({ c, st: statusOf(c) }));
  const up = all.filter((x) => ['live', 'soon', 'up'].includes(x.st)).sort((a, b) => (a.st === 'live' ? -1 : 0) - (b.st === 'live' ? -1 : 0) || Date.parse(a.c.start) - Date.parse(b.c.start));
  const past = all.filter((x) => ['done', 'missed'].includes(x.st)).sort((a, b) => Date.parse(b.c.start) - Date.parse(a.c.start));
  const liveNow = up.find((x) => x.st === 'live');
  const monthStart = new Date(now || 0);
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const done = past.filter((x) => x.st === 'done');
  const kpis: [IconName, string, string | number, string][] = [
    ['video', '#e11d48', up.filter((x) => x.st === 'live').length, 'live now'],
    ['calendar', '#4361ee', up.length, 'coming up'],
    ['flag', '#10b981', done.filter((x) => Date.parse(x.c.start) >= monthStart.getTime()).length, 'taught this month'],
    ['users', '#0ea5e9', done.length ? Math.round(done.reduce((a, x) => a + (x.c.peak_viewers || 0), 0) / done.length) : '–', 'average learners at once'],
    ['xCircle', '#64748b', past.filter((x) => x.st === 'missed').length, 'planned but not taught'],
  ];

  const blank = (nowMode: boolean): Form => {
    const t0 = new Date(now + 60 * 60000);
    const mins = Math.ceil(Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', minute: '2-digit' }).format(t0)) / 15) * 15;
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', hour12: false }).format(t0));
    return { title: '', subject: '', grade: 'Grade 10', now: nowMode, date: dayKey(t0.toISOString()), time: `${pad(mins >= 60 ? hour + 1 : hour)}:${pad(mins % 60)}`, minutes: 60, desc: '', topics: '' };
  };
  const remove = async (c: Cls) => {
    const a = await confirm({ title: `Delete "${c.title}"?`, message: 'Learners with a reminder are no longer told about it.', confirm: 'Delete', danger: true });
    if (!a.ok) return;
    try {
      await api.old(`/api/live-classes/${c.id}`, { method: 'DELETE' });
      setClasses((x) => (x ?? []).filter((y) => y.id !== c.id));
      toast.show('Class deleted.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const list = tab === 'up' ? up : past;
  const missed = past.filter((x) => x.st === 'missed').length;

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Live classes" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        <Text style={styles.lead}>Teach live right here on Eschool: learners watch inside the app, ask in the chat and raise their hands. No Zoom or YouTube link needed.</Text>
        <Pressable
          testID="go-live-now"
          onPress={() => (liveNow ? studio(liveNow.c.id) : (tap('light'), setForm(blank(true))))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.nowBtn, pressed && { opacity: 0.88 }]}
        >
          <View style={styles.nowDot} />
          <Text style={styles.nowText}>{liveNow ? 'Back to your live class' : 'Go live now'}</Text>
        </Pressable>

        {!classes && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load()} />
          </View>
        ) : null}

        {classes ? (
          <>
            <View style={styles.kpis}>
              {kpis.map(([icon, c, v, l]) => (
                <View key={l} style={styles.kpi}>
                  <View style={[styles.kpiIcon, { backgroundColor: `${c}1A` }]}><Icon name={icon} size={15} color={c} /></View>
                  <Text style={styles.kpiNum}>{v}</Text>
                  <Text style={styles.meta}>{l}</Text>
                </View>
              ))}
            </View>

            <View style={styles.tabsRow}>
              <SectionTitle title="Your classes" />
              <PillButton label="Plan a class" onPress={() => setForm(blank(false))} testID="plan-class" />
            </View>
            <View style={styles.tabs}>
              {([['up', `Live & upcoming${up.length ? ` · ${up.length}` : ''}`], ['past', `Past${past.length ? ` · ${past.length}` : ''}`]] as const).map(([k, l]) => (
                <Pressable key={k} testID={`ltab-${k}`} onPress={() => { tap('select'); setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[styles.tab, tab === k && styles.tabOn]}>
                  <Text style={[styles.tabText, tab === k && { color: palette.ink }]}>{l}</Text>
                </Pressable>
              ))}
            </View>
            <Animated.View key={tab} entering={FadeIn.duration(180)} style={{ gap: 10 }}>
              {list.length ? list.map(({ c, st }) => (
                <Item key={c.id} c={c} st={st} now={now} onAgain={() => setForm({ ...blank(false), title: c.title, subject: c.subject, grade: c.grade || 'Grade 10', desc: c.description || '', topics: (c.topics || []).join('\n'), minutes: DURS.includes(c.durationMin) ? c.durationMin : 60 })}
                  onDelete={() => void remove(c)} subjects={subjects} />
              )) : (
                <Surface style={styles.empty}>
                  <Icon name={tab === 'up' ? 'video' : 'clock'} size={24} color={palette.inkFaint} />
                  <Text style={styles.title}>{tab === 'up' ? 'No classes planned' : 'No past classes yet'}</Text>
                  <Text style={[styles.meta, { textAlign: 'center' }]}>{tab === 'up' ? 'Plan one, or press Go live now to start teaching straight away.' : 'Classes you’ve taught show here with how many learners joined.'}</Text>
                </Surface>
              )}
              {tab === 'up' && missed ? (
                <Text style={styles.meta}>{missed} class{missed === 1 ? '' : 'es'} whose time passed without going live {missed === 1 ? 'is' : 'are'} under <Text style={styles.link} onPress={() => setTab('past')}>Past</Text>.</Text>
              ) : null}
            </Animated.View>

            <SectionTitle title="How a live class works" />
            <Surface style={{ padding: 16, gap: 12 }}>
              {[
                'Open the studio a few minutes early. Check your camera, microphone and the green sound bar.',
                'Press Go live. Learners with a reminder and learners who follow you are notified, and the class plays inside their Live Classes page.',
                'Read the chat and lower hands as you answer questions. (Sharing your screen for slides works from a computer.)',
                'Press End class when you finish. If you close the studio without ending, the class ends on its own after 15 minutes.',
              ].map((t, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
                  <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
                </View>
              ))}
              <Text style={styles.meta}>Video goes from your phone to each learner, so a steady internet connection matters. A class whose time passes without going live moves to Past as “Not taught”; you can still teach it from there.</Text>
            </Surface>
          </>
        ) : null}
      </ScrollView>
      <PlanSheet form={form} setForm={setForm} subjects={subjects} skew={skew} now={now}
        onDone={(c, opened) => {
          setForm(null);
          if (opened) studio(c.id);
          else { toast.show(`Scheduled for ${fmtWhen(c.start)}. Learners can find it under Live Classes.`); void load(); }
        }} />
      {confirmSheet}
      {toast.element}
    </View>
  );
}

function Item({ c, st, now, onAgain, onDelete, subjects }: { c: Cls; st: St; now: number; onAgain: () => void; onDelete: () => void; subjects: [string, string][] }) {
  const s = new Date(c.start);
  const chip = {
    live: ['● LIVE', '#fff', '#E11D48'], soon: [`Starts ${Date.parse(c.start) > now ? inText(Date.parse(c.start) - now) : 'now'}`, '#9A6A10', palette.butter],
    up: [inText(Date.parse(c.start) - now), palette.blueInk, palette.blueSoft], done: ['Taught', '#1F8A6A', palette.mint], missed: ['Not taught', palette.inkSoft, palette.paper],
  }[st];
  const subj = subjects.find(([k]) => k === c.subject)?.[1] ?? ({ math: 'Mathematics', english: 'English', kiswahili: 'Kiswahili', csl: 'CSL' } as Record<string, string>)[c.subject] ?? c.subject;
  const meta = [fmtWhen(c.start), `${c.durationMin} min`, `${subj} · ${c.grade}`];
  if (c.peak_viewers) meta.push(`${c.peak_viewers} watching at most`);
  if (c.went_live_at && c.ended_at) meta.push(`${Math.max(1, Math.round((Date.parse(c.ended_at) - Date.parse(c.went_live_at)) / 60000))} min live`);
  return (
    <Surface style={[styles.item, st === 'live' && { borderColor: bgc('#E11D48') }]}>
      <View style={{ flexDirection: 'row', gap: 12 }} testID={`class-${c.id}`}>
        <View style={styles.date}>
          <Text style={styles.dateM}>{s.toLocaleDateString('en-GB', { month: 'short', timeZone: 'Africa/Nairobi' })}</Text>
          <Text style={styles.dateD}>{s.toLocaleDateString('en-GB', { day: 'numeric', timeZone: 'Africa/Nairobi' })}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={styles.title}>{c.title}</Text>
          <Text style={[styles.chip, { color: chip[1], backgroundColor: chip[2] }]}>{chip[0]}</Text>
          <Text style={styles.meta}>{meta.join(' · ')}</Text>
        </View>
      </View>
      <View style={styles.acts}>
        {st === 'missed' ? <PillButton label="Teach it now" onPress={() => studio(c.id)} /> : null}
        {st === 'done' || st === 'missed' ? <PillButton label="Plan again" tone="quiet" onPress={onAgain} /> : null}
        {['live', 'soon', 'up'].includes(st) ? <PillButton label={st === 'live' ? 'Back to studio' : 'Open studio'} tone={st === 'up' ? 'quiet' : 'blue'} onPress={() => studio(c.id)} testID={`open-studio-${c.id}`} /> : null}
        {st !== 'live' ? <PillButton label="Delete" tone="danger" onPress={onDelete} testID={`delete-${c.id}`} /> : null}
      </View>
    </Surface>
  );
}

function PlanSheet({ form, setForm, subjects, skew, now, onDone }: {
  form: Form | null; setForm: (f: Form | null) => void; subjects: [string, string][]; skew: number; now: number; onDone: (c: Cls, opened: boolean) => void;
}) {
  const { api } = useSession();
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!form) return <Sheet visible={false} onClose={() => setForm(null)}>{null}</Sheet>;
  const f = form;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm({ ...f, [k]: v }); setErrs((e) => ({ ...e, [k]: '' })); };
  const today = dayKey(new Date(now).toISOString());
  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.title.trim()) e.title = 'Give the class a title.';
    if (!f.subject) e.subject = 'Choose the subject.';
    let start = new Date(Date.now() + skew);
    if (!f.now) {
      if (!/^\d{4}-\d\d-\d\d$/.test(f.date)) e.date = 'Choose a date.';
      if (!/^\d\d:\d\d$/.test(f.time)) e.time = 'Choose a start time.';
      if (!e.date && !e.time) {
        start = new Date(`${f.date}T${f.time}:00+03:00`);
        if (Number.isNaN(start.getTime())) e.date = 'Choose a date.';
        else if (start.getTime() + f.minutes * 60000 < Date.now() + skew) e.time = 'That time has already passed.';
      }
    }
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const d = await api.old<{ live_class: Cls }>('/api/live-classes', {
        method: 'POST',
        body: { title: f.title.trim(), subject: f.subject, grade: f.grade, description: f.desc.trim(), topics: f.topics, duration: f.minutes, start: start.toISOString() },
      });
      onDone(d.live_class, f.now);
    } catch (x) {
      const be = x instanceof ApiError ? ((x.body as { errors?: Record<string, string> } | null)?.errors ?? {}) : {};
      setErrs(Object.keys(be).length ? be : { title: x instanceof Error ? x.message : 'Please try again.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible onClose={() => setForm(null)} title={f.now ? 'Go live now' : 'Plan a class'}>
      <ScrollView style={{ maxHeight: 580 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <FormField label="Title" value={f.title} onChangeText={(t) => set('title', t)} max={120} placeholder="e.g. Grade 9 Maths: Simultaneous equations" error={errs.title} />
        <Text style={kit.fieldLabel}>Subject</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hPills}>
          {subjects.map(([k, n]) => <Pill key={k} label={n} selected={f.subject === k} onPress={() => set('subject', k)} />)}
        </ScrollView>
        {errs.subject ? <Text style={styles.err}>{errs.subject}</Text> : null}
        <Text style={kit.fieldLabel}>Grade</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hPills}>
          {Array.from({ length: 11 }, (_, i) => `Grade ${i + 1}`).map((g) => <Pill key={g} label={g} selected={f.grade === g} onPress={() => set('grade', g)} />)}
        </ScrollView>
        <Text style={kit.fieldLabel}>When</Text>
        <View style={styles.pills}>
          <Pill label="Right now" selected={f.now} onPress={() => set('now', true)} />
          <Pill label="Schedule it" selected={!f.now} onPress={() => set('now', false)} />
        </View>
        {!f.now ? (
          <>
            <Text style={kit.fieldLabel}>Date</Text>
            <View style={styles.pills}>
              {[0, 1, 2, 7].map((n) => { const d = addDays(today, n); return <Pill key={n} label={longDay(d, today)} selected={f.date === d} onPress={() => set('date', d)} />; })}
            </View>
            <FormField label="Or type a date" value={f.date} onChangeText={(t) => set('date', t.replace(/[^\d-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" error={errs.date} />
            <Text style={kit.fieldLabel}>Start time (East Africa Time)</Text>
            <View style={styles.pills}>
              {TIMES.map((t) => <Pill key={t} label={t} selected={f.time === t} onPress={() => set('time', t)} />)}
            </View>
            <FormField label="Or type a time" value={f.time} onChangeText={(t) => set('time', t.replace(/[^\d:]/g, '').slice(0, 5))} placeholder="HH:MM" keyboardType="numbers-and-punctuation" error={errs.time} />
          </>
        ) : null}
        <Text style={kit.fieldLabel}>Length</Text>
        <View style={styles.pills}>
          {DURS.map((d) => <Pill key={d} label={durText(d)} selected={f.minutes === d} onPress={() => set('minutes', d)} />)}
        </View>
        <FormField label="What it’s about (optional)" value={f.desc} onChangeText={(t) => set('desc', t)} max={600} multiline placeholder="What learners should know or bring." />
        <FormField label="Topics, one per line (optional)" value={f.topics} onChangeText={(t) => set('topics', t)} multiline placeholder={'Elimination method\nSubstitution method\nWord problems'} hint="Up to 8. Learners see them as “What you’ll learn”." />
        <View style={{ gap: 10, marginTop: 6 }}>
          <Pressable testID="plan-save" onPress={() => void save()} disabled={busy} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, { backgroundColor: f.now ? '#E11D48' : palette.blue }, (pressed || busy) && { opacity: 0.85 }]}>
            <Text style={kit.sheetBtnText}>{busy ? 'Saving…' : f.now ? 'Create and open studio' : 'Schedule class'}</Text>
          </Pressable>
          <Pressable onPress={() => setForm(null)} accessibilityRole="button" style={[kit.sheetBtn, kit.sheetBtnQuiet]}>
            <Text style={[kit.sheetBtnText, { color: palette.ink }]}>Cancel</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  nowBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 52, borderRadius: radii.button, backgroundColor: '#E11D48', marginTop: 14 },
  nowDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
  nowText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  kpi: { width: '31%', flexGrow: 1, padding: 12, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 2 },
  kpiIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kpiNum: { fontFamily: font.textHeavy, fontSize: 19, color: palette.ink },
  tabsRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  tabs: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', marginBottom: 12 },
  tab: { flex: 1, height: 36, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: palette.blueSoft },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  item: { padding: 14, gap: 10, borderWidth: 1, borderColor: palette.line },
  date: { width: 52, height: 56, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  dateM: { fontFamily: font.textBold, fontSize: 11, color: palette.inkMuted, textTransform: 'uppercase' },
  dateD: { fontFamily: font.textHeavy, fontSize: 20, color: palette.ink, lineHeight: 24 },
  title: { fontFamily: font.textBold, fontSize: 15.5, lineHeight: 21, color: palette.ink },
  chip: { alignSelf: 'flex-start', fontFamily: font.textBold, fontSize: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  link: { fontFamily: font.textBold, color: palette.blue },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { alignItems: 'center', gap: 8, padding: 22 },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: font.textHeavy, fontSize: 13, color: palette.blue },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  hPills: { gap: 8, paddingTop: 8, paddingBottom: 14 },
  err: { fontFamily: font.textSemi, fontSize: 13, color: palette.danger, marginTop: -8, marginBottom: 10 },
});
