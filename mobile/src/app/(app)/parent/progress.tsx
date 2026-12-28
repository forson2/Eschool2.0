import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { tap } from '@/components/auth/Buttons';
import { Bar, IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { ChildChips, Kid } from '@/components/parent/parts';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

type Child = { id: number; first_name: string; name: string; avatar_url?: string | null; grade?: string };
type Course = {
  id: string; name: string; level?: string; color: string; icon: string; progress: number; finished: boolean; modules_completed: number; modules_total: number;
  quizzes_passed: number; grade: { letter: string; percent: number } | null; avg_score: number | null; best_score: number | null; last_activity: string | null;
};
type Grade = { date: string | null; course: string; assignment: string; type: 'module' | 'quiz' | 'daily' | 'course' | string; percentage: number | null; ep: number };
type Summary = {
  active_days: number; active_days_in_period: number; assessments: number; avg_score: number | null; avg_score_change: number | null; best_module_streak: number;
  best_quiz_streak: number; courses_completed: number; courses_enrolled: number; done_in_period: number; ep_in_period: number; module_streak: number;
  modules_completed: number; modules_total: number; overall_progress: number; progress_grade: { letter: string; percent: number; total: number; possible: number } | null;
  quiz_streak: number; quizzes_passed: number;
};
type Achievement = { title: string; description: string; icon: string; color: string; tier_label: string; unlocked: boolean; unlocked_at: string | null; percent: number; progress: number; target: number };
type Lessons = {
  held: number; attended: number; missed: number; rate: number | null;
  upcoming: { subject: string; topic?: string; starts_at: string; minutes: number; teacher: string }[];
  recent: { subject: string; starts_at: string; teacher: string; status: string }[];
};
type Progress = {
  child: { id: number; first_name: string; name: string; relationship?: string; linked_since?: string };
  plan: { key: string; name: string; time_left?: string | null; ending_soon?: boolean; expires_on?: string | null };
  permissions: Record<string, boolean>; has_summary: boolean; summary: Summary | null; updated_at: string | null; range: string;
  points: { ep_total: number; ep_week: number; ep_month: number; level: number; level_progress: number; ep_to_next: number; rank: number | null; ranked_total: number; weekly_goal: number | null };
  courses: Course[]; grades: Grade[]; daily: { date: string; count: number; ep: number }[]; score_trend: { label: string; avg: number | null; count: number }[];
  achievements: Achievement[]; lessons?: Lessons | null; teacher_notes?: { teacher: string; course: string; created_at: string; text?: string; homework?: string }[];
};

const RANGES: [string, string][] = [['30d', 'Last 30 days'], ['term', 'This term (3 months)'], ['year', 'This year'], ['all', 'All time']];
const RANGE_NAME: Record<string, string> = { '30d': 'the last 30 days', term: 'this term', year: 'this year', all: 'all time' };
const TABS: [string, IconName, string][] = [
  ['overview', 'chart', 'Overview'], ['courses', 'book', 'Courses'], ['results', 'checkCircle', 'Results'],
  ['activity', 'calendar', 'Activity'], ['lessons', 'users', 'Lessons'], ['achievements', 'trophy', 'Achievements'],
];
const clamp = (n: unknown) => Math.max(0, Math.min(100, Number(n) || 0));
const fmtDate = (iso: string | null | undefined, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', o);
};
function rel(iso: string | null | undefined, now: number) {
  if (!iso) return 'not yet';
  const s = (now - new Date(iso).getTime()) / 1000;
  if (Number.isNaN(s)) return '';
  if (s < 120) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : fmtDate(iso);
}
const scoreWord = (p: number | null) => (p == null ? '' : p >= 80 ? 'Excellent' : p >= 70 ? 'Good' : p >= 60 ? 'Fair' : 'Needs work');
const scoreTone = (p: number | null) => (p == null ? [palette.paper, palette.inkSoft] : p >= 80 ? [palette.mint, '#1F8A6A'] : p >= 60 ? [palette.sky, '#2F6FC2'] : [palette.rose, '#C24A6E']);

/** How the old page summed up a child: On track, Keep an eye on it or Needs support. */
function status(d: Progress) {
  const s = d.summary;
  if (!s) return { label: 'No data yet', bg: palette.paper, fg: palette.inkMuted };
  let risk = 0;
  if (s.avg_score != null) risk += s.avg_score < 50 ? 2 : s.avg_score < 65 ? 1 : 0;
  if ((s.overall_progress || 0) < 25 && s.courses_enrolled) risk += 1;
  if (!s.done_in_period) risk += 1;
  if (s.avg_score_change != null && s.avg_score_change <= -10) risk += 1;
  return risk >= 3 ? { label: 'Needs support', bg: palette.dangerSoft, fg: palette.danger } : risk >= 1 ? { label: 'Keep an eye on it', bg: palette.butter, fg: fgc('#9A6A10') } : { label: 'On track', bg: palette.mint, fg: fgc('#1F8A6A') };
}

/** What stands out, in the old page's words (up to four). */
function insights(d: Progress, first: string): ['good' | 'warn' | 'bad' | 'info', IconName, string][] {
  const out: ['good' | 'warn' | 'bad' | 'info', IconName, string][] = [];
  const s = d.summary;
  if (!d.permissions.grades) out.push(['info', 'lock', `${first} hasn't shared grades and progress with you, so most of this report is hidden.`]);
  else if (!d.has_summary && !s?.done_in_period) out.push(['info', 'clock', `${first} hasn't passed a module test or quiz yet. This report fills in the moment they do.`]);
  if (s) {
    if (s.avg_score_change != null && s.avg_score_change >= 5) out.push(['good', 'chart', `Average test score is up ${s.avg_score_change} points compared with the period before.`]);
    if (s.avg_score_change != null && s.avg_score_change <= -5) out.push(['bad', 'chart', `Average test score dropped ${Math.abs(s.avg_score_change)} points compared with the period before. A chat could help.`]);
    const low = d.courses.filter((x) => x.progress < 30 && !x.finished);
    if (low.length) out.push(['warn', 'alert', `Low progress in ${low.slice(0, 2).map((x) => `${x.name} (${x.progress}%)`).join(', ')}.`]);
    const strong = d.courses.filter((x) => x.avg_score != null && x.avg_score >= 80);
    if (strong.length) out.push(['good', 'star', `Scoring well in ${strong.slice(0, 2).map((x) => `${x.name} (${x.avg_score}% average)`).join(', ')}.`]);
    const last7 = d.daily.slice(-7).reduce((a, x) => a + x.count, 0);
    if (d.daily.length && !last7) out.push(['warn', 'clock', 'No completed work in the last 7 days.']);
    else if (s.quiz_streak >= 3) out.push(['good', 'flame', `${first} is on a ${s.quiz_streak}-day quiz streak.`]);
  }
  if (d.lessons && d.lessons.rate != null && d.lessons.rate < 80) out.push(['warn', 'users', `Attended ${d.lessons.rate}% of private lessons.`]);
  if (d.plan?.ending_soon) out.push(['warn', 'clock', `The ${d.plan.name} plan ends ${d.plan.expires_on}. Renew it on My Children.`]);
  if (!out.length) out.push(['good', 'checkCircle', `No concerns right now. ${first} is making steady progress.`]);
  return out.slice(0, 4);
}

/** Learner progress: a full report for each child (courses, results, activity, lessons, achievements). */
export default function LearnerProgress({ tab: asTab }: { tab?: boolean } = {}) {
  const { api } = useSession();
  const params = useLocalSearchParams<{ child?: string }>();
  const [kids, setKids] = useState<Child[] | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [range, setRange] = useState('term');
  const [d, setD] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('overview');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [ach, setAch] = useState<'all' | 'on' | 'off'>('all');
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    api
      .old<{ children: Child[] }>('/api/parent/children')
      .then((r) => {
        const list = r.children ?? [];
        setKids(list);
        const want = Number(params.child);
        setActive(list.find((k) => k.id === want)?.id ?? list[0]?.id ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your children"));
  }, [api, params.child]);

  const load = useCallback(
    (id: number, r: string) =>
      api
        .old<Progress>(`/api/parent/children/${id}/progress?range=${encodeURIComponent(r)}`)
        .then((x) => {
          setD(x);
          setLoadedAt(Date.now());
          setError(null);
        })
        .catch((e) => {
          setD(null);
          setError(e instanceof Error ? e.message : "Couldn't load progress");
        }),
    [api],
  );
  useEffect(() => {
    if (active != null) void load(active, range);
  }, [active, range, load]);

  const kid = kids?.find((k) => k.id === active);
  const first = kid?.first_name ?? '';
  const rows = (d?.grades ?? []).filter((g) => {
    const t = q.trim().toLowerCase();
    const typeOk = kind === 'all' || g.type === kind || (kind === 'quiz' && g.type === 'quiz');
    return typeOk && (!t || `${g.course} ${g.assignment}`.toLowerCase().includes(t));
  });

  const csv = () => {
    if (!d || !kid) return;
    if (!d.permissions.grades) return setNote({ text: `${first} hasn't shared results, so there's nothing to download.`, bad: true });
    if (!rows.length) return setNote({ text: `There are no results to download for ${RANGE_NAME[d.range]}.`, bad: true });
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Date', 'Course', 'Test', 'Type', 'Score %', 'Result', 'EP'].map(cell).join(',')].concat(
      rows.map((g) => [g.date || '', g.course, g.assignment, g.type, g.percentage ?? '', scoreWord(g.percentage) || 'Passed', g.ep].map(cell).join(',')),
    );
    void Share.share({ title: `${kid.name} results`, message: lines.join('\n') });
    setNote({ text: `${rows.length} result${rows.length === 1 ? '' : 's'} ready to share.` });
  };
  const report = () => {
    if (!d || !kid) return;
    const s = d.summary;
    const text = [
      `Eschool progress report: ${kid.name}`,
      `${status(d).label} · ${RANGES.find(([k]) => k === d.range)?.[1] ?? ''}`,
      '',
      ...insights(d, first).map((x) => `• ${x[2]}`),
      '',
      s ? `Course progress: ${clamp(s.overall_progress)}%` : '',
      s?.progress_grade ? `Overall grade: ${s.progress_grade.letter} (${s.progress_grade.percent}%), total score ${s.progress_grade.total} / ${s.progress_grade.possible}` : '',
      s?.avg_score != null ? `Average test score: ${s.avg_score}%` : '',
      s ? `Modules passed: ${s.modules_completed}${s.modules_total ? ` / ${s.modules_total}` : ''} · quizzes ${s.quizzes_passed} · courses finished ${s.courses_completed}` : '',
      `Monthly rank: ${d.points.rank ? `#${d.points.rank} of ${d.points.ranked_total}` : '-'} · ${Number(d.points.ep_total || 0).toLocaleString()} EP (level ${d.points.level})`,
      '',
      ...(d.permissions.grades ? d.courses.map((c) => `- ${c.name}: ${clamp(c.progress)}%${c.grade ? ` · ${c.grade.letter} (${c.grade.percent}%)` : ''}`) : []),
    ].filter((x, i, a) => x !== '' || a[i - 1] !== '');
    void Share.share({ title: `${kid.name} progress report`, message: text.join('\n') });
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Learner progress" back={!asTab} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { if (active == null) return; setRefreshing(true); await load(active, range); setRefreshing(false); }} />
        }
      >
        <Text style={styles.lead}>A full report for each child: course progress, test results, study activity, private lessons, teacher feedback and achievements.</Text>

        {kids === null && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {kids && !kids.length ? (
          <Surface style={[styles.empty, { marginTop: 16 }]}>
            <IconBadge name="userPlus" size={52} />
            <Text style={styles.emptyTitle}>No linked children yet</Text>
            <Text style={styles.emptyText}>Link your child&apos;s Eschool account to see their progress here.</Text>
            <PillButton label="Link a child" onPress={() => router.push((pageByKey('parent-link')?.to ?? '/') as never)} />
          </Surface>
        ) : null}

        {kids?.length ? (
          <>
            <View style={{ marginTop: 14 }}>
              <ChildChips kids={kids} value={active ?? 0} onChange={(v) => { setActive(Number(v)); setTab('overview'); }} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 10 }}>
              {RANGES.map(([k, label]) => (
                <Pressable key={k} onPress={() => { tap('select'); setRange(k); }} accessibilityRole="button" accessibilityState={{ selected: range === k }} aria-pressed={range === k} style={[styles.range, range === k && styles.rangeOn]}>
                  <Text style={[styles.rangeText, range === k && { color: palette.blue }]}>{label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <SmallAction icon="download" label="Results CSV" onPress={csv} />
              <SmallAction icon="fileText" label="Share report" onPress={report} />
            </View>
            {note ? <Text style={[styles.note, note.bad && { color: palette.danger }]} accessibilityLiveRegion="polite">{note.text}</Text> : null}
          </>
        ) : null}

        {error ? (
          <Surface style={[styles.empty, { marginTop: 16 }]}>
            <IconBadge name="alert" bg={palette.dangerSoft} color={palette.danger} />
            <Text style={styles.emptyTitle}>Couldn&apos;t load progress</Text>
            <Text style={styles.emptyText}>{error}</Text>
          </Surface>
        ) : null}
        {kids?.length && !d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}

        {d && kid ? (
          <>
            <Surface style={styles.banner}>
              <Kid c={{ id: kid.id, avatar_url: kid.avatar_url, name: kid.name }} size={54} />
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={styles.name} numberOfLines={1}>{kid.name}</Text>
                <Text style={type.small} numberOfLines={2}>
                  {[kid.grade, d.child.relationship ? `${d.child.relationship}${d.child.linked_since ? `, linked ${d.child.linked_since}` : ''}` : '', `${d.plan.name}${d.plan.time_left ? ` · ${d.plan.time_left}` : ''}`].filter(Boolean).join(' · ')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  <Text style={[styles.status, { backgroundColor: status(d).bg, color: status(d).fg }]}>{status(d).label}</Text>
                  <Text style={type.small}>{d.updated_at ? `Progress updated ${rel(d.updated_at, loadedAt)}` : 'No work recorded yet'}</Text>
                </View>
              </View>
            </Surface>

            <View style={{ gap: 8, marginTop: 12 }}>
              {insights(d, first).map(([tone, icon, text], i) => {
                const [bg, fg] = tone === 'good' ? [palette.mint, '#1F8A6A'] : tone === 'bad' ? [palette.dangerSoft, palette.danger] : tone === 'warn' ? [palette.butter, '#9A6A10'] : [palette.sky, '#2F6FC2'];
                return (
                  <View key={i} style={[styles.insight, { backgroundColor: bg }]}>
                    <Icon name={icon} size={17} color={fg} />
                    <Text style={styles.insightText}>{text}</Text>
                  </View>
                );
              })}
            </View>

            <Kpis d={d} first={first} />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
              {TABS.map(([k, icon, label]) => {
                const on = tab === k;
                return (
                  <Pressable key={k} onPress={() => { tap('select'); setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} style={[styles.tab, on && styles.tabOn]}>
                    <Icon name={icon} size={15} color={on ? '#fff' : palette.inkSoft} />
                    <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {tab !== 'lessons' && !d.permissions.grades ? (
              <Locked first={first} what={{ overview: 'grades and course progress', courses: 'course progress', results: 'test results', activity: 'learning activity', achievements: 'achievements' }[tab] ?? ''} title={TABS.find((t) => t[0] === tab)?.[2] ?? ''} />
            ) : tab === 'overview' ? (
              <Overview d={d} first={first} />
            ) : tab === 'courses' ? (
              <Courses d={d} first={first} now={loadedAt} />
            ) : tab === 'results' ? (
              <Results d={d} rows={rows} q={q} setQ={setQ} kind={kind} setKind={setKind} />
            ) : tab === 'activity' ? (
              <Activity d={d} first={first} />
            ) : tab === 'lessons' ? (
              <LessonsPanel d={d} first={first} now={loadedAt} />
            ) : (
              <Achievements d={d} first={first} filter={ach} setFilter={setAch} />
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SmallAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap('light'); onPress(); }} accessibilityRole="button" style={({ pressed }) => [styles.small, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} size={15} color={palette.ink} />
      <Text style={styles.smallText}>{label}</Text>
    </Pressable>
  );
}

function Lock() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name="lock" size={12} color={palette.inkMuted} />
      <Text style={styles.kpiT}>Not shared</Text>
    </View>
  );
}

function K({ icon, color, bg, v, l, children }: { icon: IconName; color: string; bg: string; v: string; l: string; children: ReactNode }) {
  return (
    <View style={styles.kpi} accessible accessibilityLabel={`${l}: ${v}`}>
      <View style={[styles.kpiIcon, { backgroundColor: bg }]}><Icon name={icon} size={17} color={color} /></View>
      <Text style={styles.kpiV}>{v}</Text>
      <Text style={styles.kpiL}>{l}</Text>
      {children}
    </View>
  );
}

function Kpis({ d, first }: { d: Progress; first: string }) {
  const s = d.summary;
  const p = d.points;
  const range = RANGE_NAME[d.range];
  return (
    <View style={styles.kpis}>
      <K icon="chart" color="#2F5BD8" bg={palette.blueSoft} v={s ? `${clamp(s.overall_progress)}%` : '-'} l="Course progress">
        {s ? <View style={{ marginTop: 6 }}><Bar value={clamp(s.overall_progress)} /></View> : <Lock />}
      </K>
      <K icon="award" color="#1F8A6A" bg={palette.mint} v={s?.progress_grade ? `${s.progress_grade.letter} · ${s.progress_grade.percent}%` : '-'} l="Overall grade">
        {s ? <Text style={styles.kpiT}>{s.progress_grade ? `Total score ${s.progress_grade.total} / ${s.progress_grade.possible} · same as ${first}'s Progress page` : 'Shows after the first test or quiz'}</Text> : <Lock />}
      </K>
      <K icon="target" color="#6550C4" bg={palette.lilac} v={s?.avg_score != null ? `${s.avg_score}%` : '-'} l="Average test score">
        {s ? (
          <Text style={[styles.kpiT, s.avg_score_change != null && s.avg_score_change > 0 && { color: fgc('#1F8A6A') }, s.avg_score_change != null && s.avg_score_change < 0 && { color: palette.danger }]}>
            {s.avg_score_change != null ? `${s.avg_score_change >= 0 ? '↑' : '↓'} ${Math.abs(s.avg_score_change)} pts vs before` : `In ${range}`}
          </Text>
        ) : <Lock />}
      </K>
      <K icon="flame" color="#C8602D" bg={palette.peach} v={s ? `${s.quiz_streak} days` : '-'} l="Quiz streak">
        {s ? <Text style={styles.kpiT}>Best {s.best_quiz_streak} · module streak {s.module_streak}</Text> : <Lock />}
      </K>
      <K icon="layers" color="#0E7490" bg={palette.sky} v={s ? `${s.modules_completed}${s.modules_total ? ` / ${s.modules_total}` : ''}` : '-'} l="Modules passed">
        {s ? <Text style={styles.kpiT}>{s.quizzes_passed} quizzes · {s.courses_completed} courses finished</Text> : <Lock />}
      </K>
      <K icon="trophy" color="#B7791F" bg={palette.butter} v={p.rank ? `#${p.rank}` : '-'} l="Monthly rank">
        <Text style={styles.kpiT}>{p.ranked_total ? `of ${p.ranked_total} learners · ` : ''}{p.ep_month ?? p.ep_week} EP this month</Text>
      </K>
      <K icon="coins" color="#B7791F" bg={palette.butter} v={Number(p.ep_total || 0).toLocaleString()} l={`Total EP · level ${p.level || 1}`}>
        <View style={{ marginTop: 6 }}><Bar value={p.level_progress || 0} color={palette.amber} /></View>
        <Text style={styles.kpiT}>{p.ep_to_next || 0} EP to level {(p.level || 1) + 1}</Text>
      </K>
      <K icon="calendar" color="#1F8A6A" bg={palette.mint} v={s ? String(s.active_days_in_period) : '-'} l="Active days">
        {s ? <Text style={styles.kpiT}>{s.done_in_period} items done in {range}</Text> : <Lock />}
      </K>
    </View>
  );
}

function Card({ icon, title, sub, right, children }: { icon: IconName; title: string; sub?: string; right?: string; children: ReactNode }) {
  return (
    <Surface style={{ padding: 16, gap: 10, marginTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={styles.cardIcon}><Icon name={icon} size={16} color={palette.blue} /></View>
        <Text style={[styles.cardTitle, { flex: 1 }]}>{title}</Text>
        {right ? <Text style={type.small}>{right}</Text> : null}
      </View>
      {sub ? <Text style={type.small}>{sub}</Text> : null}
      {children}
    </Surface>
  );
}

function Mini({ items }: { items: [string, string, string?][] }) {
  return (
    <View style={styles.minis}>
      {items.map(([v, l, color]) => (
        <View key={l} style={styles.mini}>
          <Text style={[styles.miniV, color ? { color } : null]}>{v}</Text>
          <Text style={styles.miniL}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <IconBadge name={icon} size={44} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {children}
    </View>
  );
}

function Locked({ first, title, what }: { first: string; title: string; what: string }) {
  return (
    <Surface style={[styles.empty, { marginTop: 12 }]}>
      <IconBadge name="lock" size={48} />
      <Text style={styles.emptyTitle}>{title} not shared</Text>
      <Text style={styles.emptyText}>{first} hasn&apos;t shared {what} with you. You can turn it on under Manage access on My Children.</Text>
      <PillButton label="Manage access" tone="quiet" onPress={() => router.navigate('/children')} />
    </Surface>
  );
}

function Overview({ d, first }: { d: Progress; first: string }) {
  const cs = d.courses;
  const done = cs.filter((c) => c.finished).length;
  const going = cs.filter((c) => !c.finished && c.progress > 0).length;
  const goal = d.points.weekly_goal;
  const pctGoal = goal ? Math.min(100, Math.round((d.points.ep_week / goal) * 100)) : 0;
  return (
    <>
      <Card icon="chart" title="Progress by course" sub={`How far ${first} is through each course.`}>
        {cs.length ? (
          cs.map((c) => (
            <View key={c.id} style={{ gap: 6 }}>
              <View style={styles.between}>
                <Icon name={fromFa(c.icon)} size={15} color={c.color} />
                <Text style={[styles.rowName, { flex: 1 }]} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.rowV}>{clamp(c.progress)}%</Text>
              </View>
              <Bar value={clamp(c.progress)} color={c.color} />
            </View>
          ))
        ) : (
          <Empty icon="book" title="No courses yet" text={`${first} hasn't joined a course yet.`} />
        )}
      </Card>
      <Card icon="chart" title="Average test score" sub={`Module tests and quizzes, ${RANGE_NAME[d.range]}.`}>
        <Trend pts={d.score_trend} />
      </Card>
      <Card icon="list" title="Course status" sub="Finished, in progress and not started.">
        <Mini items={[[String(done), 'Finished', '#1F8A6A'], [String(going), 'In progress', '#B7791F'], [String(cs.length - done - going), 'Not started', palette.inkMuted]]} />
      </Card>
      <Card icon="target" title="Weekly EP goal" sub={goal ? `${first} set a goal of ${goal} EP a week.` : `${first} hasn't set a weekly goal yet (they can on their Progress page).`}>
        {goal ? (
          <>
            <View style={styles.between}>
              <Text style={type.small}>{d.points.ep_week} of {goal} EP</Text>
              <Text style={styles.rowV}>{pctGoal}%</Text>
            </View>
            <Bar value={pctGoal} height={12} />
          </>
        ) : (
          <Mini items={[[String(d.points.ep_week), 'EP this week'], [String(d.summary?.ep_in_period || 0), 'EP in period'], [String(d.points.level || 1), 'Level']]} />
        )}
      </Card>
    </>
  );
}

/** The old page's score line: average test score per month, 0 to 100%. */
function Trend({ pts }: { pts: Progress['score_trend'] }) {
  const have = pts.filter((p) => p.avg != null);
  if (!have.length) return <Empty icon="chart" title="No scores yet" text="Scores show once tests are taken in this period." />;
  const W = 320, H = 180, L = 34, R = 10, T = 12, B = 24, iw = W - L - R, ih = H - T - B;
  const x = (i: number) => L + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
  const y = (v: number) => T + ih - (v / 100) * ih;
  let path = '';
  pts.forEach((p, i) => {
    if (p.avg == null) return;
    path += `${path ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)} `;
  });
  return (
    <View accessible accessibilityLabel={`Average test score: ${pts.map((p) => `${p.label} ${p.avg == null ? 'no tests' : `${p.avg}%`}`).join(', ')}`}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {[0, 25, 50, 75, 100].map((v) => (
          <Line key={v} x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={palette.lineStrong} strokeWidth={1} />
        ))}
        {[0, 50, 100].map((v) => (
          <SvgText key={v} x={L - 6} y={y(v) + 4} fontSize={10} fill={palette.inkMuted} textAnchor="end">{`${v}%`}</SvgText>
        ))}
        <Path d={path} stroke={palette.blue} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <SvgText key={`l${i}`} x={x(i)} y={H - 6} fontSize={10.5} fill={palette.inkMuted} textAnchor="middle">{p.label}</SvgText>
        ))}
        {pts.map((p, i) => (p.avg == null ? null : <Circle key={`c${i}`} cx={x(i)} cy={y(p.avg)} r={5} fill="#fff" stroke={palette.blue} strokeWidth={2.5} />))}
      </Svg>
    </View>
  );
}

function Courses({ d, first, now }: { d: Progress; first: string; now: number }) {
  if (!d.courses.length) return <Surface style={{ marginTop: 12 }}><Empty icon="book" title="No courses yet" text={`Courses appear here once ${first} joins one.`} /></Surface>;
  return (
    <>
      {d.courses.map((c) => {
        const st = c.finished ? ['Finished', palette.mint, '#1F8A6A'] : c.progress > 0 ? ['In progress', palette.butter, '#9A6A10'] : ['Not started', palette.paper, palette.inkMuted];
        return (
          <Surface key={c.id} style={{ padding: 16, gap: 12, marginTop: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconBadge name={fromFa(c.icon)} color={c.color} bg={`${c.color}1A`} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle} numberOfLines={2}>{c.name}</Text>
                {c.level ? <Text style={type.small}>{c.level}</Text> : null}
              </View>
              <Text style={[styles.status, { backgroundColor: st[1], color: st[2] }]}>{st[0]}</Text>
            </View>
            <View style={{ gap: 6 }}>
              <View style={styles.between}><Text style={type.small}>Course progress</Text><Text style={styles.rowV}>{clamp(c.progress)}%</Text></View>
              <Bar value={clamp(c.progress)} color={c.color} height={10} />
            </View>
            <Mini items={[[`${c.modules_completed}${c.modules_total ? `/${c.modules_total}` : ''}`, 'Modules'], [String(c.quizzes_passed), 'Quizzes'], [c.grade ? `${c.grade.letter} ${c.grade.percent}%` : '-', 'Grade']]} />
            <View style={styles.between}>
              <Text style={type.small}>{c.best_score != null ? `Average ${c.avg_score}% · best ${c.best_score}%` : 'No scored tests yet'}</Text>
              <Text style={type.small}>Last active {rel(c.last_activity, now)}</Text>
            </View>
          </Surface>
        );
      })}
    </>
  );
}

function Results({ d, rows, q, setQ, kind, setKind }: { d: Progress; rows: Grade[]; q: string; setQ: (v: string) => void; kind: string; setKind: (v: string) => void }) {
  const g = d.grades;
  const scored = g.filter((x) => x.percentage != null);
  const avg = scored.length ? Math.round(scored.reduce((a, x) => a + (x.percentage ?? 0), 0) / scored.length) : null;
  const best = scored.length ? Math.max(...scored.map((x) => x.percentage ?? 0)) : null;
  const KINDS: [string, string][] = [['all', 'All types'], ['module', 'Module tests'], ['quiz', 'Course quizzes'], ['daily', 'Daily Quiz'], ['course', 'Courses finished']];
  const icon: Record<string, IconName> = { module: 'layers', quiz: 'checkCircle', daily: 'calendar', course: 'award' };
  return (
    <>
      <Surface style={{ padding: 14, marginTop: 12 }}>
        <Mini
          items={[
            [String(g.filter((x) => x.type === 'module').length), 'Module tests passed'],
            [String(g.filter((x) => x.type === 'quiz' || x.type === 'daily').length), 'Quizzes passed'],
            [avg != null ? `${avg}%` : '-', 'Average score'],
            [best != null ? `${best}%` : '-', 'Best score'],
          ]}
        />
      </Surface>
      <View style={styles.searchBox}>
        <Icon name="search" size={16} color={palette.inkMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search by course or test" placeholderTextColor={palette.inkFaint} style={styles.searchInput} accessibilityLabel="Search results" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
        {KINDS.map(([k, label]) => (
          <Pressable key={k} onPress={() => { tap('select'); setKind(k); }} accessibilityRole="button" accessibilityState={{ selected: kind === k }} aria-pressed={kind === k} style={[styles.range, kind === k && styles.rangeOn]}>
            <Text style={[styles.rangeText, kind === k && { color: palette.blue }]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Surface style={{ marginTop: 10 }}>
        {rows.length ? (
          rows.map((r, i) => {
            const [bg, fg] = scoreTone(r.percentage);
            return (
              <View key={i} style={[styles.result, i > 0 && styles.divider]}>
                <View style={styles.resultIcon}><Icon name={icon[r.type] ?? 'checkCircle'} size={15} color={palette.blue} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowName} numberOfLines={1}>{r.assignment}</Text>
                  <Text style={type.small} numberOfLines={1}>{r.course || '-'} · {r.date ? fmtDate(r.date) : 'Earlier'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  <Text style={[styles.score, { backgroundColor: bg, color: fg }]}>{r.percentage != null ? `${r.percentage}%` : r.type === 'course' ? 'Done' : 'Passed'}</Text>
                  <Text style={type.small}>{scoreWord(r.percentage) || (r.type === 'course' ? 'Course finished' : 'Passed')} · +{r.ep}</Text>
                </View>
              </View>
            );
          })
        ) : (
          <Text style={[styles.emptyText, { padding: 24 }]}>No results {q || kind !== 'all' ? 'match this search' : `in ${RANGE_NAME[d.range]}`}.</Text>
        )}
      </Surface>
      <Text style={[type.small, { marginTop: 10 }]}>Eschool records a test when it is passed (60% or more). Scores show for tests taken since scores began to be saved.</Text>
    </>
  );
}

function Activity({ d, first }: { d: Progress; first: string }) {
  const days = d.daily;
  const s = d.summary;
  const max = Math.max(1, ...days.map((x) => x.count));
  const active = days.filter((x) => x.count).length;
  const week = (a: number, b: number) => days.slice(a, b).reduce((t, x) => t + x.count, 0);
  const shade = (n: number) => (!n ? palette.paper : n / max > 0.66 ? '#2F5BD8' : n / max > 0.33 ? '#7C9CF5' : '#C9D7FC');
  return (
    <>
      <Card icon="calendar" title="Last 30 days" right={`${active} active days`} sub="Each square is a day. Darker means more modules and quizzes finished.">
        <View style={styles.heat}>
          {days.map((x, i) => (
            <View
              key={x.date}
              accessible
              accessibilityLabel={`${fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${x.count} done, ${x.ep} EP`}
              style={[styles.cell, { backgroundColor: shade(x.count) }, i === days.length - 1 && { borderWidth: 2, borderColor: palette.blue }]}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
          <Text style={type.small}>Less</Text>
          {[0, 1, 2, 3].map((n) => <View key={n} style={[styles.cell, { width: 14, height: 14, backgroundColor: [palette.paper, '#C9D7FC', '#7C9CF5', '#2F5BD8'][n] }]} />)}
          <Text style={type.small}>More</Text>
        </View>
      </Card>
      {s ? (
        <Card icon="bolt" title="Study habits" sub={`How regularly ${first} finishes work.`}>
          <Mini items={[[String(week(23, 30)), 'Done this week'], [String(week(16, 23)), 'Week before'], [String(s.active_days), 'Active days ever']]} />
          <Mini items={[[String(s.quiz_streak), 'Quiz streak'], [String(s.best_quiz_streak), 'Best quiz streak'], [String(s.best_module_streak), 'Best module streak']]} />
        </Card>
      ) : null}
    </>
  );
}

function LessonsPanel({ d, first, now }: { d: Progress; first: string; now: number }) {
  const L = d.lessons;
  const teachers = pageByKey('parent-teachers')?.to ?? '/';
  if (!L)
    return (
      <Surface style={{ marginTop: 12 }}>
        <Empty icon="users" title="No private lessons yet" text={`When you hire a teacher for ${first}, their attendance, the teacher's notes and homework show up here.`}>
          <PillButton label="Find a teacher" onPress={() => router.push(teachers as never)} />
        </Empty>
      </Surface>
    );
  const rate = L.rate ?? 0;
  return (
    <>
      <Card icon="checkCircle" title="Lesson attendance" sub={`${L.held} private lesson${L.held === 1 ? '' : 's'} held so far.`}>
        {L.held ? (
          <>
            <View style={styles.between}><Text style={styles.cardTitle}>{rate}% attended</Text></View>
            <Bar value={rate} color={palette.teal} track={palette.dangerSoft} height={12} />
            <Text style={type.small}>Attended: {L.attended} · Missed: {L.missed}</Text>
          </>
        ) : (
          <Text style={type.small}>No lessons have taken place yet.</Text>
        )}
      </Card>
      <Card icon="calendar" title="Coming up" sub="Booked lessons.">
        {L.upcoming.length ? (
          L.upcoming.map((u, i) => (
            <View key={i} style={styles.li}>
              <IconBadge name="video" size={34} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{u.subject}{u.topic ? `: ${u.topic}` : ''}</Text>
                <Text style={type.small}>{fmtDate(u.starts_at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {u.minutes} min · {u.teacher}</Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={type.small}>Nothing booked.</Text>
        )}
      </Card>
      <Card icon="clock" title="Recent lessons">
        {L.recent.length ? (
          L.recent.map((r, i) => (
            <View key={i} style={styles.li}>
              <IconBadge name={r.status === 'attended' ? 'check' : 'x'} size={34} bg={r.status === 'attended' ? palette.mint : palette.dangerSoft} color={r.status === 'attended' ? '#1F8A6A' : palette.danger} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{r.subject}</Text>
                <Text style={type.small}>{fmtDate(r.starts_at)} · {r.teacher} · {r.status === 'attended' ? 'Attended' : 'Missed'}</Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={type.small}>None yet.</Text>
        )}
      </Card>
      <Card icon="message" title="Teacher feedback" sub="Notes and homework from teachers you hired.">
        {d.teacher_notes?.length ? (
          d.teacher_notes.map((n, i) => (
            <View key={i} style={[styles.noteItem, i > 0 && styles.divider]}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Text style={styles.rowName}>{n.teacher}</Text>
                <Text style={styles.tag}>{n.course}</Text>
                <Text style={type.small}>{rel(n.created_at, now)}</Text>
              </View>
              {n.text ? <Text style={styles.body}>{n.text}</Text> : null}
              {n.homework ? <Text style={styles.body}><Text style={{ fontFamily: font.textBold }}>Homework:</Text> {n.homework}</Text> : null}
            </View>
          ))
        ) : (
          <Text style={type.small}>No notes yet.</Text>
        )}
      </Card>
    </>
  );
}

function Achievements({ d, first, filter, setFilter }: { d: Progress; first: string; filter: 'all' | 'on' | 'off'; setFilter: (v: 'all' | 'on' | 'off') => void }) {
  const a = d.achievements;
  if (!a.length) return <Surface style={{ marginTop: 12 }}><Empty icon="trophy" title="No achievements yet" text={`Achievements unlock as ${first} learns.`} /></Surface>;
  const on = a.filter((x) => x.unlocked).length;
  const list = a
    .filter((x) => filter === 'all' || (filter === 'on' ? x.unlocked : !x.unlocked))
    .sort((x, y) => Number(y.unlocked) - Number(x.unlocked) || String(y.unlocked_at || '').localeCompare(String(x.unlocked_at || '')) || y.percent - x.percent);
  return (
    <Card icon="trophy" title="Achievements" right={`${on} of ${a.length} unlocked`}>
      <Bar value={Math.round((on / a.length) * 100)} height={10} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {([['all', 'All'], ['on', 'Unlocked'], ['off', 'Still to unlock']] as const).map(([k, label]) => (
          <Pressable key={k} onPress={() => { tap('select'); setFilter(k); }} accessibilityRole="button" accessibilityState={{ selected: filter === k }} aria-pressed={filter === k} style={[styles.range, filter === k && styles.rangeOn]}>
            <Text style={[styles.rangeText, filter === k && { color: palette.blue }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {list.map((x, i) => (
        <View key={`${x.title}-${i}`} style={[styles.badge, !x.unlocked && { opacity: 0.75 }]}>
          <IconBadge name={fromFa(x.icon)} size={40} color={x.unlocked ? '#fff' : x.color} bg={x.unlocked ? x.color : `${x.color}1A`} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.tier}>{x.tier_label}</Text>
            <Text style={styles.rowName}>{x.title}</Text>
            <Text style={type.small}>{x.description}</Text>
            {x.unlocked ? (
              <Text style={[type.small, { color: fgc('#1F8A6A') }]}>✓ Unlocked {fmtDate(x.unlocked_at)}</Text>
            ) : (
              <>
                <View style={{ marginTop: 4 }}><Bar value={x.percent} color={x.color} /></View>
                <Text style={type.small}>{x.progress} / {x.target}</Text>
              </>
            )}
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  range: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center' },
  rangeOn: { backgroundColor: palette.blueSoft, borderColor: palette.blueSoft },
  rangeText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  smallText: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  note: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft, marginTop: 8 },
  banner: { flexDirection: 'row', gap: 12, padding: 16, marginTop: 16, alignItems: 'center' },
  name: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  status: { fontFamily: font.textBold, fontSize: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  insight: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderRadius: 12, padding: 12 },
  insightText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  kpi: { width: '47%', flexGrow: 1, backgroundColor: palette.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: 'transparent', gap: 2 },
  kpiIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  kpiV: { fontFamily: font.textHeavy, fontSize: 20, color: palette.ink },
  kpiL: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  kpiT: { fontFamily: font.textMedium, fontSize: 12, lineHeight: 16, color: palette.inkMuted, marginTop: 2 },
  tabs: { gap: 6, marginTop: 18, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  cardIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowName: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  rowV: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  minis: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  mini: { flex: 1, minWidth: 80, backgroundColor: palette.paper, borderRadius: 12, padding: 10, alignItems: 'center' },
  miniV: { fontFamily: font.textHeavy, fontSize: 18, color: palette.ink },
  miniL: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted, textAlign: 'center', marginTop: 2 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong, marginTop: 12 },
  searchInput: { flex: 1, height: 44, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  resultIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  score: { fontFamily: font.textHeavy, fontSize: 13, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  heat: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  cell: { width: 30, height: 30, borderRadius: 8 },
  li: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteItem: { gap: 4, paddingTop: 8 },
  tag: { fontFamily: font.textBold, fontSize: 11.5, color: palette.blueInk, backgroundColor: palette.blueSoft, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  body: { ...type.body, fontSize: 14, lineHeight: 20 },
  badge: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 6 },
  tier: { fontFamily: font.textBold, fontSize: 11, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase' },
  empty: { alignItems: 'center', gap: 10, padding: 22 },
  emptyTitle: { fontFamily: font.display, fontSize: 18, color: palette.ink, textAlign: 'center' },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
