import * as WebBrowser from 'expo-web-browser';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { ChoiceRow, Sheet, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { absolute } from '@/lib/resources';
import { useSession } from '@/lib/session';
import { Tap, PopIn } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { fgc } from '@/lib/appearance';

export type TeacherCard = {
  id: number; name: string; initials?: string; avatar_url?: string | null; headline: string; subjects: string[]; accepting: boolean;
  score: number | null; score_reasons?: string[]; sessions_done: number; attendance_rate: number | null; rate: number | null; rating_count?: number;
  matches?: Record<string, { score: number; reasons: string[] }>;
};
export type TeacherInfo = TeacherCard & { bio?: string; levels: string[]; qualifications: string[]; experience_label?: string; response_hours?: number | null };
export type Lesson = { id: number; starts_at: string; status: string; topic?: string; parent_rating?: number | null };
export type Engagement = {
  id: number; status: string; subject: string; sessions_per_week: number; rate: number | null; teacher_note?: string | null;
  teacher: { name: string; avatar_url?: string | null }; sessions?: Lesson[]; payments?: { status: string; sessions: number; reference: string }[];
  sessions_paid: number; sessions_used: number; sessions_left: number;
};
export type PayOptions = { ready: boolean; currency: string; paybill?: string; till?: string; account_name?: string; confirm_time?: string; card?: boolean; mpesa_prompt?: boolean };
type Lists = { teachers: TeacherCard[]; children: { id: number }[]; subjects: string[] };
type Mine = { engagements: Engagement[]; payment: PayOptions; packs: number[] };

const STATUS: Record<string, string> = { pending: 'Waiting for the teacher', accepted: 'Accepted: pay to start', active: 'Active', declined: 'Declined', cancelled: 'Withdrawn', ended: 'Ended' };
const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  pending: { bg: palette.butter, fg: fgc('#9A6A10') }, accepted: { bg: palette.sky, fg: fgc('#2F6FC2') }, active: { bg: palette.mint, fg: fgc('#1F8A6A') },
  declined: { bg: palette.dangerSoft, fg: fgc('#C4362D') }, cancelled: { bg: palette.paper, fg: palette.inkMuted }, ended: { bg: palette.paper, fg: palette.inkMuted },
};
const LESSON: Record<string, string> = { scheduled: 'Booked', completed: 'Taught', missed: 'Missed', review: 'Being checked', cancelled: 'Cancelled' };
const SORTS = [{ v: 'match', l: 'Best match for me' }, { v: 'rating', l: 'Highest Eschool score' }, { v: 'price', l: 'Lowest price' }, { v: 'lessons', l: 'Most lessons taught' }];
const money = (n: number | null | undefined, cur?: string) => `${cur || 'KES'} ${Number(n || 0).toLocaleString()}`;
const when = (s: string) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const initialsOf = (n: string) => n.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();

type Panel =
  | { kind: 'about'; id: number }
  | { kind: 'ask'; teacher: TeacherCard }
  | { kind: 'pay'; eng: Engagement }
  | { kind: 'end'; eng: Engagement };

/** Private teachers: your teachers and lessons, and teachers you can ask for lessons (paid through Eschool). */
export default function TeachersScreen() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const toast = useToast();
  const [lists, setLists] = useState<Lists | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [sort, setSort] = useState('match');
  const [sheet, setSheet] = useState<'subject' | 'sort' | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.old<Lists>('/api/tutoring/teachers'), api.old<Mine>('/api/tutoring')]);
      setLists(a);
      setMine(b);
      setLoadedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load teachers.');
    }
  }, [api]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const me = lists?.children?.[0];
  const cur = mine?.payment?.currency;
  const engagements = useMemo(() => {
    const all = mine?.engagements ?? [];
    const open = all.filter((x) => ['pending', 'accepted', 'active'].includes(x.status));
    const closed = all.filter((x) => !['pending', 'accepted', 'active'].includes(x.status)).slice(0, 4);
    return [...open, ...closed];
  }, [mine]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const score = (t: TeacherCard) => t.matches?.[String(me?.id)]?.score || 0;
    return (lists?.teachers ?? [])
      .filter((t) => (!needle || t.name.toLowerCase().includes(needle)) && (!subject || t.subjects.includes(subject)))
      .sort(
        sort === 'rating' ? (a, b) => (b.score || 0) - (a.score || 0) || (b.rating_count || 0) - (a.rating_count || 0)
          : sort === 'price' ? (a, b) => (a.rate || 1e9) - (b.rate || 1e9)
            : sort === 'lessons' ? (a, b) => b.sessions_done - a.sessions_done
              : (a, b) => score(b) - score(a) || (b.score || 0) - (a.score || 0),
      );
  }, [lists, q, subject, sort, me]);

  const action = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setSure(null);
    try {
      await fn();
      await load();
      toast.show(ok);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
    void key;
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Teachers" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 40 + fabRoom, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <View style={styles.hero} testID="teachers-hero">
          <Text style={styles.heroTitle}>Find a teacher</Text>
          <Text style={styles.heroText}>Ask a teacher for lessons and pay through Eschool. Lessons happen in an Eschool call and show on My Goals.</Text>
          <View style={styles.row}>
            <Btn small kind="ghost" icon="crown" title="Plans" onPress={() => router.push('/plans')} />
            <Btn small kind="ghost" icon="calendar" title="My lessons" onPress={() => router.push('/schedule')} />
          </View>
        </View>

        {!lists ? (
          error ? (
            <Empty icon="alert" title="Couldn’t load teachers" text={error} action="Try again" onAction={() => void load()} />
          ) : (
            <ActivityIndicator color={palette.blue} style={{ marginTop: 20 }} />
          )
        ) : (
          <>
            {engagements.length ? <Text style={styles.sec}>My teachers</Text> : null}
            {engagements.map((x) => {
              const up = (x.sessions || []).filter((s) => s.status === 'scheduled').sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1)).slice(0, 3);
              const past = (x.sessions || []).filter((s) => s.status !== 'scheduled' && s.status !== 'cancelled').slice(0, 3);
              const tone = STATUS_TONE[x.status] ?? STATUS_TONE.ended;
              return (
                <View key={x.id} style={styles.card} testID="engagement">
                  <View style={styles.top}>
                    <Avatar url={x.teacher.avatar_url} name={x.teacher.name} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.name}>{x.teacher.name}</Text>
                      <Text style={type.small}>{x.subject} · {x.sessions_per_week}× a week</Text>
                      <View style={[styles.pill, { backgroundColor: tone.bg }]}><Text style={[styles.pillText, { color: tone.fg }]}>{STATUS[x.status] ?? x.status}</Text></View>
                    </View>
                  </View>
                  {x.rate ? <Text style={styles.price}>{money(x.rate, cur)} <Text style={type.small}>a lesson</Text></Text> : null}
                  {(x.payments || []).filter((y) => y.status === 'pending').map((y) => (
                    <View key={y.reference} style={styles.hint}>
                      <Icon name="clock" size={14} color={palette.inkMuted} />
                      <Text style={[type.small, { flex: 1 }]}>{y.sessions} lesson{y.sessions === 1 ? '' : 's'} paid ({y.reference}): Eschool is checking it.</Text>
                    </View>
                  ))}
                  {x.teacher_note ? <View style={styles.noteBox}><Text style={styles.body}>{x.teacher_note}</Text></View> : null}
                  {x.status === 'active' || x.status === 'accepted' ? (
                    <View style={styles.stats}>
                      <Stat v={String(x.sessions_paid)} l="paid" />
                      <Stat v={String(x.sessions_used)} l="used" />
                      <Stat v={String(x.sessions_left)} l="to book" />
                    </View>
                  ) : null}
                  {up.map((s) => (
                    <View key={s.id} style={styles.lesson}>
                      <Icon name="calendar" size={14} color={palette.inkMuted} />
                      <Text style={[type.small, { flex: 1, color: palette.ink }]}>{when(s.starts_at)}{s.topic ? ` · ${s.topic}` : ''}</Text>
                      <Text style={styles.lessonSt}>Booked</Text>
                      {new Date(s.starts_at).getTime() - loadedAt > 2 * 3600000 ? (
                        <Btn
                          small
                          kind={sure === `l${s.id}` ? 'danger' : 'ghost'}
                          title={sure === `l${s.id}` ? 'Sure?' : 'Cancel'}
                          onPress={() => (sure === `l${s.id}` ? void action('', () => api.old(`/api/tutoring/sessions/${s.id}/cancel`, { method: 'POST' }), 'Lesson cancelled.') : setSure(`l${s.id}`))}
                        />
                      ) : null}
                    </View>
                  ))}
                  {past.map((s) => (
                    <View key={s.id} style={styles.lesson}>
                      <Text style={[type.small, { flex: 1, color: palette.ink }]}>{when(s.starts_at)}</Text>
                      <Text style={styles.lessonSt}>{LESSON[s.status] ?? s.status}</Text>
                      {s.status === 'completed' ? (
                        <View style={{ flexDirection: 'row' }} accessibilityLabel="Rate this lesson">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Pressable
                              key={n}
                              onPress={() => void action('', () => api.old(`/api/tutoring/sessions/${s.id}/feedback`, { method: 'POST', body: { rating: n } }), 'Thanks for rating the lesson.')}
                              accessibilityRole="button"
                              accessibilityLabel={`${n} out of 5 stars`}
                              hitSlop={4}
                            >
                              <Icon name="star" size={18} color={(s.parent_rating || 0) >= n ? palette.amber : palette.inkFaint} />
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ))}
                  <View style={styles.row}>
                    {['accepted', 'active'].includes(x.status) && x.rate ? <Btn small icon="coins" title="Pay for lessons" onPress={() => setPanel({ kind: 'pay', eng: x })} /> : null}
                    {['pending', 'accepted', 'active'].includes(x.status) ? (
                      <Btn
                        small
                        kind={sure === `e${x.id}` ? 'danger' : 'ghost'}
                        title={x.status === 'active' ? 'End lessons' : sure === `e${x.id}` ? 'Sure?' : 'Withdraw request'}
                        onPress={() => {
                          if (x.status === 'active') setPanel({ kind: 'end', eng: x });
                          else if (sure === `e${x.id}`) void action('', () => api.old(`/api/tutoring/${x.id}/cancel`, { method: 'POST' }), 'Request withdrawn.');
                          else setSure(`e${x.id}`);
                        }}
                      />
                    ) : null}
                    <Btn small kind="ghost" icon="message" title="Message" onPress={() => router.push('/messages')} />
                  </View>
                </View>
              );
            })}

            <Text style={styles.sec}>Teachers you can hire</Text>
            <View style={styles.search}>
              <Icon name="search" size={18} color={palette.inkMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search by name" placeholderTextColor={palette.inkFaint} style={styles.searchInput} autoCorrect={false} accessibilityLabel="Search teachers by name" />
            </View>
            <View style={styles.row}>
              <Choice label={subject || 'All subjects'} on={!!subject} onPress={() => setSheet('subject')} />
              <Choice label={SORTS.find((s) => s.v === sort)?.l ?? ''} onPress={() => setSheet('sort')} />
            </View>
            {!list.length ? (
              <Empty icon="users" title="No teachers found" text="Try another subject or clear the search." />
            ) : (
              list.map((t) => {
                const m = t.matches?.[String(me?.id)];
                return (
                  <View key={t.id} style={styles.card} testID="teacher-card">
                    <View style={styles.top}>
                      <Avatar url={t.avatar_url} name={t.name} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.name}>{t.name}</Text>
                        {t.headline ? <Text style={type.small} numberOfLines={2}>{t.headline}</Text> : null}
                      </View>
                    </View>
                    <View style={styles.chips}>
                      {t.subjects.slice(0, 5).map((s) => <View key={s} style={styles.chip}><Text style={styles.chipText}>{s}</Text></View>)}
                      <View style={[styles.chip, t.accepting && { backgroundColor: palette.mint }]}><Text style={[styles.chipText, t.accepting && { color: fgc('#1F8A6A') }]}>{t.accepting ? 'Taking new learners' : 'Not taking new learners'}</Text></View>
                    </View>
                    {m?.reasons?.length ? (
                      <View style={styles.why}><Icon name="sparkle" size={14} color="#6A55C8" /><Text style={[type.small, { flex: 1, color: fgc('#6A55C8') }]}>{m.reasons.slice(0, 2).map(forYou).join(' · ')}</Text></View>
                    ) : null}
                    <View style={styles.stats}>
                      <Stat v={t.score != null ? `${t.score}/10` : '–'} l="Eschool score" />
                      <Stat v={String(t.sessions_done)} l="lessons taught" />
                      <Stat v={t.attendance_rate != null ? `${t.attendance_rate}%` : '–'} l="lessons held" />
                    </View>
                    {t.rate ? <Text style={styles.price}>{money(t.rate, cur)} <Text style={type.small}>a lesson · in an Eschool call</Text></Text> : <Text style={type.small}>Price agreed when the teacher accepts</Text>}
                    <View style={styles.row}>
                      <Btn small icon="arrowRight" title="Ask for lessons" disabled={!t.accepting} label={`Ask ${t.name} for lessons`} onPress={() => setPanel({ kind: 'ask', teacher: t })} />
                      <Btn small kind="ghost" title="About" label={`About ${t.name}`} onPress={() => setPanel({ kind: 'about', id: t.id })} />
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <Sheet visible={sheet === 'subject'} onClose={() => setSheet(null)} title="Subject">
        <ScrollView style={{ maxHeight: 420 }}>
          <ChoiceRow title="All subjects" selected={!subject} onPress={() => { setSubject(''); setSheet(null); }} />
          {(lists?.subjects ?? []).map((s) => <ChoiceRow key={s} title={s} selected={subject === s} onPress={() => { setSubject(s); setSheet(null); }} />)}
        </ScrollView>
      </Sheet>
      <Sheet visible={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort by">
        {SORTS.map((s) => <ChoiceRow key={s.v} title={s.l} selected={sort === s.v} onPress={() => { setSort(s.v); setSheet(null); }} />)}
      </Sheet>

      <PanelModal panel={panel} onClose={() => setPanel(null)}>
        {panel?.kind === 'about' ? <About id={panel.id} onAsk={(t) => setPanel({ kind: 'ask', teacher: t })} onClose={() => setPanel(null)} /> : null}
        {panel?.kind === 'ask' ? (
          <Ask
            teacher={panel.teacher}
            subjects={panel.teacher.subjects.length ? panel.teacher.subjects : lists?.subjects ?? []}
            meId={me?.id ?? 0}
            onDone={async () => { setPanel(null); await load(); toast.show('Request sent. You’ll get a notification when the teacher answers.'); }}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {panel?.kind === 'pay' && mine ? (
          <Pay eng={panel.eng} options={mine.payment} packs={mine.packs?.length ? mine.packs : [1, 4, 8, 12]} onDone={async (t) => { setPanel(null); await load(); toast.show(t); }} onClose={() => setPanel(null)} />
        ) : null}
        {panel?.kind === 'end' ? <End eng={panel.eng} cur={cur} onDone={async (t) => { setPanel(null); await load(); toast.show(t); }} onClose={() => setPanel(null)} /> : null}
      </PanelModal>
    </View>
  );
}

/** The match reasons are written for parents ("your child"); this page is the learner's own, so say "you". */
const forYou = (r: string) =>
  r.replace(/where your child needs/g, 'where you need').replace(/your child's/g, 'your').replace(/your child/g, 'you');

// ---------------------------------------------------------------- the panel (the old page's drawer)
export function PanelModal({ panel, onClose, children }: { panel: unknown; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!panel} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <PopIn from="bottom" style={[styles.panel, { paddingBottom: insets.bottom + 16, marginTop: insets.top + 40 }]} testID="teacher-panel">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>{children}</ScrollView>
        </PopIn>
      </View>
    </Modal>
  );
}
export function PanelHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Text style={styles.panelTitle} accessibilityRole="header">{title}</Text>
        {sub ? <Text style={type.small}>{sub}</Text> : null}
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}><Icon name="x" size={18} color={palette.inkSoft} /></Pressable>
    </View>
  );
}

export function About({ id, onAsk, onClose }: { id: number; onAsk: (t: TeacherCard) => void; onClose: () => void }) {
  const { api } = useSession();
  const [t, setT] = useState<TeacherInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.old<{ teacher: TeacherInfo }>(`/api/tutoring/teachers/${id}`).then((d) => setT(d.teacher)).catch((e) => setErr(e instanceof Error ? e.message : 'Couldn’t load.'));
  }, [api, id]);
  if (!t) return <View><PanelHead title="Teacher" onClose={onClose} />{err ? <Text style={type.small}>{err}</Text> : <ActivityIndicator color={palette.blue} style={{ margin: 20 }} />}</View>;
  const rows: [IconName, string, string][] = [
    ['book', 'Subjects', t.subjects.join(', ') || '–'], ['layers', 'Grades', t.levels?.join(', ') || '–'],
    ['award', 'Qualifications', t.qualifications?.join(', ') || '–'], ['briefcase', 'Teaching on Eschool', t.experience_label || '–'],
    ['message', 'Answers requests in about', t.response_hours != null ? `${t.response_hours} hours` : '–'],
  ];
  return (
    <View style={{ gap: 12 }}>
      <PanelHead title={t.name} sub={t.headline} onClose={onClose} />
      {t.bio ? <View style={styles.noteBox}><Text style={styles.body}>{t.bio}</Text></View> : null}
      {rows.map(([icon, label, value]) => (
        <View key={label} style={styles.infoRow}>
          <Icon name={icon} size={17} color={palette.blue} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoLabel}>{label}</Text>
            <Text style={type.small}>{value}</Text>
          </View>
        </View>
      ))}
      <View style={[styles.row, { justifyContent: 'flex-end' }]}>
        <Btn kind="ghost" title="Close" onPress={onClose} />
        {t.accepting ? <Btn icon="arrowRight" title="Ask for lessons" onPress={() => onAsk(t)} /> : null}
      </View>
    </View>
  );
}

function Ask({ teacher, subjects, meId, onDone, onClose }: { teacher: TeacherCard; subjects: string[]; meId: number; onDone: () => void; onClose: () => void }) {
  const { api } = useSession();
  const [subject, setSubject] = useState(subjects[0] ?? '');
  const [week, setWeek] = useState(1);
  const [times, setTimes] = useState('');
  const [goals, setGoals] = useState('');
  const [message, setMessage] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<'subject' | 'week' | null>(null);
  const send = async () => {
    setBusy(true);
    setMsg('Sending…');
    try {
      await api.old('/api/tutoring', {
        method: 'POST',
        body: { teacher_id: teacher.id, child_id: meId, subject, mode: 'online', sessions_per_week: week, preferred_times: times.trim(), goals: goals.trim(), message: message.trim() },
      });
      onDone();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <PanelHead title={`Ask ${teacher.name} for lessons`} sub="The teacher replies here. Once they accept, you pay for lessons through Eschool." onClose={onClose} />
      {pick === 'subject' ? subjects.map((s) => <ChoiceRow key={s} title={s} selected={subject === s} onPress={() => { setSubject(s); setPick(null); }} />) : null}
      {pick === 'week' ? [1, 2, 3, 4, 5, 6, 7].map((n) => <ChoiceRow key={n} title={n === 7 ? '7 (every day)' : String(n)} selected={week === n} onPress={() => { setWeek(n); setPick(null); }} />) : null}
      {!pick ? (
        <>
          <Text style={styles.label}>Subject *</Text>
          <Choice label={subject || 'Choose'} onPress={() => setPick('subject')} wide />
          <Text style={styles.label}>Lessons a week</Text>
          <Choice label={week === 7 ? '7 (every day)' : String(week)} onPress={() => setPick('week')} wide />
          <Text style={styles.label}>When suits you *</Text>
          <TextInput value={times} onChangeText={setTimes} maxLength={160} placeholder="e.g. Weekdays 5–6 pm, Saturday morning" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="When suits you" />
          <Text style={styles.label}>What you want help with</Text>
          <TextInput value={goals} onChangeText={setGoals} maxLength={300} placeholder="e.g. Quadratic equations before my exam" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="What you want help with" />
          <Text style={styles.label}>Message to the teacher</Text>
          <TextInput value={message} onChangeText={setMessage} maxLength={800} multiline style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]} accessibilityLabel="Message to the teacher" />
          {msg ? <Text style={[type.small, msg !== 'Sending…' && { color: palette.danger }]} accessibilityLiveRegion="polite">{msg}</Text> : null}
          <View style={[styles.row, { justifyContent: 'flex-end' }]}>
            <Btn kind="ghost" title="Cancel" onPress={onClose} />
            <Btn icon="arrowRight" title="Send request" disabled={busy} onPress={() => void send()} />
          </View>
        </>
      ) : null}
    </View>
  );
}

export function Pay({ eng, options: o, packs, onDone, onClose }: { eng: Engagement; options: PayOptions; packs: number[]; onDone: (t: string) => void; onClose: () => void }) {
  const { api } = useSession();
  const [pack, setPack] = useState(packs.includes(4) ? 4 : packs[0]);
  const [ref, setRef] = useState('');
  const [phone, setPhone] = useState('');
  const [phone2, setPhone2] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const online = o.card || o.mpesa_prompt;
  const amount = pack * (eng.rate || 0);
  const where = o.paybill ? `Paybill ${o.paybill}, account ${o.account_name}` : o.till ? `Till number ${o.till}` : '';

  const payCode = async () => {
    setBusy(true);
    setMsg('Sending…');
    try {
      await api.old(`/api/tutoring/${eng.id}/pay`, { method: 'POST', body: { sessions: pack, reference: ref.trim(), phone: phone.trim() } });
      onDone('Payment sent. Eschool checks it, then your teacher books the lessons.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };
  const payOnline = async (method: 'mpesa' | 'card') => {
    setBusy(true);
    setMsg('Starting…');
    try {
      const d = await api.old<{ redirect?: string; phone?: string; payment_id?: number }>(`/api/tutoring/${eng.id}/pay/online`, { method: 'POST', body: { method, sessions: pack, phone: phone2.trim() } });
      if (d.redirect) {
        await WebBrowser.openBrowserAsync(d.redirect);
        onDone('When the card payment is done, it shows here.');
        return;
      }
      setMsg(`Check your phone (${d.phone}) and enter your M-Pesa PIN…`);
      for (let i = 0; i < 24; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const s = await api.old<{ status: string; note?: string }>(`/api/tutoring/payments/${d.payment_id}/status`);
        if (s.status === 'confirmed') return onDone('Paid. Your teacher can now book your lessons.');
        if (s.status === 'failed' || s.status === 'cancelled') throw new Error(s.note || 'The payment didn’t go through.');
      }
      throw new Error('No answer from M-Pesa yet. If you paid, it will show here soon.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <PanelHead title={`Pay for ${eng.subject} lessons`} sub={`with ${eng.teacher.name} · ${money(eng.rate, o.currency)} a lesson`} onClose={onClose} />
      <Text style={styles.label}>How many lessons</Text>
      <View style={styles.packs}>
        {packs.map((n) => (
          <Pressable key={n} onPress={() => { tap('select'); setPack(n); }} accessibilityRole="button" accessibilityState={{ selected: pack === n }} style={[styles.pack, pack === n && styles.packOn]}>
            <Text style={[styles.packN, pack === n && { color: palette.blue }]}>{n}</Text>
            <Text style={type.small}>{money(n * (eng.rate || 0), o.currency)}</Text>
          </Pressable>
        ))}
      </View>
      {online ? (
        <>
          <Text style={styles.label}>Pay now</Text>
          <View style={styles.row}>
            {o.mpesa_prompt ? <Btn kind="ghost" icon="phone" title="M-Pesa prompt on my phone" disabled={busy} onPress={() => void payOnline('mpesa')} /> : null}
            {o.card ? <Btn kind="ghost" icon="coins" title="Card" disabled={busy} onPress={() => void payOnline('card')} /> : null}
          </View>
          {o.mpesa_prompt ? <TextInput value={phone2} onChangeText={setPhone2} inputMode="tel" placeholder="Phone for the M-Pesa prompt, e.g. 0712 345 678" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Phone for the M-Pesa prompt" /> : null}
        </>
      ) : null}
      {o.ready ? (
        <>
          <Text style={styles.label}>{online ? 'Or pay first, then enter the M-Pesa code' : 'Pay with M-Pesa'}</Text>
          <View style={styles.hintBlue}>
            <Text style={styles.body}>Pay {money(amount, o.currency)} with M-Pesa to {where}. Then type the M-Pesa code from the confirmation message below. Eschool checks it {o.confirm_time || ''}.</Text>
          </View>
          <Text style={styles.label}>M-Pesa code</Text>
          <TextInput value={ref} onChangeText={(v) => setRef(v.toUpperCase())} maxLength={12} autoCapitalize="characters" placeholder="e.g. SJK3H7XQ2P" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="M-Pesa code" />
          <Text style={styles.label}>Phone that paid</Text>
          <TextInput value={phone} onChangeText={setPhone} inputMode="tel" maxLength={15} style={styles.input} accessibilityLabel="Phone that paid" />
        </>
      ) : (
        <Text style={type.small}>Paying with an M-Pesa code is not set up yet.</Text>
      )}
      {msg ? <Text style={[type.small, !/…$/.test(msg) && { color: palette.danger }]} accessibilityLiveRegion="polite">{msg}</Text> : null}
      <View style={[styles.row, { justifyContent: 'flex-end' }]}>
        <Btn kind="ghost" title="Cancel" onPress={onClose} />
        {o.ready ? <Btn icon="check" title="Send code for checking" disabled={busy} onPress={() => void payCode()} /> : null}
      </View>
    </View>
  );
}

export function End({ eng, cur, onDone, onClose }: { eng: Engagement; cur?: string; onDone: (t: string) => void; onClose: () => void }) {
  const { api } = useSession();
  const [pv, setPv] = useState<{ taught: number; booked: number; refund_lessons: number; refund_amount: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.old<typeof pv>(`/api/tutoring/${eng.id}/end-preview`).then(setPv).catch(() => {});
  }, [api, eng.id]);
  const go = async () => {
    setBusy(true);
    setMsg('Ending…');
    try {
      const d = await api.old<{ refund_lessons?: number; refund_amount?: number }>(`/api/tutoring/${eng.id}/cancel`, { method: 'POST' });
      onDone(`Lessons ended.${d.refund_lessons ? ` ${money(d.refund_amount, cur)} will be sent back to you.` : ''}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <PanelHead title={`Are you sure you want to end lessons with ${eng.teacher.name}?`} sub="You can end lessons at any time. Your child is told." onClose={onClose} />
      <InfoRow icon="checkCircle" title={`${pv ? pv.taught : '–'} lesson${pv && pv.taught === 1 ? '' : 's'} taught`} text={`${eng.teacher.name} keeps the money for these.`} />
      <InfoRow icon="calendar" title={`${pv ? pv.booked : '–'} booked lesson${pv && pv.booked === 1 ? '' : 's'}`} text="Cancelled." />
      <InfoRow
        icon="refresh"
        title={pv && pv.refund_lessons ? `${money(pv.refund_amount, cur)} back to you` : 'Nothing to refund'}
        text={pv && pv.refund_lessons ? `For ${pv.refund_lessons} paid lesson${pv.refund_lessons === 1 ? '' : 's'} not taught. Eschool sends it back and tells you when it’s done.` : 'Every paid lesson was used.'}
      />
      {msg ? <Text style={type.small}>{msg}</Text> : null}
      <View style={[styles.row, { justifyContent: 'flex-end' }]}>
        <Btn kind="ghost" title="Keep lessons" onPress={onClose} />
        <Btn kind="danger" title="End lessons" disabled={busy} onPress={() => void go()} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- small parts
function InfoRow({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={styles.infoRow}>
      <Icon name={icon} size={17} color={palette.blue} />
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{title}</Text>
        <Text style={type.small}>{text}</Text>
      </View>
    </View>
  );
}
function Avatar({ url, name }: { url?: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  const src = absolute(url);
  return (
    <View style={styles.avatar}>
      {src && !broken ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(true)} /> : <Text style={styles.avatarText}>{initialsOf(name)}</Text>}
    </View>
  );
}
function Stat({ v, l }: { v: string; l: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.statV}>{v}</Text>
      <Text style={[type.small, { fontSize: 11.5, textAlign: 'center' }]}>{l}</Text>
    </View>
  );
}
function Choice({ label, onPress, on, wide }: { label: string; onPress: () => void; on?: boolean; wide?: boolean }) {
  return (
    <Pressable onPress={() => { tap('light'); onPress(); }} accessibilityRole="button" style={[styles.choice, on && { backgroundColor: palette.blueSoft, borderColor: 'transparent' }, wide && { alignSelf: 'stretch' }]}>
      <Text style={[styles.choiceText, on && { color: palette.blue }, wide && { flex: 1 }]} numberOfLines={1}>{label}</Text>
      <Icon name="chevronRight" size={13} color={palette.inkFaint} />
    </Pressable>
  );
}
function Btn({ title, onPress, kind = 'primary', icon, small, disabled, label }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'white' | 'danger'; icon?: IconName; small?: boolean; disabled?: boolean; label?: string;
}) {
  const bg = { primary: palette.blue, ghost: palette.paper, white: '#fff', danger: palette.danger }[kind];
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : palette.ink;
  return (
    <Tap
      onPress={() => { tap('light'); onPress(); }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={({ pressed }) => [styles.btn, small && styles.btnSmall, { backgroundColor: bg }, disabled && { opacity: 0.5 }]}
    >
      {icon ? <Icon name={icon} size={small ? 14 : 16} color={fg} stroke={2} /> : null}
      <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>
    </Tap>
  );
}
function Empty({ icon, title, text, action, onAction }: { icon: IconName; title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={24} color={palette.blue} />
      <Text style={styles.name}>{title}</Text>
      <Text style={[type.small, { textAlign: 'center' }]}>{text}</Text>
      {action && onAction ? <Btn small title={action} onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', borderRadius: 16, padding: 18, gap: 6, marginTop: 4 },
  kicker: { ...type.overline, textTransform: 'uppercase', color: '#C2622D' },
  heroTitle: { fontFamily: font.textHeavy, fontSize: 19, lineHeight: 24, color: palette.ink },
  heroText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginBottom: 6 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  sec: { fontFamily: font.textBold, fontSize: 15, color: palette.ink, marginTop: 4 },
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: 'transparent' },
  top: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: palette.lilac, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarText: { fontFamily: font.textBold, fontSize: 17, color: '#6A55C8' },
  name: { fontFamily: font.textBold, fontSize: 16.5, color: palette.ink },
  pill: { alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3, marginTop: 6 },
  pillText: { fontFamily: font.textBold, fontSize: 11.5 },
  price: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  hint: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: palette.paper, borderRadius: 12, padding: 10 },
  hintBlue: { backgroundColor: palette.sky, borderRadius: 12, padding: 12 },
  noteBox: { backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  stats: { flexDirection: 'row', backgroundColor: palette.paper, borderRadius: 16, paddingVertical: 10 },
  statV: { fontFamily: font.display, fontSize: 18, color: palette.ink },
  lesson: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 8 },
  lessonSt: { fontFamily: font.textBold, fontSize: 12, color: palette.inkSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: palette.paper, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: font.textBold, fontSize: 12, color: palette.inkSoft },
  why: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: palette.lilac, borderRadius: 12, padding: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.surface, borderRadius: 12, borderWidth: 1.5, borderColor: palette.lineStrong, paddingHorizontal: 14, height: 50 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, color: palette.ink, height: '100%' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  choiceText: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 44, paddingHorizontal: 16, borderRadius: radii.button },
  btnSmall: { height: 36, paddingHorizontal: 12, borderRadius: 12 },
  btnText: { fontFamily: font.textBold, fontSize: 14.5 },
  empty: { alignItems: 'center', gap: 8, padding: 28, backgroundColor: palette.surface, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: palette.lineStrong },
  scrim: { flex: 1, backgroundColor: 'rgba(15,22,38,0.45)', justifyContent: 'flex-end' },
  panel: { backgroundColor: palette.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, padding: 20, maxHeight: '92%' },
  panelTitle: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink },
  close: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center' },
  infoRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  infoLabel: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  label: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink, marginTop: 2 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46 },
  packs: { flexDirection: 'row', gap: 8 },
  pack: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line },
  packOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  packN: { fontFamily: font.display, fontSize: 20, color: palette.ink },
});
