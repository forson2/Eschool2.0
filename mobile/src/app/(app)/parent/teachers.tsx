import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Bar, IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { Kid, Tile } from '@/components/parent/parts';
import { useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';

import { About, End, PanelHead, PanelModal, Pay, type Engagement as BaseEng, type PayOptions, type TeacherCard } from '../teachers';
import { bgc, fgc } from '@/lib/appearance';

type Teacher = TeacherCard & { rating_avg: number; rating_count: number; live_classes: number; has_profile?: boolean };
type Child = { id: number; name: string; first_name: string; grade?: string; avatar_url?: string | null; subjects: { name: string; progress: number }[] };
type Session = {
  id: number; starts_at: string; status: string; minutes?: number; topic?: string; outcome?: string; teacher_notes?: string; homework?: string;
  parent_report?: string; parent_rating?: number | null; together_seconds?: number;
};
type Payment = { id: number; status: string; sessions: number; reference: string; amount: number; method?: string; receipt?: string; note?: string; created_at: string };
type Eng = Omit<BaseEng, 'sessions' | 'payments' | 'teacher'> & {
  teacher: { id: number; name: string; avatar_url?: string | null }; child: { id: number; name: string; first_name: string };
  session_minutes: number; preferred_times: string; goals?: string; created_at: string; responded_at?: string | null; ended_at?: string | null;
  sessions_booked: number; attended: number; avg_session_rating: number | null; sessions?: Session[]; payments?: Payment[];
  interaction?: { messages: number; from_teacher?: number; from_child?: number; calls: { count: number; minutes: number }; last_message?: string | null };
  grade_change?: { name: string; before: { letter: string; percent: number } | null; now: { letter: string; percent: number } | null; change: number | null } | null;
};
type Event = { student_id: number; start: string; minutes?: number; title: string; teacher: string; location?: string; notes?: string; kind_label?: string };
type LogItem = { type: 'message' | 'call'; from: 'teacher' | 'child'; text?: string; kind?: string; answered?: boolean; minutes?: number; at: string };
type Panel =
  | { kind: 'about'; id: number }
  | { kind: 'request'; t: Teacher }
  | { kind: 'pay'; e: Eng }
  | { kind: 'end'; e: Eng }
  | { kind: 'log'; e: Eng }
  | { kind: 'report'; s: Session }
  | { kind: 'review'; t: { id: number; name: string } };

const money = (n: number | null | undefined, cur = 'KES') => `${cur} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const WHEN: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
const dt = (iso?: string | null, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', o);
};
function ago(iso: string | null | undefined, now: number) {
  if (!iso) return 'never';
  const s = (now - new Date(iso).getTime()) / 1000;
  if (Number.isNaN(s)) return '';
  if (s < 120) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
const checking = (e: Eng) => (e.payments ?? []).some((p) => p.status === 'pending');
const paidFor = (e: Eng) => e.sessions_paid > 0 || (e.payments ?? []).some((p) => p.status === 'confirmed' || p.status === 'pending');
const spentOn = (e: Eng) => (e.payments ?? []).filter((p) => p.status === 'confirmed').reduce((a, p) => a + Number(p.amount || 0), 0);
const nextOf = (list: Eng[]) =>
  list.flatMap((e) => e.sessions ?? []).filter((s) => s.status === 'scheduled').sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
const needsAction = (e: Eng) => (e.status === 'accepted' && !checking(e)) || (e.status === 'active' && e.sessions_left === 0 && !e.sessions_booked && !checking(e));
const STATUS_LABEL: Record<string, string> = { pending: 'Waiting for teacher', accepted: 'Accepted · pay to start', active: 'Teaching', ended: 'Ended', declined: 'Declined', cancelled: 'Withdrawn' };
const TONE: Record<string, [string, string]> = {
  pending: [palette.butter, '#9A6A10'], accepted: [palette.sky, '#2F6FC2'], active: [palette.mint, '#1F8A6A'], ended: [palette.paper, palette.inkMuted],
  declined: [palette.dangerSoft, palette.danger], cancelled: [palette.paper, palette.inkMuted],
};
const KID_COLORS = ['#4361ee', '#db2777', '#0d9488', '#ea580c', '#7c3aed', '#0891b2'];

/** What a lesson's state reads as, as on the old page (Booked, Taught, didn't join, the teacher didn't come). */
function lessonState(s: Session, e: Eng, now: number): ['ok' | 'abs' | 'bad' | 'next' | 'gray', string] {
  const first = e.child.first_name;
  const mins = s.together_seconds ? Math.round(s.together_seconds / 60) : null;
  if (s.status === 'scheduled') {
    const diff = new Date(s.starts_at).getTime() - now;
    if (diff < -(s.minutes || 60) * 60000) return ['gray', 'Waiting for the check'];
    if (diff <= 0) return ['next', 'On now'];
    if (diff < 24 * 3600000) return ['next', diff < 3600000 ? `In ${Math.max(1, Math.round(diff / 60000))} min` : `In ${Math.round(diff / 3600000)} h`];
    return ['next', 'Booked'];
  }
  if (s.status === 'cancelled') return ['gray', 'Cancelled'];
  if (s.status === 'review') return ['gray', 'Being checked'];
  if (s.outcome === 'learner_absent' || (s.status === 'missed' && s.outcome !== 'not_taught' && s.outcome !== 'refund')) return ['abs', `${first} didn't join`];
  if (s.status === 'missed' || s.outcome === 'not_taught' || s.outcome === 'refund') return ['bad', "Teacher didn't come"];
  if (s.outcome === 'moved') return ['gray', 'Moved'];
  return ['ok', `Taught${mins ? ` · ${mins} min` : ''}`];
}
const STATE_TONE: Record<string, [string, string]> = {
  ok: [palette.mint, '#1F8A6A'], abs: [palette.butter, '#9A6A10'], bad: [palette.dangerSoft, palette.danger], next: [palette.sky, '#2F6FC2'], gray: [palette.paper, palette.inkMuted],
};

/** A parent's Teachers: find a teacher for each child, request and pay for lessons, follow every lesson, and manage hired teachers. */
export default function ParentTeachers() {
  const { api } = useSession();
  const toast = useToast();
  const { confirm, element: confirmEl } = useConfirm();
  const [teachers, setTeachers] = useState<Teacher[] | null>(null);
  const [kids, setKids] = useState<Child[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [eng, setEng] = useState<Eng[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [payOpt, setPayOpt] = useState<PayOptions | null>(null);
  const [packs, setPacks] = useState<number[]>([1, 4, 8, 12]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'find' | 'mine' | 'sessions' | 'manage'>('find');
  const [childSel, setChildSel] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [subj, setSubj] = useState('');
  const [minR, setMinR] = useState(0);
  const [sort, setSort] = useState('match');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [week, setWeek] = useState(0);
  const [ttKid, setTtKid] = useState<number | null>(null);
  const [monPair, setMonPair] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([
        api.old<{ teachers: Teacher[]; children: Child[]; subjects: string[] }>('/api/tutoring/teachers'),
        api.old<{ engagements: Eng[]; events: Event[]; payment: PayOptions; packs: number[] }>('/api/tutoring'),
      ])
        .then(([t, m]) => {
          setTeachers(t.teachers ?? []);
          setKids(t.children ?? []);
          setSubjects(t.subjects ?? []);
          setChildSel((c) => c ?? t.children?.[0]?.id ?? null);
          setEng(m.engagements ?? []);
          setEvents(m.events ?? []);
          setPayOpt(m.payment);
          setPacks(m.packs?.length ? m.packs : [1, 4, 8, 12]);
          setNow(Date.now());
          setError(null);
        })
        .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load teachers")),
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const kid = kids.find((k) => k.id === childSel);
  const all = eng.flatMap((e) => e.sessions ?? []);
  const active = eng.filter((e) => e.status === 'active').length;
  const upcoming = all.filter((s) => s.status === 'scheduled').length;
  const done = all.filter((s) => s.status === 'completed').length;
  const action = eng.filter(needsAction).length;
  const openCount = eng.filter((e) => ['pending', 'accepted', 'active'].includes(e.status)).length;
  const paidTeachers = new Set(eng.filter((e) => e.status === 'active').map((e) => e.teacher.id)).size;
  const matchOf = (t: Teacher) => (childSel != null ? t.matches?.[String(childSel)] : undefined) ?? { score: 0, reasons: [] };
  const cur = payOpt?.currency ?? 'KES';

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      const r = (await fn()) as { message?: string } | undefined;
      toast.show(r?.message || ok);
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const withdraw = async (e: Eng) => {
    const a = await confirm({ title: 'Are you sure you want to withdraw this request?', message: 'The teacher will be told. Nothing has been charged.', confirm: 'Withdraw', danger: true });
    if (a.ok) await act(() => api.old(`/api/tutoring/${e.id}/cancel`, { method: 'POST' }), 'Request withdrawn.');
  };
  const cancelLesson = async (s: Session) => {
    const a = await confirm({
      title: 'Cancel this lesson?',
      message: 'Nothing is lost: the lesson goes back to your paid lessons, and the teacher books another time. Lessons can be cancelled up to 2 hours before they start.',
      confirm: 'Cancel lesson',
      danger: true,
    });
    if (a.ok) await act(() => api.old(`/api/tutoring/sessions/${s.id}/cancel`, { method: 'POST' }), 'Lesson cancelled.');
  };
  const rate = (s: Session, n: number) => act(() => api.old(`/api/tutoring/sessions/${s.id}/feedback`, { method: 'POST', body: { rating: n } }), 'Thanks, rating saved.');
  const openRequest = (teacherId: number) => {
    if (!kids.length) {
      setTab('find');
      return toast.show('Link a child first, then you can request a teacher for them.', true);
    }
    const t = teachers?.find((x) => x.id === teacherId);
    if (t) setPanel({ kind: 'request', t });
  };
  const lessonsFor = (e: Eng) => {
    setMonPair(e.id);
    setTtKid(null);
    setTab('sessions');
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Teachers" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <Text style={styles.lead}>Find the right teacher for each child, hire them for private lessons, and follow every session, message and call between them.</Text>
        <View style={styles.tiles}>
          <Tile value={teachers ? String(active) : '-'} label="Active teachers" bg={palette.mint} />
          <Tile value={teachers ? String(upcoming) : '-'} label="Upcoming lessons" bg={palette.sky} />
          <Tile value={teachers ? String(done) : '-'} label="Lessons done" bg={palette.lilac} />
          <Tile value={teachers ? String(action) : '-'} label="Need your action" bg={palette.butter} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {([['find', 'search', 'Find teachers', 0], ['mine', 'users', 'My teachers', openCount], ['sessions', 'calendar', 'Lessons', upcoming], ['manage', 'sliders', 'Manage teachers', paidTeachers]] as const).map(([k, icon, label, n]) => {
            const on = tab === k;
            return (
              <Pressable key={k} onPress={() => { tap('select'); setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} style={[styles.tab, on && styles.tabOn]}>
                <Icon name={icon} size={15} color={on ? '#fff' : palette.inkSoft} />
                <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{label}</Text>
                {n ? <Text style={[styles.count, on && { backgroundColor: bgc('rgba(255,255,255,0.22)'), color: fgc('#fff') }]}>{n}</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>
        {!teachers && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} /> : null}
        {error ? <Text style={[type.small, { color: palette.danger, marginTop: 12 }]}>{error}</Text> : null}

        {teachers && tab === 'find' ? (
          <>
            <Surface style={{ padding: 16, gap: 12, marginTop: 14 }}>
              {!kids.length ? (
                <Empty icon="userPlus" title="Link a child first" text="Teachers are matched to your child's courses and progress. Link your child's account to see the best teachers for them.">
                  <PillButton label="Link a child" onPress={() => router.push((pageByKey('parent-link')?.to ?? '/') as never)} />
                </Empty>
              ) : (
                <>
                  <Text style={styles.cardTitle}>Finding teachers for</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {kids.map((c) => {
                      const on = c.id === childSel;
                      return (
                        <Pressable key={c.id} onPress={() => { tap('select'); setChildSel(c.id); }} accessibilityRole="button" accessibilityState={{ selected: on }} aria-pressed={on} style={[styles.kidChip, on && styles.kidChipOn]}>
                          <Kid c={c} size={28} />
                          <Text style={[styles.kidChipText, on && { color: palette.blue }]}>{c.first_name}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  {kid?.subjects.length ? (
                    <>
                      {kid.subjects.slice().sort((a, b) => a.progress - b.progress).map((s) => (
                        <View key={s.name} style={{ gap: 5 }}>
                          <View style={styles.between}>
                            <Text style={styles.rowName}>{s.name}{s.progress < 40 ? <Text style={styles.warnTag}>  Needs help</Text> : null}</Text>
                            <Text style={styles.rowName}>{s.progress}%</Text>
                          </View>
                          <Bar value={s.progress} color={s.progress >= 70 ? palette.teal : s.progress < 40 ? palette.amber : palette.blue} />
                        </View>
                      ))}
                      <Text style={type.small}>Teachers are ranked for {kid.first_name}{kid.grade ? ` (${kid.grade})` : ''}: subjects where they need help count most, then ratings and teaching record.</Text>
                    </>
                  ) : kid ? (
                    <Text style={type.small}>{kid.first_name} hasn&apos;t started a course yet, so teachers are ranked by rating and teaching record for now.</Text>
                  ) : null}
                </>
              )}
            </Surface>
            <View style={styles.search}>
              <Icon name="search" size={17} color={palette.inkMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search by name or subject" placeholderTextColor={palette.inkFaint} style={styles.searchInput} accessibilityLabel="Search teachers" />
            </View>
            <Chips value={subj} onChange={setSubj} items={[['', 'All subjects'], ...subjects.map((s) => [s, s] as [string, string])]} />
            <Chips value={String(minR)} onChange={(v) => setMinR(Number(v))} items={[['0', 'Any rating'], ['4.5', '4.5 stars and up'], ['4', '4 stars and up'], ['3', '3 stars and up']]} />
            <Chips value={sort} onChange={setSort} items={[['match', 'Best match'], ['rating', 'Highest Eschool score'], ['price_low', 'Price: low to high'], ['price_high', 'Price: high to low'], ['experience', 'Most lessons taught']]} />
            {(() => {
              const t0 = q.trim().toLowerCase();
              const list = teachers
                .filter((t) => (!t0 || `${t.name} ${t.subjects.join(' ')} ${t.headline}`.toLowerCase().includes(t0)) && (!subj || t.subjects.some((s) => s.toLowerCase() === subj.toLowerCase())) && (!minR || (t.rating_avg || 0) >= minR))
                .sort((a, b) =>
                  sort === 'rating' ? (b.score || 0) - (a.score || 0) || b.rating_count - a.rating_count
                  : sort === 'price_low' ? (a.rate || 1e9) - (b.rate || 1e9)
                  : sort === 'price_high' ? (b.rate || 0) - (a.rate || 0)
                  : sort === 'experience' ? b.sessions_done - a.sessions_done
                  : matchOf(b).score - matchOf(a).score || b.rating_avg - a.rating_avg,
                );
              if (!list.length)
                return (
                  <Surface style={{ marginTop: 12 }}>
                    <Empty icon="users" title={teachers.length ? 'No teachers match' : 'No teachers yet'} text={teachers.length ? 'Try another subject or clear the filters.' : 'Teachers appear here once they join Eschool.'} />
                  </Surface>
                );
              const RANK: Record<string, number> = { accepted: 3, pending: 2, active: 1 };
              const hired: Record<number, Eng> = {};
              for (const e of eng) if (RANK[e.status] && (!hired[e.teacher.id] || RANK[e.status] > RANK[hired[e.teacher.id].status])) hired[e.teacher.id] = e;
              return list.map((t) => {
                const m = matchOf(t);
                const he = hired[t.id];
                return (
                  <Surface key={t.id} style={{ padding: 16, gap: 10, marginTop: 12 }}>
                    <View testID="teacher-card" style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                      <Kid c={{ id: t.id, name: t.name, avatar_url: t.avatar_url }} size={48} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.cardTitle} numberOfLines={1}>{t.name}</Text>
                        <Text style={type.small} numberOfLines={2}>{t.headline}</Text>
                        <Text style={styles.rating}>★ {t.rating_count ? `${(t.rating_avg || 0).toFixed(1)} / 5` : '0.0 / 5'} <Text style={type.small}>({t.rating_count ? `${t.rating_count} rating${t.rating_count === 1 ? '' : 's'}` : 'no ratings yet'})</Text></Text>
                      </View>
                    </View>
                    {kids.length ? (
                      <View style={styles.match}>
                        <View style={styles.between}>
                          <Text style={styles.rowName}>Match for {kid?.first_name ?? 'your child'}</Text>
                          <Text style={styles.rowName}>{m.score}%</Text>
                        </View>
                        <Bar value={m.score} color={m.score >= 60 ? palette.teal : palette.blue} />
                        {m.reasons.slice(0, 2).map((r) => <Text key={r} style={type.small}>• {r}</Text>)}
                      </View>
                    ) : null}
                    <View style={styles.tags}>
                      {t.subjects.length ? t.subjects.slice(0, 5).map((s) => <Text key={s} style={styles.tag}>{s}</Text>) : <Text style={[styles.tag, { color: palette.inkMuted }]}>Subjects not listed yet</Text>}
                      {he ? <Text style={[styles.tag, { backgroundColor: palette.butter, color: fgc('#9A6A10') }]}>{he.status === 'active' ? 'Teaching your child' : he.status === 'accepted' ? 'Accepted, pay to start' : 'Request sent'}</Text> : null}
                    </View>
                    <View style={styles.facts}>
                      <Fact v={String(t.sessions_done)} l="Lessons taught" />
                      <Fact v={t.attendance_rate == null ? '-' : `${t.attendance_rate}%`} l="Lessons held" />
                      <Fact v={String(t.live_classes)} l="Live classes" />
                    </View>
                    <View style={styles.between}>
                      <Text style={styles.price}>{t.rate ? <>{money(t.rate, cur)} <Text style={type.small}>/ lesson</Text></> : <Text style={type.small}>Price set on request</Text>}</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <PillButton label="Profile" tone="quiet" onPress={() => setPanel({ kind: 'about', id: t.id })} />
                        {he?.status === 'accepted' && checking(he) ? <PillButton label="Payment being checked" tone="quiet" onPress={() => setTab('mine')} />
                          : he?.status === 'accepted' ? <PillButton label="Accepted · Pay" onPress={() => setPanel({ kind: 'pay', e: he })} />
                          : he?.status === 'pending' ? <PillButton label="Request sent" tone="quiet" onPress={() => setTab('mine')} />
                          : he?.status === 'active' ? <PillButton label="Your teacher" tone="quiet" onPress={() => setTab('mine')} />
                          : !t.accepting ? <PillButton label="Not taking students" tone="quiet" disabled onPress={() => {}} />
                          : <PillButton label="Request" onPress={() => openRequest(t.id)} />}
                      </View>
                    </View>
                  </Surface>
                );
              });
            })()}
          </>
        ) : null}

        {teachers && tab === 'mine' ? (
          eng.length ? (
            ([
              ['Needs your action', eng.filter(needsAction)],
              ['Payment being checked', eng.filter((e) => e.status === 'accepted' && checking(e))],
              ['Teaching now', eng.filter((e) => e.status === 'active' && !needsAction(e))],
              ['Waiting for a reply', eng.filter((e) => e.status === 'pending')],
              ['Past', eng.filter((e) => ['ended', 'declined', 'cancelled'].includes(e.status))],
            ] as [string, Eng[]][])
              .filter(([, l]) => l.length)
              .map(([title, l]) => (
                <View key={title}>
                  <Text style={styles.section}>{title} · {l.length}</Text>
                  {l.map((e) => (
                    <EngCard
                      key={e.id}
                      e={e}
                      cur={cur}
                      now={now}
                      onPay={() => setPanel({ kind: 'pay', e })}
                      onLog={() => setPanel({ kind: 'log', e })}
                      onLessons={() => lessonsFor(e)}
                      onProfile={() => setPanel({ kind: 'about', id: e.teacher.id })}
                      onWithdraw={() => void withdraw(e)}
                      onEnd={() => setPanel({ kind: 'end', e })}
                      onAgain={() => openRequest(e.teacher.id)}
                    />
                  ))}
                </View>
              ))
          ) : (
            <Surface style={{ marginTop: 14 }}>
              <Empty icon="users" title="No teachers yet" text="Find a teacher who fits your child, send a request, and follow their lessons here.">
                <PillButton label="Find teachers" onPress={() => setTab('find')} />
              </Empty>
            </Surface>
          )
        ) : null}

        {teachers && tab === 'sessions' ? (
          <Lessons
            eng={eng}
            events={events}
            week={week}
            setWeek={setWeek}
            ttKid={ttKid}
            setTtKid={setTtKid}
            monPair={monPair}
            setMonPair={setMonPair}
            now={now}
            onCancel={(s) => void cancelLesson(s)}
            onRate={(s, n) => void rate(s, n)}
            onReport={(s) => setPanel({ kind: 'report', s })}
            onLog={(e) => setPanel({ kind: 'log', e })}
            onFind={() => setTab('find')}
          />
        ) : null}

        {teachers && tab === 'manage' ? (
          <Manage
            eng={eng}
            cur={cur}
            now={now}
            onPay={(e) => setPanel({ kind: 'pay', e })}
            onLessons={lessonsFor}
            onLog={(e) => setPanel({ kind: 'log', e })}
            onEnd={(e) => setPanel({ kind: 'end', e })}
            onProfile={(id) => setPanel({ kind: 'about', id })}
            onReview={(t) => setPanel({ kind: 'review', t })}
            onRequest={openRequest}
            onFind={() => setTab('find')}
          />
        ) : null}
      </ScrollView>

      <PanelModal panel={panel} onClose={() => setPanel(null)}>
        {panel?.kind === 'about' ? (
          <About id={panel.id} onClose={() => setPanel(null)} onAsk={(t) => { setPanel(null); openRequest(t.id); }} />
        ) : panel?.kind === 'request' ? (
          <RequestForm
            t={panel.t}
            kids={kids}
            subjects={subjects}
            start={childSel}
            cur={cur}
            onClose={() => setPanel(null)}
            onDone={async (msg) => {
              setPanel(null);
              toast.show(msg);
              setTab('mine');
              await load();
            }}
          />
        ) : panel?.kind === 'pay' && payOpt ? (
          <Pay eng={panel.e} options={payOpt} packs={packs} onClose={() => setPanel(null)} onDone={async (t) => { setPanel(null); toast.show(t); await load(); }} />
        ) : panel?.kind === 'end' ? (
          <End eng={panel.e} cur={cur} onClose={() => setPanel(null)} onDone={async (t) => { setPanel(null); toast.show(t); await load(); }} />
        ) : panel?.kind === 'log' ? (
          <Log e={panel.e} onClose={() => setPanel(null)} />
        ) : panel?.kind === 'report' ? (
          <Report s={panel.s} onClose={() => setPanel(null)} onDone={async () => { setPanel(null); toast.show('Report sent. An admin will look into it.'); await load(); }} />
        ) : panel?.kind === 'review' ? (
          <Review t={panel.t} onClose={() => setPanel(null)} onDone={async () => { setPanel(null); toast.show('Thank you, your review is saved.'); await load(); }} />
        ) : null}
      </PanelModal>
      {confirmEl}
      {toast.element}
    </View>
  );
}

function EngCard({ e, cur, now, onPay, onLog, onLessons, onProfile, onWithdraw, onEnd, onAgain }: {
  e: Eng; cur: string; now: number; onPay: () => void; onLog: () => void; onLessons: () => void; onProfile: () => void; onWithdraw: () => void; onEnd: () => void; onAgain: () => void;
}) {
  const chk = checking(e);
  const STEP: Record<string, number> = { pending: 1, accepted: 2, active: 4, ended: 4, declined: 2, cancelled: 1 };
  let idx = STEP[e.status] || 1;
  if (chk && e.status === 'accepted') idx = 3;
  const bad = e.status === 'declined' || e.status === 'cancelled';
  const label = chk && e.status === 'accepted' ? 'Payment being checked' : STATUS_LABEL[e.status];
  const [bg, fg] = TONE[e.status] ?? TONE.ended;
  const used = e.sessions_used;
  const paid = e.sessions_paid;
  const ix = e.interaction ?? { messages: 0, calls: { count: 0, minutes: 0 } };
  const up = nextOf([e]);
  const waiting = (e.payments ?? []).filter((p) => p.status === 'pending');
  const lessonsOn = ['active', 'ended', 'accepted'].includes(e.status);
  return (
    <Surface style={{ padding: 16, gap: 12, marginBottom: 12 }}>
      <View testID="engagement" style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <Kid c={{ id: e.teacher.id, name: e.teacher.name, avatar_url: e.teacher.avatar_url }} size={44} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={styles.cardTitle}>{e.teacher.name}</Text>
          <Text style={[styles.pill, { alignSelf: 'flex-start', backgroundColor: bg, color: fg, marginVertical: 2 }]}>{label}</Text>
          <Text style={type.small}>{e.subject} for <Text style={styles.bold}>{e.child.name}</Text>{e.rate ? ` · ${money(e.rate, cur)} a lesson` : ''}</Text>
          <Text style={type.small}>{e.preferred_times}{e.goals ? ` · Goal: ${e.goals}` : ''}</Text>
        </View>
      </View>
      <View style={styles.steps}>
        {['Requested', e.status === 'declined' ? 'Declined' : 'Accepted', 'Paid', 'Learning'].map((s, i) => {
          const on = i < idx;
          const isBad = bad && i === idx - 1;
          return (
            <View key={s} style={styles.step}>
              <View style={[styles.stepBar, on && { backgroundColor: isBad ? palette.danger : palette.blue }]} />
              <Text style={[styles.stepText, on && { color: isBad ? palette.danger : palette.ink }]}>{s}</Text>
            </View>
          );
        })}
      </View>
      {e.status === 'accepted' ? (
        <Callout icon="bulb">
          <Text style={styles.bold}>{e.teacher.name} accepted</Text> at {money(e.rate, cur)} per {e.session_minutes} min lesson.{e.teacher_note ? ` "${e.teacher_note}"` : ''}
          {chk ? ' Your payment is being checked by Eschool; lessons start once it is confirmed.' : ' Pay for lessons so they can start.'}
        </Callout>
      ) : null}
      {e.status === 'pending' ? <Callout icon="clock" warn>Sent {ago(e.created_at, now)}. You&apos;ll get a notification when {e.teacher.name} replies.</Callout> : null}
      {e.status === 'declined' ? <Callout icon="xCircle" warn>{e.teacher.name} can&apos;t take this on{e.teacher_note ? `: "${e.teacher_note}"` : '.'} Try another teacher.</Callout> : null}
      {e.status === 'active' && e.sessions_left === 0 && !e.sessions_booked ? <Callout icon="coins" warn>All paid lessons have been used. Pay for more to keep going.</Callout> : null}
      {waiting.length ? (
        <Callout icon="clock">
          {waiting.map((p) => `${money(p.amount, cur)} for ${p.sessions} lesson${p.sessions > 1 ? 's' : ''} (code ${p.reference})`).join(', ')} waiting to be confirmed.
        </Callout>
      ) : null}
      {lessonsOn ? (
        <View style={{ gap: 8 }}>
          <View style={styles.box}>
            <View style={styles.between}><Text style={styles.boxH}>Lessons</Text><Text style={type.small}>{used} of {paid} used</Text></View>
            <Bar value={paid ? Math.round((used / paid) * 100) : 0} color={paid && used / paid >= 0.8 ? palette.amber : palette.blue} />
            <Row k="Booked" v={String(e.sessions_booked)} />
            <Row k="Left to book" v={String(e.sessions_left)} />
            <Row k="Next lesson" v={up ? dt(up.starts_at, WHEN) : 'Not booked'} />
          </View>
          <View style={styles.box}>
            <Text style={styles.boxH}>How it&apos;s going</Text>
            <Row k="Attended" v={`${e.attended} / ${used}`} />
            <Row k="Your lesson rating" v={e.avg_session_rating ? `${e.avg_session_rating} / 5` : '-'} />
            <Row k="Lessons a week" v={String(e.sessions_per_week)} />
          </View>
          <View style={styles.box}>
            <Text style={styles.boxH}>Contact with {e.child.first_name}</Text>
            <Row k="Messages" v={String(ix.messages)} />
            <Row k="Teacher / child" v={`${ix.from_teacher || 0} / ${ix.from_child || 0}`} />
            <Row k="Calls" v={`${ix.calls.count}${ix.calls.minutes ? ` · ${ix.calls.minutes} min` : ''}`} />
            <Row k="Last message" v={ago(ix.last_message, now)} />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(e.status === 'accepted' && !chk) || e.status === 'active' ? <PillButton label={e.status === 'accepted' ? 'Pay to start' : 'Pay for more lessons'} onPress={onPay} /> : null}
        {lessonsOn ? <PillButton label="Messages & calls" tone="soft" onPress={onLog} /> : null}
        {lessonsOn ? <PillButton label="Lessons" tone="soft" onPress={onLessons} /> : null}
        <PillButton label="Profile" tone="quiet" onPress={onProfile} />
        {e.status === 'active' || e.status === 'accepted' ? <PillButton label="Message teacher" tone="quiet" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(e.teacher.id) } })} /> : null}
        {e.status === 'pending' || e.status === 'accepted' ? <PillButton label="Withdraw" tone="danger" onPress={onWithdraw} /> : null}
        {e.status === 'active' ? <PillButton label="End lessons" tone="danger" onPress={onEnd} /> : null}
        {['declined', 'cancelled', 'ended'].includes(e.status) ? <PillButton label="Request again" tone="soft" onPress={onAgain} /> : null}
      </View>
    </Surface>
  );
}

function Lessons({ eng, events, week, setWeek, ttKid, setTtKid, monPair, setMonPair, now, onCancel, onRate, onReport, onLog, onFind }: {
  eng: Eng[]; events: Event[]; week: number; setWeek: (n: number) => void; ttKid: number | null; setTtKid: (n: number | null) => void;
  monPair: number | null; setMonPair: (n: number) => void; now: number; onCancel: (s: Session) => void; onRate: (s: Session, n: number) => void;
  onReport: (s: Session) => void; onLog: (e: Eng) => void; onFind: () => void;
}) {
  const kids: Record<number, string> = {};
  for (const e of eng) kids[e.child.id] = e.child.first_name;
  const ids = Object.keys(kids).map(Number);
  const color = (id: number) => KID_COLORS[Math.max(0, ids.indexOf(id)) % KID_COLORS.length];
  const base = new Date(now || 0);
  const ws = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7) + week * 7);
  const we = new Date(ws);
  we.setDate(we.getDate() + 7);
  const last = new Date(we);
  last.setDate(last.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const timeOf = (d: Date) => d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
  type Item = { d: Date; s?: Session; e?: Eng; v?: Event };
  const items: Item[] = [];
  for (const e of eng) {
    if (ttKid != null && e.child.id !== ttKid) continue;
    for (const s of e.sessions ?? []) {
      const d = new Date(s.starts_at);
      if (d >= ws && d < we) items.push({ d, s, e });
    }
  }
  for (const v of events) {
    if (ttKid != null && v.student_id !== ttKid) continue;
    const d = new Date(v.start);
    if (d >= ws && d < we) items.push({ d, v });
  }
  items.sort((a, b) => a.d.getTime() - b.d.getTime());
  const pairs = eng.filter((e) => ['active', 'ended', 'accepted'].includes(e.status));
  const pairId = monPair && pairs.some((e) => e.id === monPair) ? monPair : (pairs.find((e) => e.status === 'active') ?? pairs[0])?.id;
  const e = pairs.find((x) => x.id === pairId);
  return (
    <>
      <Surface style={{ padding: 16, gap: 10, marginTop: 14 }}>
        <View style={styles.between}>
          <Text style={styles.cardTitle}>Timetable</Text>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Pressable onPress={() => { tap('select'); setWeek(week - 1); }} accessibilityRole="button" accessibilityLabel="Previous week" style={styles.nav}><Icon name="chevronLeft" size={17} color={palette.ink} stroke={2.2} /></Pressable>
            <Pressable onPress={() => { tap('select'); setWeek(week + 1); }} accessibilityRole="button" accessibilityLabel="Next week" style={styles.nav}><Icon name="chevronRight" size={17} color={palette.ink} stroke={2.2} /></Pressable>
          </View>
        </View>
        <View style={styles.between}>
          <Text style={type.small}>{ws.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – {last.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
          {week !== 0 ? <PillButton label="This week" tone="quiet" onPress={() => setWeek(0)} /> : null}
        </View>
        {ids.length > 1 ? (
          <Chips value={ttKid == null ? '' : String(ttKid)} onChange={(v) => setTtKid(v ? Number(v) : null)} items={[['', 'All children'], ...ids.map((id) => [String(id), kids[id]] as [string, string])]} />
        ) : null}
        {Array.from({ length: 7 }, (_, i) => {
          const day = new Date(ws);
          day.setDate(ws.getDate() + i);
          const mine = items.filter((x) => same(x.d, day));
          const today = same(day, base);
          return (
            <View key={i} style={[styles.day, today && { borderColor: palette.blue }]}>
              <Text style={[styles.dayN, today && { color: palette.blue }]}>{day.toLocaleDateString('en-GB', { weekday: 'short' })} {day.getDate()}{today ? ' · today' : ''}</Text>
              {mine.length ? (
                mine.map((x, k) => {
                  if (x.v) {
                    const gone = x.d.getTime() + (x.v.minutes || 60) * 60000 < now;
                    return (
                      <View key={k} style={[styles.ls, { borderLeftColor: color(x.v.student_id) }, gone && { opacity: 0.6 }]}>
                        <Text style={styles.rowName}>{timeOf(x.d)} · {x.v.title}</Text>
                        <Text style={type.small}>{x.v.teacher} · {kids[x.v.student_id] ?? 'Your child'} · {x.v.minutes || 60} min</Text>
                        {x.v.location ? <Text style={type.small}>Where: {x.v.location}</Text> : null}
                        <Text style={[styles.pill, { alignSelf: 'flex-start', backgroundColor: palette.paper, color: palette.inkMuted }]}>{x.v.kind_label || 'Event'}{gone ? ' · ended' : ''}</Text>
                      </View>
                    );
                  }
                  const s = x.s as Session;
                  const en = x.e as Eng;
                  const st = lessonState(s, en, now);
                  const [bg, fg] = STATE_TONE[st[0]];
                  const canCancel = s.status === 'scheduled' && x.d.getTime() - now > 2 * 3600000;
                  return (
                    <View key={k} style={[styles.ls, { borderLeftColor: color(en.child.id) }, s.status !== 'scheduled' && { opacity: 0.75 }]}>
                      <Text style={styles.rowName}>{timeOf(x.d)} · {en.subject}</Text>
                      <Text style={type.small}>{en.teacher.name} · {en.child.first_name}{s.topic ? ` · Topic: ${s.topic}` : ''}</Text>
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <Text style={[styles.pill, { backgroundColor: bg, color: fg }]}>{st[1]}</Text>
                        {canCancel ? <Pressable onPress={() => onCancel(s)} accessibilityRole="button"><Text style={styles.link}>Cancel</Text></Pressable> : null}
                      </View>
                    </View>
                  );
                })
              ) : (
                <Text style={type.small}>Nothing.</Text>
              )}
            </View>
          );
        })}
        <Text style={type.small}>
          {items.length
            ? `The teacher sets the times, and you are told when something is added or changed. ${ids.length > 1 ? 'Your children see' : `${kids[ids[0]] ?? 'Your child'} sees`} the same lessons on their Schedule.`
            : events.length || eng.some((x) => (x.sessions ?? []).length) ? 'No lessons this week.' : 'Lessons show here once a teacher you hired books them.'}
        </Text>
      </Surface>

      <Surface style={{ padding: 16, gap: 12, marginTop: 14 }}>
        <Text style={styles.cardTitle}>How the teaching is going</Text>
        {!e ? (
          <Empty icon="users" title="No teacher yet" text="Once you hire a teacher, you can follow every lesson here: what was taught, attendance, notes, homework and how the grade changes.">
            <PillButton label="Find a teacher" onPress={onFind} />
          </Empty>
        ) : (
          <Monitor e={e} pairs={pairs} setPair={setMonPair} now={now} onRate={onRate} onCancel={onCancel} onReport={onReport} onLog={onLog} />
        )}
      </Surface>
    </>
  );
}

function Monitor({ e, pairs, setPair, now, onRate, onCancel, onReport, onLog }: {
  e: Eng; pairs: Eng[]; setPair: (id: number) => void; now: number; onRate: (s: Session, n: number) => void; onCancel: (s: Session) => void; onReport: (s: Session) => void; onLog: (e: Eng) => void;
}) {
  const first = e.child.first_name;
  const tfirst = e.teacher.name.split(' ')[0];
  const ss = (e.sessions ?? []).slice();
  const states = ss.map((s) => lessonState(s, e, now)[0]);
  const taught = ss.filter((s) => s.status === 'completed' && s.outcome !== 'learner_absent').length;
  const kidMissed = states.filter((x) => x === 'abs').length;
  const tMissed = states.filter((x) => x === 'bad').length;
  const since = e.responded_at || e.created_at;
  const done = ss.filter((s) => s.status !== 'scheduled' && s.status !== 'cancelled').sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(-10);
  const nxt = ss.filter((s) => s.status === 'scheduled').sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const g = e.grade_change;
  const log = ss.filter((s) => s.status !== 'cancelled').sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const report = () => {
    const L: string[] = [`Eschool lessons report: ${e.teacher.name} teaching ${e.child.name} (${e.subject})`, `Date: ${new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, ''];
    const c = { ok: 0, abs: 0, bad: 0 } as Record<string, number>;
    for (const s of ss) {
      const k = lessonState(s, e, now)[0];
      if (k in c) c[k]++;
    }
    L.push(`Lessons taught: ${c.ok}   ${first} missed: ${c.abs}   Teacher missed: ${c.bad}   Paid, still to come: ${(e.sessions_left || 0) + (e.sessions_booked || 0)}`);
    if (g) L.push(`${g.name} grade: before lessons ${g.before ? `${g.before.letter} (${g.before.percent}%)` : '-'}, now ${g.now ? `${g.now.letter} (${g.now.percent}%)` : '-'}`);
    L.push('', 'LESSONS');
    for (const s of ss.slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
      if (s.status === 'cancelled') continue;
      L.push(`- ${dt(s.starts_at, WHEN)}: ${lessonState(s, e, now)[1]}${s.topic ? ` | Topic: ${s.topic}` : ''}${s.teacher_notes ? ` | Notes: ${s.teacher_notes}` : ''}${s.homework ? ` | Homework: ${s.homework}` : ''}${s.parent_rating ? ` | Your rating: ${s.parent_rating}/5` : ''}`);
    }
    void Share.share({ title: `lessons-${first}-${e.subject}`, message: L.join('\n') });
  };
  const SQ: Record<string, string> = { ok: palette.teal, abs: palette.amber, bad: palette.danger };
  return (
    <>
      {pairs.length > 1 ? (
        <Chips value={String(e.id)} onChange={(v) => setPair(Number(v))} items={pairs.map((x) => [String(x.id), `${x.teacher.name.split(' ')[0]} · ${x.child.first_name} · ${x.subject}`] as [string, string])} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Kid c={{ id: e.teacher.id, name: e.teacher.name, avatar_url: e.teacher.avatar_url }} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowName}>{e.teacher.name} teaching {first}</Text>
          <Text style={type.small}>
            {e.subject}{since ? ` · since ${dt(since, { day: 'numeric', month: 'short' })}` : ''} · {e.sessions_per_week} lesson{e.sessions_per_week === 1 ? '' : 's'} a week{e.status === 'ended' ? ' · ended' : ''}
          </Text>
        </View>
      </View>
      <View style={styles.facts}>
        <Fact v={String(taught)} l="Lessons taught" />
        <Fact v={String(kidMissed)} l={`${first} missed`} />
        <Fact v={String(tMissed)} l="Teacher missed" />
        <Fact v={String((e.sessions_left || 0) + (e.sessions_booked || 0))} l="Paid, still to come" />
      </View>
      <Text style={styles.sub}>Last {done.length || ''} lesson{done.length === 1 ? '' : 's'}</Text>
      {done.length || nxt ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {done.map((s) => <View key={s.id} accessibilityLabel={lessonState(s, e, now)[1]} style={[styles.sq, { backgroundColor: SQ[lessonState(s, e, now)[0]] ?? palette.inkFaint }]} />)}
          {nxt ? <View accessibilityLabel="Next lesson" style={[styles.sq, { backgroundColor: palette.surface, borderWidth: 2, borderColor: palette.blue }]} /> : null}
        </View>
      ) : (
        <Text style={type.small}>No lessons yet.</Text>
      )}
      {g ? (
        <View style={styles.box}>
          <Text style={styles.boxH}>{first}&apos;s {g.name} grade</Text>
          <Text style={styles.body}>
            Before lessons: <Text style={styles.bold}>{g.before ? `${g.before.letter} ${g.before.percent}%` : 'no results'}</Text> → Now: <Text style={styles.bold}>{g.now ? `${g.now.letter} ${g.now.percent}%` : 'no results'}</Text>
            {g.change !== null ? <Text style={{ color: g.change > 0 ? '#1F8A6A' : g.change < 0 ? palette.danger : palette.inkMuted, fontFamily: font.textBold }}>  {g.change > 0 ? '+' : ''}{g.change} points</Text> : null}
          </Text>
          <Text style={type.small}>From {first}&apos;s {g.name} module tests and quizzes on Eschool.{g.now ? '' : ` It shows once ${first} takes a test or quiz in this course.`}</Text>
        </View>
      ) : null}
      <Text style={styles.sub}>Lesson by lesson</Text>
      {log.length ? (
        log.map((s) => {
          const st = lessonState(s, e, now);
          const [bg, fg] = STATE_TONE[st[0]];
          return (
            <View key={s.id} style={styles.gi}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.rowName, { flex: 1 }]}>{dt(s.starts_at, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
                <Text style={[styles.pill, { backgroundColor: bg, color: fg }]}>{st[1]}</Text>
              </View>
              {s.status === 'scheduled' ? (
                <Text style={type.small}>{new Date(s.starts_at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' })} · {s.minutes || 60} min{s.topic ? ` · Topic: ${s.topic}` : ''}</Text>
              ) : (
                <>
                  {s.topic ? <Text style={styles.body}><Text style={styles.bold}>Topic:</Text> {s.topic}</Text> : null}
                  {s.teacher_notes ? <Text style={styles.body}><Text style={styles.bold}>{tfirst}&apos;s notes:</Text> {s.teacher_notes}</Text> : null}
                  {s.homework ? <Text style={styles.body}><Text style={styles.bold}>Homework:</Text> {s.homework}</Text> : null}
                  {!s.topic && !s.teacher_notes && !s.homework && st[0] === 'ok' ? <Text style={type.small}>No notes from the teacher for this lesson.</Text> : null}
                  {s.parent_report ? <Text style={styles.body}><Text style={styles.bold}>You reported:</Text> {s.parent_report}</Text> : null}
                </>
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {s.status === 'completed' ? (
                  <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel="Rate this lesson">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Pressable key={n} onPress={() => onRate(s, n)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Rate ${n} out of 5`}>
                        <Text style={[styles.star, (s.parent_rating || 0) >= n && { color: palette.amber }]}>★</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {s.status === 'scheduled' && new Date(s.starts_at).getTime() - now > 2 * 3600000 ? <PillButton label="Cancel" tone="quiet" onPress={() => onCancel(s)} /> : null}
                {s.status !== 'scheduled' && !s.parent_report ? <PillButton label="Report a problem" tone="quiet" onPress={() => onReport(s)} /> : null}
              </View>
            </View>
          );
        })
      ) : (
        <Text style={type.small}>{tfirst} books the lessons from the ones you paid for. Each one shows here with what happened.</Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <PillButton label={`Message ${tfirst}`} tone="quiet" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(e.teacher.id) } })} />
        <PillButton label="Messages & calls" tone="quiet" onPress={() => onLog(e)} />
        <PillButton label="Download report" tone="quiet" onPress={report} />
      </View>
    </>
  );
}

function Manage({ eng, cur, now, onPay, onLessons, onLog, onEnd, onProfile, onReview, onRequest, onFind }: {
  eng: Eng[]; cur: string; now: number; onPay: (e: Eng) => void; onLessons: (e: Eng) => void; onLog: (e: Eng) => void; onEnd: (e: Eng) => void;
  onProfile: (id: number) => void; onReview: (t: { id: number; name: string }) => void; onRequest: (id: number) => void; onFind: () => void;
}) {
  const [openPays, setOpenPays] = useState<number | null>(null);
  const list = eng.filter(paidFor);
  if (!list.length)
    return (
      <Surface style={{ marginTop: 14 }}>
        <Empty icon="sliders" title="No teachers to manage yet" text="Once you pay a teacher for lessons, you can follow their lessons, payments and contact with your child here.">
          <PillButton label="Find teachers" onPress={onFind} />
        </Empty>
      </Surface>
    );
  const by = new Map<number, { teacher: Eng['teacher']; engs: Eng[] }>();
  for (const e of list) {
    if (!by.has(e.teacher.id)) by.set(e.teacher.id, { teacher: e.teacher, engs: [] });
    by.get(e.teacher.id)?.engs.push(e);
  }
  const live = list.filter((e) => e.status === 'active' || e.status === 'accepted');
  const nx = nextOf(live);
  const groups = [...by.values()].sort((a, b) => Number(b.engs.some((e) => e.status !== 'ended')) - Number(a.engs.some((e) => e.status !== 'ended')));
  const supportTo = pageByKey('parent-support')?.to ?? '/';
  return (
    <>
      <Text style={[styles.body, { marginTop: 14 }]}>Teachers you have paid to teach your children: their lessons, what you have paid, and how it&apos;s going.</Text>
      <View style={[styles.tiles, { marginTop: 10 }]}>
        <Tile value={String(groups.filter((g) => g.engs.some((e) => e.status === 'active')).length)} label="Teaching now" bg={palette.mint} />
        <Tile value={String(new Set(live.map((e) => e.child.id)).size)} label="Children with a teacher" bg={palette.sky} />
        <Tile value={money(list.reduce((a, e) => a + spentOn(e), 0), cur)} label="Paid in total" bg={palette.lilac} />
        <Tile value={String(live.reduce((a, e) => a + e.sessions_left + e.sessions_booked, 0))} label="Paid lessons still to come" bg={palette.butter} />
        <Tile value={nx ? dt(nx.starts_at, { weekday: 'short', day: 'numeric', month: 'short' }) : 'None booked'} label="Next lesson" bg={palette.peach} />
      </View>
      {groups.map(({ teacher: t, engs }) => {
        const paid = engs.reduce((a, e) => a + e.sessions_paid, 0);
        const used = engs.reduce((a, e) => a + e.sessions_used, 0);
        const attended = engs.reduce((a, e) => a + (e.attended || 0), 0);
        const rated = engs.filter((e) => e.avg_session_rating);
        const rating = rated.length ? (rated.reduce((a, e) => a + Number(e.avg_session_rating), 0) / rated.length).toFixed(1) : null;
        const lastMsg = engs.map((e) => e.interaction?.last_message).filter(Boolean).sort().pop();
        const spent = engs.reduce((a, e) => a + spentOn(e), 0);
        const activeNow = engs.some((e) => e.status === 'active');
        const chk = engs.some(checking);
        const curE = engs.filter((e) => e.status !== 'ended');
        const past = engs.filter((e) => e.status === 'ended');
        const lbl = (l: Eng[]) => l.map((e) => `${e.child.first_name} ${e.subject}`).join(', ');
        const who = `${curE.length ? `Teaching ${lbl(curE)}` : `Taught ${lbl(past)}`}${curE.length && past.length ? ` · earlier: ${lbl(past)}` : ''}`;
        const pays = engs.flatMap((e) => (e.payments ?? []).filter((p) => p.status !== 'started' && p.status !== 'failed').map((p) => ({ p, e }))).sort((a, b) => String(b.p.created_at).localeCompare(String(a.p.created_at)));
        const [pbg, pfg] = activeNow ? TONE.active : chk ? TONE.accepted : TONE.ended;
        return (
          <Surface key={t.id} style={{ padding: 16, gap: 12, marginTop: 14 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Kid c={{ id: t.id, name: t.name, avatar_url: t.avatar_url }} size={44} />
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.cardTitle}>{t.name}</Text>
                  <Text style={[styles.pill, { backgroundColor: pbg, color: pfg }]}>{activeNow ? 'Teaching' : chk ? 'Payment being checked' : 'Finished'}</Text>
                </View>
                <Text style={type.small}>{who}</Text>
              </View>
            </View>
            <View style={styles.facts}>
              <Fact v={money(spent, cur)} l="Paid" />
              <Fact v={`${used} / ${paid}`} l="Lessons used" />
              <Fact v={used ? `${Math.round((attended / used) * 100)}%` : '-'} l="Your child attended" />
            </View>
            <View style={styles.facts}>
              <Fact v={rating ? `${rating} / 5` : '-'} l="Your lesson rating" />
              <Fact v={lastMsg ? ago(lastMsg, now) : 'never'} l="Last message" />
            </View>
            <Text style={styles.sub}>Lessons</Text>
            {engs.map((e) => {
              const pct = e.sessions_paid ? Math.round((e.sessions_used / e.sessions_paid) * 100) : 0;
              const n = nextOf([e]);
              const c = checking(e);
              return (
                <View key={e.id} style={styles.box}>
                  <View style={styles.between}>
                    <Text style={styles.rowName}>{e.child.name} · {e.subject}</Text>
                    <Text style={type.small}>{e.rate ? `${money(e.rate, cur)} a lesson` : ''}</Text>
                  </View>
                  <Text style={type.small}>
                    {e.sessions_used} of {e.sessions_paid} paid lessons used · {e.sessions_booked} booked · {e.sessions_left} left to book
                    {e.status === 'ended' ? ` · ended ${dt(e.ended_at)}` : n ? ` · next ${dt(n.starts_at, WHEN)}` : ''}
                  </Text>
                  <Bar value={pct} color={pct >= 80 && e.status === 'active' ? palette.amber : palette.blue} />
                  {c ? <Callout icon="clock">Your latest payment is being checked by Eschool.</Callout> : e.status === 'active' && e.sessions_left === 0 && !e.sessions_booked ? <Callout icon="coins" warn>All paid lessons are used. Pay for more to keep going.</Callout> : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {e.status === 'active' && !c ? <PillButton label="Pay for more" onPress={() => onPay(e)} /> : null}
                    {e.status === 'accepted' && !c ? <PillButton label="Pay to start" onPress={() => onPay(e)} /> : null}
                    <PillButton label="Lessons" tone="soft" onPress={() => onLessons(e)} />
                    <PillButton label="Messages & calls" tone="soft" onPress={() => onLog(e)} />
                    {e.status === 'active' ? <PillButton label="End lessons" tone="danger" onPress={() => onEnd(e)} /> : null}
                  </View>
                </View>
              );
            })}
            <Pressable onPress={() => { tap('select'); setOpenPays(openPays === t.id ? null : t.id); }} accessibilityRole="button" accessibilityState={{ expanded: openPays === t.id }} style={styles.between}>
              <Text style={styles.rowName}>Payments ({pays.length}) · {money(spent, cur)} confirmed</Text>
              <Icon name={openPays === t.id ? 'x' : 'plus'} size={15} color={palette.inkMuted} />
            </Pressable>
            {openPays === t.id
              ? pays.map(({ p, e }) => (
                  <View key={p.id} style={styles.payRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{e.child.first_name} · {e.subject} · {p.sessions} lesson{p.sessions === 1 ? '' : 's'}</Text>
                      <Text style={type.small}>
                        {dt(p.created_at)} · {money(p.amount, cur)} · {({ stripe: 'Card', mpesa_stk: 'M-Pesa prompt' } as Record<string, string>)[p.method ?? ''] || 'M-Pesa code'} · {p.receipt || (p.method === 'stripe' ? '-' : p.reference)}
                      </Text>
                      {p.status === 'rejected' && p.note ? <Text style={type.small}>{p.note}</Text> : null}
                    </View>
                    <Text style={[styles.pill, p.status === 'confirmed' ? { backgroundColor: palette.mint, color: fgc('#1F8A6A') } : p.status === 'pending' ? { backgroundColor: palette.butter, color: fgc('#9A6A10') } : { backgroundColor: palette.dangerSoft, color: palette.danger }]}>
                      {({ confirmed: 'Confirmed', pending: 'Being checked', rejected: 'Not confirmed' } as Record<string, string>)[p.status] ?? p.status}
                    </Text>
                  </View>
                ))
              : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <PillButton label="Profile" tone="quiet" onPress={() => onProfile(t.id)} />
              <PillButton label="Message" tone="quiet" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(t.id) } })} />
              <PillButton label="Review teacher" tone="quiet" onPress={() => onReview(t)} />
              <PillButton label="Another subject or child" tone="quiet" onPress={() => onRequest(t.id)} />
              <PillButton label="Report a problem" tone="quiet" onPress={() => router.push(supportTo as never)} />
            </View>
          </Surface>
        );
      })}
    </>
  );
}

/** Ask a teacher to teach one of the children. */
function RequestForm({ t, kids, subjects, start, cur, onClose, onDone }: {
  t: Teacher; kids: Child[]; subjects: string[]; start: number | null; cur: string; onClose: () => void; onDone: (msg: string) => Promise<void>;
}) {
  const { api } = useSession();
  const [child, setChild] = useState<number>(start ?? kids[0]?.id ?? 0);
  const c = kids.find((k) => k.id === child);
  const weak = (c?.subjects ?? []).slice().sort((a, b) => a.progress - b.progress).map((s) => s.name);
  const list = (t.subjects.length ? t.subjects.slice() : subjects.slice()).sort((a, b) => {
    const ia = weak.indexOf(a);
    const ib = weak.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const [subject, setSubject] = useState(list[0] ?? '');
  const [week, setWeek] = useState(2);
  const [times, setTimes] = useState('');
  const [startDate, setStartDate] = useState('');
  const [goals, setGoals] = useState('');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!times.trim()) return setNote('Say which times suit you.');
    setBusy(true);
    setNote('Sending…');
    try {
      await api.old('/api/tutoring', {
        method: 'POST',
        body: { teacher_id: t.id, child_id: child, subject, mode: 'online', sessions_per_week: week, preferred_times: times.trim(), start_date: startDate.trim(), goals: goals.trim(), message: message.trim() },
      });
      await onDone(`${t.name} has been asked to teach ${c?.first_name ?? 'your child'} ${subject}. You'll get a notification when they reply. Nothing is paid until they accept.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <PanelHead title={`Request lessons with ${t.name}`} sub={t.rate ? `${money(t.rate, cur)} a lesson · lessons happen in an Eschool call` : 'The teacher sets the price when accepting'} onClose={onClose} />
      {kids.length > 1 ? (
        <>
          <Text style={styles.label}>Child</Text>
          <Chips value={String(child)} onChange={(v) => setChild(Number(v))} items={kids.map((k) => [String(k.id), `${k.name}${k.grade ? ` · ${k.grade}` : ''}`] as [string, string])} />
        </>
      ) : null}
      <Text style={styles.label}>Subject</Text>
      <Chips
        value={subject}
        onChange={setSubject}
        items={list.map((s) => {
          const p = c?.subjects.find((x) => x.name === s);
          return [s, `${s}${p ? ` (${p.progress}% done)` : ''}`] as [string, string];
        })}
      />
      <Text style={styles.label}>Lessons a week</Text>
      <Chips value={String(week)} onChange={(v) => setWeek(Number(v))} items={[1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), n === 7 ? '7 (every day)' : String(n)] as [string, string])} />
      <Text style={styles.label}>Times that suit you</Text>
      <TextInput value={times} onChangeText={setTimes} maxLength={160} placeholder="e.g. Weekdays after 5 pm, Saturday morning" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Times that suit you" />
      <Text style={styles.label}>Start from <Text style={type.small}>(optional)</Text></Text>
      <TextInput value={startDate} onChangeText={(v) => setStartDate(v.replace(/[^\d-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Start from" />
      <Text style={styles.label}>What should your child achieve?</Text>
      <TextInput value={goals} onChangeText={setGoals} maxLength={300} placeholder="e.g. Pass the end-of-term maths exam" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="What should your child achieve" />
      <Text style={styles.label}>Message to the teacher <Text style={type.small}>(optional)</Text></Text>
      <TextInput value={message} onChangeText={setMessage} maxLength={800} multiline style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]} accessibilityLabel="Message to the teacher" />
      <View style={styles.est}>
        <Text style={type.small}>{t.rate ? `${week} lesson${week > 1 ? 's' : ''} a week, about 4 weeks` : 'Price'}</Text>
        <Text style={styles.estV}>{t.rate ? `${money(t.rate * week * 4, cur)} / month` : 'Set by the teacher'}</Text>
      </View>
      <Text style={type.small}>You only pay after the teacher accepts. The teacher can&apos;t see your phone number or email.</Text>
      {note ? <Text style={[type.small, note !== 'Sending…' && { color: palette.danger }]} accessibilityLiveRegion="polite">{note}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
        <PillButton label="Cancel" tone="quiet" onPress={onClose} />
        <PillButton label="Send request" onPress={() => void send()} disabled={busy} />
      </View>
    </View>
  );
}

/** Every message and call between the teacher and the child. */
function Log({ e, onClose }: { e: Eng; onClose: () => void }) {
  const { api } = useSession();
  const [items, setItems] = useState<LogItem[] | null>(null);
  const [f, setF] = useState('all');
  useEffect(() => {
    api.old<{ items: LogItem[] }>(`/api/tutoring/${e.id}/interactions`).then((r) => setItems(r.items ?? [])).catch(() => setItems([]));
  }, [api, e.id]);
  const list = (items ?? []).filter((x) => f === 'all' || x.type === f).slice().reverse();
  return (
    <View style={{ gap: 10 }}>
      <PanelHead title="Messages and calls" sub={`${e.teacher.name} and ${e.child.first_name}`} onClose={onClose} />
      <Chips value={f} onChange={setF} items={[['all', 'All'], ['message', 'Messages'], ['call', 'Calls']]} />
      {!items ? (
        <ActivityIndicator color={palette.blue} />
      ) : list.length ? (
        list.map((x, i) => {
          const who = x.from === 'teacher' ? e.teacher.name : e.child.first_name;
          const at = dt(x.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          return x.type === 'call' ? (
            <View key={i} style={styles.callRow}>
              <Icon name={x.kind === 'video' ? 'video' : 'phone'} size={15} color={palette.inkSoft} />
              <Text style={type.small}>{who} called · {x.answered ? `${x.minutes} min` : 'not answered'} · {at}</Text>
            </View>
          ) : (
            <View key={i} style={[styles.msg, x.from === 'teacher' ? styles.msgT : styles.msgC]}>
              <Text style={styles.msgWho}>{who}</Text>
              <Text style={styles.body}>{x.text}</Text>
              <Text style={styles.msgAt}>{at}</Text>
            </View>
          );
        })
      ) : (
        <Text style={type.small}>Nothing yet.</Text>
      )}
      <Text style={type.small}>Your child was told that you can see their messages and calls with teachers you hire. If anything worries you, use Report a problem on a lesson.</Text>
    </View>
  );
}

function Report({ s, onClose, onDone }: { s: Session; onClose: () => void; onDone: () => Promise<void> }) {
  const { api } = useSession();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <PanelHead title="Report a problem" onClose={onClose} />
      <Text style={styles.body}>Tell Eschool what went wrong with this lesson. An admin will look into it. The teacher is not shown your report.</Text>
      <TextInput value={text} onChangeText={setText} maxLength={1000} multiline style={[styles.input, { minHeight: 100, textAlignVertical: 'top' }]} accessibilityLabel="What went wrong" />
      {note ? <Text style={[type.small, { color: palette.danger }]}>{note}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
        <PillButton label="Cancel" tone="quiet" onPress={onClose} />
        <PillButton
          label="Send report"
          disabled={busy}
          onPress={async () => {
            if (text.trim().length < 5) return setNote('Tell us a little more.');
            setBusy(true);
            try {
              await api.old(`/api/tutoring/sessions/${s.id}/feedback`, { method: 'POST', body: { report: text.trim() } });
              await onDone();
            } catch (e) {
              setNote(e instanceof Error ? e.message : 'Please try again.');
              setBusy(false);
            }
          }}
        />
      </View>
    </View>
  );
}

function Review({ t, onClose, onDone }: { t: { id: number; name: string }; onClose: () => void; onDone: () => Promise<void> }) {
  const { api } = useSession();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <PanelHead title={`Review ${t.name}`} sub="Your review shows on the teacher's profile." onClose={onClose} />
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => { tap('select'); setStars(n); }} accessibilityRole="button" accessibilityLabel={`${n} out of 5`} hitSlop={4}>
            <Text style={[styles.star, { fontSize: 30 }, stars >= n && { color: palette.amber }]}>★</Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={text} onChangeText={setText} maxLength={600} multiline placeholder="What was good, and what could be better?" placeholderTextColor={palette.inkFaint} style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]} accessibilityLabel="Your review" />
      {note ? <Text style={[type.small, { color: palette.danger }]}>{note}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
        <PillButton label="Cancel" tone="quiet" onPress={onClose} />
        <PillButton
          label="Save review"
          disabled={busy}
          onPress={async () => {
            if (!stars) return setNote('Pick a rating.');
            setBusy(true);
            try {
              await api.old(`/api/users/${t.id}/ratings`, { method: 'POST', body: { stars, comment: text.trim() } });
              await onDone();
            } catch (e) {
              setNote(e instanceof Error ? e.message : 'Please try again.');
              setBusy(false);
            }
          }}
        />
      </View>
    </View>
  );
}

function Chips({ value, onChange, items }: { value: string; onChange: (v: string) => void; items: [string, string][] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
      {items.map(([k, l]) => {
        const on = value === k;
        return (
          <Pressable key={k || 'all'} onPress={() => { tap('select'); onChange(k); }} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.chip, on && styles.chipOn]}>
            <Text style={[styles.chipText, on && { color: palette.blue }]}>{l}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
function Fact({ v, l }: { v: string; l: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${l}: ${v}`}>
      <Text style={styles.factV} numberOfLines={1}>{v}</Text>
      <Text style={styles.factL} numberOfLines={2}>{l}</Text>
    </View>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.between}>
      <Text style={type.small}>{k}</Text>
      <Text style={styles.rowV}>{v}</Text>
    </View>
  );
}
function Callout({ icon, warn, children }: { icon: IconName; warn?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.callout, warn && { backgroundColor: palette.butter }]}>
      <Icon name={icon} size={16} color={warn ? '#9A6A10' : '#2F6FC2'} />
      <Text style={[styles.body, { flex: 1, fontSize: 13.5, lineHeight: 19 }]}>{children}</Text>
    </View>
  );
}
function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <IconBadge name={icon} size={46} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  tabs: { gap: 6, marginTop: 18, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  count: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted, backgroundColor: palette.paper, minWidth: 20, textAlign: 'center', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, overflow: 'hidden' },
  cardTitle: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  kidChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 6, paddingRight: 12, borderRadius: radii.pill, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: palette.surface },
  kidChipOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  kidChipText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowName: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  rowV: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  warnTag: { fontFamily: font.textBold, fontSize: 11.5, color: '#9A6A10' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong, marginTop: 14 },
  searchInput: { flex: 1, height: 46, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  chip: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blueSoft, borderColor: palette.blueSoft },
  chipText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkSoft },
  rating: { fontFamily: font.textBold, fontSize: 13, color: '#B7791F', marginTop: 2 },
  match: { gap: 6, backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { fontFamily: font.textBold, fontSize: 12, color: palette.blueInk, backgroundColor: palette.blueSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, backgroundColor: palette.paper, borderRadius: 12, padding: 10 },
  factV: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  factL: { fontFamily: font.textSemi, fontSize: 11, color: palette.inkMuted, marginTop: 1 },
  price: { fontFamily: font.textHeavy, fontSize: 16, color: palette.ink },
  section: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase', marginTop: 20, marginBottom: 8 },
  pill: { fontFamily: font.textBold, fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  bold: { fontFamily: font.textBold, color: palette.ink },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, gap: 4 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: palette.line },
  stepText: { fontFamily: font.textBold, fontSize: 11, color: palette.inkFaint },
  callout: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: palette.sky, borderRadius: 12, padding: 10 },
  box: { gap: 6, backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  boxH: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  body: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
  sub: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase' },
  nav: { width: 34, height: 34, borderRadius: 12, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  day: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: palette.line },
  dayN: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  ls: { gap: 3, paddingLeft: 10, borderLeftWidth: 4, borderRadius: 4 },
  link: { fontFamily: font.textBold, fontSize: 13, color: palette.danger },
  sq: { width: 22, height: 22, borderRadius: 6 },
  gi: { gap: 6, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  star: { fontSize: 22, color: palette.lineStrong },
  payRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: -4 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46, backgroundColor: palette.surface },
  est: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  estV: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  callRow: { flexDirection: 'row', gap: 8, alignItems: 'center', alignSelf: 'center', backgroundColor: palette.paper, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  msg: { borderRadius: 12, padding: 10, gap: 3, maxWidth: '86%' },
  msgT: { alignSelf: 'flex-start', backgroundColor: palette.paper },
  msgC: { alignSelf: 'flex-end', backgroundColor: palette.blueSoft },
  msgWho: { fontFamily: font.textBold, fontSize: 11, color: palette.inkMuted },
  msgAt: { fontFamily: font.textMedium, fontSize: 10.5, color: palette.inkFaint },
  empty: { alignItems: 'center', gap: 10, padding: 20 },
  emptyTitle: { fontFamily: font.display, fontSize: 18, color: palette.ink, textAlign: 'center' },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
