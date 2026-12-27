import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Bar, IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { Kid } from '@/components/parent/parts';
import { Sheet, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { bgc, fgc } from '@/lib/appearance';

type GoalType = { key: string; label: string; help: string; icon: string; unit: string; min: number; max: number; default: number; course: 'none' | 'optional' | 'required' };
type Child = { id: number; name: string; first_name: string; avatar_url?: string | null; stats: { active: number; waiting: number } };
type Goal = {
  id: number; child_id: number; type: string; type_label: string; icon: string; title: string; status: 'active' | 'achieved' | 'rewarded' | 'missed' | 'cancelled';
  target: number; course?: string | null; pct: number; progress_text: string; days_left: number; days_total: number; start_day: string; due_day: string;
  achieved_at?: string | null; rewarded_at?: string | null; rewarded_by?: string | null; cancelled_at?: string | null;
  reward?: string | null; note?: string | null; reward_message?: string | null; set_by: { you: boolean; name: string };
};
type Data = {
  children: Child[]; goals: Goal[]; types: GoalType[]; courses: { key: string; name: string; modules: number }[]; reward_ideas: string[];
  limits: { max_days?: number; score_min_tests?: number }; today: string; week_end: string;
};
type Suggestion = { type: string; target: number; course: string | null; due: string; title: string; why: string };
type Form = { child: number; type: string; target: string; course: string; period: string; due: string; reward: string; note: string; retry_of: number | null };

const STATUS: Record<string, string> = { active: 'Running', achieved: 'Reached', rewarded: 'Rewarded', missed: 'Missed', cancelled: 'Removed' };
const STATUS_ICON: Record<string, IconName> = { active: 'rocket', achieved: 'trophy', rewarded: 'gift', missed: 'flag', cancelled: 'xCircle' };
const TONE: Record<string, [string, string]> = {
  active: [palette.blueSoft, palette.blueDeep], achieved: [palette.rose, '#C24A6E'], rewarded: [palette.mint, '#1F8A6A'],
  missed: [palette.butter, '#9A6A10'], cancelled: [palette.paper, palette.inkMuted], late: [palette.peach, '#C8602D'],
};
const TABS: [string, IconName, string][] = [['running', 'rocket', 'Running'], ['reward', 'gift', 'To reward'], ['history', 'clock', 'History'], ['insights', 'chart', 'Insights']];

const pDate = (s: string) => {
  const [y, m, d] = String(s || '').split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const fDate = (s: string | null | undefined, year = false) =>
  s ? pDate(s).toLocaleDateString('en-GB', year ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const fIso = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const addDays = (s: string, n: number) => {
  const d = pDate(s);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const daysBetween = (a: string, b: string) => Math.round((pDate(b).getTime() - pDate(a).getTime()) / 86400000);
const isoDay = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600000).toISOString().slice(0, 10);
const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;

function dueText(g: Goal) {
  if (g.status === 'active') return g.days_left < 0 ? 'Ended' : g.days_left === 0 ? 'Ends today' : g.days_left === 1 ? 'Ends tomorrow' : `${g.days_left} days left`;
  if (g.status === 'achieved' || g.status === 'rewarded') return `Reached ${fIso(g.achieved_at)}`;
  if (g.status === 'missed') return `Ended ${fDate(g.due_day, true)}`;
  return `Removed ${fIso(g.cancelled_at)}`;
}
/** On track, a little behind or behind, from how much of the time has passed (for goals counted up day by day). */
function pace(g: Goal): [string, string, string] | null {
  if (g.status !== 'active' || ['quiz_streak', 'rank', 'course', 'score'].includes(g.type)) return null;
  const passed = Math.min(g.days_total, g.days_total - g.days_left - 1);
  if (passed <= 0) return null;
  const expected = Math.round((passed / g.days_total) * 100);
  if (g.pct >= expected) return ['On track', palette.mint, '#1F8A6A'];
  if (g.pct >= expected - 20) return ['A little behind', palette.butter, '#9A6A10'];
  return ['Behind', palette.dangerSoft, palette.danger];
}
function titleFor(f: Form, courseName: (k: string) => string) {
  const t = Number(f.target);
  const c = courseName(f.course);
  switch (f.type) {
    case 'points': return `Earn ${t} EP`;
    case 'quizzes': return `Pass ${t} quiz${t === 1 ? '' : 'zes'}`;
    case 'modules': return `Pass ${t} ${c ? `${c} ` : ''}module test${t === 1 ? '' : 's'}`;
    case 'course': return `Finish ${c || 'a course'}`;
    case 'active_days': return `Learn on ${t} different day${t === 1 ? '' : 's'}`;
    case 'study_time': return `Spend ${t} hour${t === 1 ? '' : 's'} learning on eSchool`;
    case 'quiz_streak': return `Reach a ${t}-day quiz streak`;
    case 'rank': return t === 1 ? 'Reach 1st on the monthly leaderboard' : `Reach the monthly top ${t}`;
    case 'score': return `Average ${t}% or more in ${c ? `${c} ` : ''}module tests`;
  }
  return 'Goal';
}

/** Goals & rewards: set a goal and its reward, follow it, give the reward, and see what works. */
export default function GoalsTab() {
  const { api } = useSession();
  const toast = useToast();
  const params = useLocalSearchParams<{ new?: string; child?: string; tab?: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kid, setKid] = useState<number | 'all'>('all');
  const [tab, setTab] = useState('running');
  const [hist, setHist] = useState('all');
  const [sugs, setSugs] = useState<Record<number, Suggestion[] | 'error'>>({});
  const [form, setForm] = useState<{ f: Form; edit: Goal | null } | null>(null);
  const [rewarding, setRewarding] = useState<Goal | null>(null);
  const [removing, setRemoving] = useState<Goal | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const handled = useRef('');

  const load = useCallback(async () => {
    try {
      const r = await api.old<Data>('/api/parent/goals');
      setD(r);
      setError(null);
      return r;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load goals");
      return null;
    }
  }, [api]);

  const kidById = (id: number) => d?.children.find((c) => c.id === id);
  const typeByKey = (k: string) => d?.types.find((t) => t.key === k);
  const courseName = (k: string) => d?.courses.find((c) => c.key === k)?.name ?? '';
  const one = d?.children.length === 1 ? d.children[0].id : null;
  const current = one ?? kid;

  const openForm = useCallback(
    (data: Data, pre: Partial<Form> = {}, edit: Goal | null = null) => {
      const child = pre.child ?? (current !== 'all' ? current : data.children[0]?.id ?? 0);
      const t = data.types.find((x) => x.key === (pre.type ?? 'quizzes'));
      const f: Form = {
        child, type: 'quizzes', target: String(t?.default ?? 5), course: '', period: 'week', due: data.week_end, reward: '', note: '', retry_of: null,
        ...pre,
      };
      if (pre.target !== undefined) f.target = String(pre.target);
      setForm({ f, edit });
    },
    [current],
  );

  // the old page's links: ?new=1 (and &child=) opens the form; ?tab=reward shows rewards to give
  const applyLink = useCallback(
    (data: Data) => {
      const key = `${params.new ?? ''}|${params.child ?? ''}|${params.tab ?? ''}`;
      if (handled.current === key) return;
      handled.current = key;
      const want = Number(params.child);
      if (want && data.children.some((c) => c.id === want)) setKid(want);
      if (params.tab === 'reward') setTab('reward');
      if (params.new === '1' && data.children.length) openForm(data, want ? { child: want } : {});
    },
    [params.new, params.child, params.tab, openForm],
  );
  useFocusEffect(
    useCallback(() => {
      void load().then((r) => r && applyLink(r));
    }, [load, applyLink]),
  );

  // goals worth setting for the chosen child
  useEffect(() => {
    if (tab !== 'running' || current === 'all' || sugs[current]) return;
    const id = current;
    api
      .old<{ suggestions: Suggestion[] }>(`/api/parent/goals/suggestions?child=${id}`)
      .then((r) => setSugs((s) => ({ ...s, [id]: r.suggestions ?? [] })))
      .catch(() => setSugs((s) => ({ ...s, [id]: 'error' })));
  }, [api, tab, current, sugs]);

  const list = (d?.goals ?? []).filter((g) => current === 'all' || g.child_id === current);
  const by = (s: string) => list.filter((g) => g.status === s);
  const running = by('active');
  const toReward = by('achieved');
  const history = list.filter((g) => ['rewarded', 'missed', 'cancelled'].includes(g.status));
  const reached = toReward.length + by('rewarded').length;
  const missed = by('missed').length;
  const rate = reached + missed ? Math.round((reached / (reached + missed)) * 100) : null;

  const retry = (g: Goal, bigger: boolean): Partial<Form> => {
    const t = typeByKey(g.type);
    let target = g.target;
    if (bigger && g.type !== 'course' && t) target = g.type === 'rank' ? Math.max(t.min, Math.floor(g.target / 2) || 1) : Math.min(t.max, Math.ceil(g.target * 1.25));
    return {
      child: g.child_id, type: g.type, target: String(target), course: g.course || '', reward: g.reward || '', note: g.note || '', period: 'custom',
      due: addDays(d?.today ?? '', Math.max(1, g.days_total) - 1), retry_of: bigger ? null : g.id,
    };
  };
  const act = (g: Goal, a: string) => {
    if (!d) return;
    tap('light');
    if (a === 'edit') openForm(d, { child: g.child_id, type: g.type, target: String(g.target), course: g.course || '', reward: g.reward || '', note: g.note || '', period: 'custom', due: g.due_day }, g);
    else if (a === 'remove') setRemoving(g);
    else if (a === 'reward') setRewarding(g);
    else if (a === 'retry') openForm(d, retry(g, false));
    else if (a === 'again') openForm(d, retry(g, true));
  };
  const csv = () => {
    const rows = [['Goal', 'Type', 'Child', 'Start', 'End', 'Result', 'Percent', 'Status', 'Reward', 'Reached', 'Rewarded', 'Set by']];
    for (const g of history) {
      rows.push([g.title, g.type_label, kidById(g.child_id)?.name ?? '', g.start_day, g.due_day, g.progress_text, String(g.pct), STATUS[g.status], g.reward ?? '', g.achieved_at ?? '', g.rewarded_at ?? '', g.set_by.name]);
    }
    const text = rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
    void Share.share({ title: `goals-history-${d?.today}.csv`, message: text });
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Goals & rewards" right={d?.children.length ? <PillButton testID="goals-new" label="Set a goal" onPress={() => openForm(d)} /> : undefined} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { setRefreshing(true); setSugs({}); await load(); setRefreshing(false); }} />}
      >
        <Text style={styles.lead}>
          Set a goal for your child and the reward for reaching it. eSchool tracks the progress itself from their tests, quizzes, streaks and time on eSchool, tells your child how they&apos;re doing, and lets you know the moment the goal is reached.
        </Text>

        {!d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error && !d ? (
          <Surface style={[styles.empty, { marginTop: 16 }]}>
            <IconBadge name="alert" bg={palette.dangerSoft} color={palette.danger} />
            <Text style={styles.emptyTitle}>Couldn&apos;t load goals</Text>
            <Text style={styles.emptyText}>{error}</Text>
            <PillButton label="Try again" onPress={() => void load()} />
          </Surface>
        ) : null}

        {d && !d.children.length ? (
          <Surface style={[styles.empty, { marginTop: 16 }]}>
            <IconBadge name="userPlus" size={52} />
            <Text style={styles.emptyTitle}>Link a child first</Text>
            <Text style={styles.emptyText}>Goals are set for a linked child. Link your child&apos;s account and come back to set their first goal.</Text>
            <PillButton label="Link a child" onPress={() => router.push((pageByKey('parent-link')?.to ?? '/') as never)} />
          </Surface>
        ) : null}

        {d?.children.length ? (
          <>
            {toReward.length && tab !== 'reward' ? (
              <View style={styles.banner} accessibilityRole="alert">
                <Icon name="gift" size={20} color="#C24A6E" />
                <Text style={styles.bannerText}>
                  <Text style={{ fontFamily: font.textBold }}>{plural(toReward.length, 'reward')} to give.</Text>{' '}
                  {Array.from(new Set(toReward.map((g) => kidById(g.child_id)?.first_name).filter(Boolean))).join(' and ')} reached {toReward.length === 1 ? 'a goal' : 'goals'}. Give the reward, then mark it as given so they know you saw it.
                </Text>
                <PillButton label="See rewards" tone="quiet" onPress={() => setTab('reward')} />
              </View>
            ) : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 16 }}>
              {d.children.length > 1 ? (
                <KidChip
                  on={kid === 'all'}
                  onPress={() => setKid('all')}
                  name="All children"
                  sub={`${plural(d.goals.filter((g) => g.status === 'active').length, 'goal')} running${d.goals.some((g) => g.status === 'achieved') ? ` · ${d.goals.filter((g) => g.status === 'achieved').length} to reward` : ''}`}
                />
              ) : null}
              {d.children.map((c) => (
                <KidChip
                  key={c.id}
                  c={c}
                  on={current === c.id}
                  onPress={() => setKid(c.id)}
                  name={c.name}
                  sub={`${plural(c.stats?.active || 0, 'goal')} running${c.stats?.waiting ? ` · ${c.stats.waiting} to reward` : ''}`}
                />
              ))}
            </ScrollView>

            <View style={styles.kpis}>
              <Kpi icon="rocket" v={String(running.length)} l="Running now" />
              <Kpi icon="trophy" v={String(toReward.length)} l="To reward" tone="gift" />
              <Kpi icon="gift" v={String(by('rewarded').length)} l="Rewards given" tone="ok" />
              <Kpi icon="target" v={rate === null ? '-' : `${rate}%`} l="Goals reached" />
              <Kpi icon="flag" v={String(missed)} l="Missed" tone="warn" />
              <Kpi icon="list" v={String(list.length)} l="Goals set in total" />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
              {TABS.map(([k, icon, label]) => {
                const on = tab === k;
                const count = k === 'running' ? running.length : k === 'reward' ? toReward.length : k === 'history' ? history.length : null;
                return (
                  <Pressable key={k} onPress={() => { tap('select'); setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} style={[styles.tab, on && styles.tabOn]}>
                    <Icon name={icon} size={15} color={on ? '#fff' : palette.inkSoft} />
                    <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{label}</Text>
                    {count != null ? (
                      <Text style={[styles.count, on && { backgroundColor: bgc('rgba(255,255,255,0.22)'), color: fgc('#fff') }, !on && k === 'reward' && count ? { backgroundColor: palette.rose, color: fgc('#C24A6E') } : null]}>{count}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {tab === 'running' ? (
              <>
                <Section title="Running goals" text="Progress updates on its own as your child learns. The thin line on each bar shows how much of the time has passed." />
                {running.length ? (
                  running.map((g) => <GoalCard key={g.id} g={g} kid={kidById(g.child_id)} onAct={(a) => act(g, a)} />)
                ) : (
                  <Surface style={styles.empty}>
                    <IconBadge name="target" size={48} />
                    <Text style={styles.emptyTitle}>{current !== 'all' ? `${kidById(current)?.first_name} has no goals running` : 'No goals running'}</Text>
                    <Text style={styles.emptyText}>A clear goal with a reward your child cares about is one of the best ways to keep them learning. Start with something they can reach this week.</Text>
                    <PillButton label="Set a goal" onPress={() => openForm(d)} />
                  </Surface>
                )}
                <Surface style={{ padding: 16, gap: 10, marginTop: 14 }}>
                  <View style={styles.cardHead}>
                    <View style={styles.cardIcon}><Icon name="bulb" size={16} color={palette.blue} /></View>
                    <Text style={styles.cardTitle}>Suggested goals{current !== 'all' ? ` for ${kidById(current)?.first_name}` : ''}</Text>
                  </View>
                  <Text style={type.small}>Based on {current !== 'all' ? `${kidById(current)?.first_name}'s` : "your child's"} real results: weakest course, streak, points and how often they learn.</Text>
                  {current === 'all' ? (
                    <Text style={type.small}>Choose a child above to see goals suggested for them.</Text>
                  ) : !sugs[current] ? (
                    <ActivityIndicator color={palette.blue} style={{ margin: 12 }} />
                  ) : sugs[current] === 'error' ? (
                    <Text style={[type.small, { color: palette.danger }]}>Couldn&apos;t load suggestions.</Text>
                  ) : (() => {
                    const shown = (sugs[current] as Suggestion[]).filter((s) => !running.some((g) => g.child_id === current && g.type === s.type && (g.course || null) === (s.course || null)));
                    return shown.length ? (
                      shown.map((s, i) => (
                        <View key={i} style={styles.sug}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Icon name={fromFa(typeByKey(s.type)?.icon)} size={16} color={palette.blue} />
                            <Text style={[styles.goalTitle, { flex: 1 }]}>{s.title}</Text>
                          </View>
                          <Text style={type.small}>{s.why} Ends {fDate(s.due)}.</Text>
                          <View style={{ flexDirection: 'row' }}>
                            <PillButton label="Use this" tone="soft" onPress={() => openForm(d, { child: current, type: s.type, target: String(s.target), course: s.course || '', period: 'custom', due: s.due })} />
                          </View>
                        </View>
                      ))
                    ) : (
                      <Text style={type.small}>No suggestions right now. Goals like these are already running.</Text>
                    );
                  })()}
                </Surface>
                <Surface style={{ padding: 16, gap: 12, marginTop: 14 }}>
                  <View style={styles.cardHead}>
                    <View style={styles.cardIcon}><Icon name="bulb" size={16} color={palette.blue} /></View>
                    <Text style={styles.cardTitle}>How it works</Text>
                  </View>
                  <Text style={type.small}>Nothing to tick off by hand. eSchool checks progress whenever your child uses it and when you open this page.</Text>
                  {[
                    ['Set the goal', 'Pick what to reach, by when, and the reward. Your child is told straight away.'],
                    ['They work on it', 'The goal and its progress bar sit on their dashboard. They get a reminder the day before it ends.'],
                    ["You hear when it's done", 'The moment the target is reached, you and your child get a notification.'],
                    ['Give the reward', 'Give it, then mark it as given here. Your child gets a thank-you notification with your message.'],
                  ].map(([t, x], i) => (
                    <View key={t} style={styles.step}>
                      <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.goalTitle}>{t}</Text>
                        <Text style={type.small}>{x}</Text>
                      </View>
                    </View>
                  ))}
                </Surface>
              </>
            ) : tab === 'reward' ? (
              <>
                <Section title="Waiting for a reward" text="These goals were reached. Give the reward, then mark it as given so your child knows you noticed." />
                {toReward.length ? (
                  toReward.map((g) => <GoalCard key={g.id} g={g} kid={kidById(g.child_id)} onAct={(a) => act(g, a)} />)
                ) : (
                  <Surface style={styles.empty}>
                    <IconBadge name="gift" size={48} bg={palette.rose} color="#C24A6E" />
                    <Text style={styles.emptyTitle}>Nothing to reward right now</Text>
                    <Text style={styles.emptyText}>When your child reaches a goal it shows up here, and you&apos;ll get a notification too.</Text>
                  </Surface>
                )}
              </>
            ) : tab === 'history' ? (
              <>
                <Section title="History" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
                  {([['all', 'All'], ['rewarded', 'Rewarded'], ['missed', 'Missed'], ['cancelled', 'Removed']] as const).map(([k, l]) => (
                    <Pressable key={k} onPress={() => { tap('select'); setHist(k); }} accessibilityRole="button" accessibilityState={{ selected: hist === k }} aria-pressed={hist === k} style={[styles.fchip, hist === k && styles.fchipOn]}>
                      <Text style={[styles.fchipText, hist === k && { color: palette.blue }]}>{l} ({k === 'all' ? history.length : history.filter((g) => g.status === k).length})</Text>
                    </Pressable>
                  ))}
                  {history.length ? <PillButton label="Download CSV" tone="quiet" onPress={csv} /> : null}
                </ScrollView>
                {(() => {
                  const shown = history.filter((g) => hist === 'all' || g.status === hist);
                  return shown.length ? (
                    <Surface style={{ marginTop: 10 }}>
                      {shown.map((g, i) => {
                        const [bg, fg] = TONE[g.status];
                        return (
                          <View key={g.id} style={[styles.histRow, i > 0 && styles.divider]}>
                            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                              <Text style={styles.goalTitle}>{g.title}</Text>
                              <Text style={type.small}>{g.type_label} · {kidById(g.child_id)?.first_name}</Text>
                              <Text style={type.small}>{fDate(g.start_day)} → {fDate(g.due_day)} · {plural(g.days_total, 'day')}</Text>
                              <Text style={type.small}>{g.progress_text} · {g.pct}% of the target</Text>
                              {g.reward ? <Text style={type.small}>Reward: {g.reward}</Text> : null}
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                                <Text style={[styles.pill, { backgroundColor: bg, color: fg }]}>{STATUS[g.status]}</Text>
                                <Text style={type.small}>{g.status === 'rewarded' ? fIso(g.rewarded_at) : g.status === 'missed' ? fDate(g.due_day, true) : fIso(g.cancelled_at)}</Text>
                              </View>
                            </View>
                            <PillButton label={g.status === 'rewarded' ? 'Bigger one' : 'Try again'} tone="soft" onPress={() => act(g, g.status === 'rewarded' ? 'again' : 'retry')} />
                          </View>
                        );
                      })}
                    </Surface>
                  ) : (
                    <Surface style={[styles.empty, { marginTop: 10 }]}>
                      <IconBadge name="clock" size={48} />
                      <Text style={styles.emptyTitle}>Nothing here yet</Text>
                      <Text style={styles.emptyText}>Finished, missed and removed goals are kept here so you can see what works for your child.</Text>
                    </Surface>
                  );
                })()}
              </>
            ) : (
              <>
                <Section title="What works" text="Hit rate is goals reached out of goals that finished (reached or missed). Removed goals don't count." />
                {(current === 'all' ? d.children : d.children.filter((c) => c.id === current)).map((k) => (
                  <Insights key={k.id} k={k} goals={list.filter((g) => g.child_id === k.id)} />
                ))}
              </>
            )}
          </>
        ) : null}
      </ScrollView>

      {d && form ? (
        <GoalForm
          d={d}
          start={form.f}
          edit={form.edit}
          titleFor={(f) => titleFor(f, courseName)}
          onClose={() => setForm(null)}
          onSaved={async (msg, child) => {
            setForm(null);
            toast.show(msg);
            if (child) {
              setTab('running');
              if (d.children.length > 1) setKid(child);
              setSugs((s) => {
                const n = { ...s };
                delete n[child];
                return n;
              });
            }
            await load();
          }}
        />
      ) : null}
      {rewarding ? (
        <RewardSheet
          g={rewarding}
          kid={kidById(rewarding.child_id)}
          onClose={() => setRewarding(null)}
          onDone={async () => {
            toast.show(`Reward marked as given. ${kidById(rewarding.child_id)?.first_name ?? 'Your child'} has been told.`);
            setRewarding(null);
            await load();
          }}
        />
      ) : null}
      {removing ? (
        <RemoveSheet
          g={removing}
          kid={kidById(removing.child_id)}
          onClose={() => setRemoving(null)}
          onDone={async () => {
            toast.show('Goal removed.');
            setRemoving(null);
            await load();
          }}
        />
      ) : null}
      {toast.element}
    </View>
  );
}

function KidChip({ c, on, onPress, name, sub }: { c?: Child; on: boolean; onPress: () => void; name: string; sub: string }) {
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityState={{ selected: on }} aria-pressed={on} style={[styles.kid, on && styles.kidOn]}>
      {c ? <Kid c={c} size={34} /> : <IconBadge name="users" size={34} />}
      <View>
        <Text style={styles.kidName} numberOfLines={1}>{name}</Text>
        <Text style={type.small} numberOfLines={1}>{sub}</Text>
      </View>
    </Pressable>
  );
}

function Kpi({ icon, v, l, tone }: { icon: IconName; v: string; l: string; tone?: 'gift' | 'ok' | 'warn' }) {
  const [bg, fg] = tone === 'gift' ? [palette.rose, '#C24A6E'] : tone === 'ok' ? [palette.mint, '#1F8A6A'] : tone === 'warn' ? [palette.butter, '#9A6A10'] : [palette.blueSoft, palette.blueDeep];
  return (
    <View style={styles.kpi} accessible accessibilityLabel={`${l}: ${v}`}>
      <View style={[styles.kpiIcon, { backgroundColor: bg }]}><Icon name={icon} size={16} color={fg} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.kpiV}>{v}</Text>
        <Text style={styles.kpiL} numberOfLines={1}>{l}</Text>
      </View>
    </View>
  );
}

function Section({ title, text }: { title: string; text?: string }) {
  return (
    <View style={{ marginTop: 22, marginBottom: 10, gap: 4 }}>
      <Text style={styles.h2} accessibilityRole="header">{title}</Text>
      {text ? <Text style={type.small}>{text}</Text> : null}
    </View>
  );
}

function GoalCard({ g, kid, onAct }: { g: Goal; kid?: Child; onAct: (a: string) => void }) {
  const late = g.status === 'active' && g.days_left <= 1;
  const [bg, fg] = TONE[late ? 'late' : g.status];
  const p = pace(g);
  const timePct = g.status === 'active' ? Math.min(100, Math.max(0, Math.round(((g.days_total - Math.max(0, g.days_left)) / g.days_total) * 100))) : null;
  const barColor = g.status === 'active' ? palette.blue : g.status === 'missed' ? palette.amber : g.status === 'cancelled' ? palette.inkFaint : palette.teal;
  return (
    <View testID="goal-card"><Surface style={styles.goal}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <IconBadge name={fromFa(g.icon)} size={42} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={styles.goalTitle}>{g.title}</Text>
          <Text style={type.small}>{[kid?.first_name || kid?.name, g.type_label, `Set by ${g.set_by.you ? 'you' : g.set_by.name}`].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={[styles.statusPill, { backgroundColor: bg }]}>
          <Icon name={STATUS_ICON[g.status]} size={12} color={fg} />
          <Text style={[styles.statusText, { color: fg }]}>{late ? dueText(g) : STATUS[g.status]}</Text>
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.between}>
          <Text style={type.small}>{g.progress_text || 'Not started'}</Text>
          <Text style={styles.pct}>{g.pct}%</Text>
        </View>
        <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: g.pct }} accessibilityLabel="Progress">
          <Bar value={g.pct} color={barColor} height={10} />
          {timePct !== null && timePct > 0 && timePct < 100 ? <View style={[styles.timeMark, { left: `${timePct}%` }]} /> : null}
        </View>
        <View style={styles.between}>
          <Text style={type.small}>{fDate(g.start_day)} → {fDate(g.due_day)} · {dueText(g)}</Text>
          {p ? <Text style={[styles.pill, { backgroundColor: p[1], color: p[2] }]}>{p[0]}</Text> : null}
        </View>
      </View>
      <View style={styles.reward}>
        <Icon name="gift" size={17} color="#C24A6E" />
        <View style={{ flex: 1 }}>
          <Text style={styles.rewardText}>{g.reward || 'Reward'}</Text>
          {g.status === 'rewarded' ? <Text style={type.small}>Given {fIso(g.rewarded_at)}{g.rewarded_by ? ` by ${g.rewarded_by}` : ''}</Text> : null}
        </View>
      </View>
      {g.note ? <Text style={styles.quote}>“{g.note}”</Text> : null}
      {g.reward_message ? <Text style={styles.quote}>♥ {g.reward_message}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {g.status === 'active' ? (
          <>
            <PillButton label="Change" tone="quiet" onPress={() => onAct('edit')} />
            <PillButton label="Remove" tone="danger" onPress={() => onAct('remove')} />
          </>
        ) : null}
        {g.status === 'achieved' ? (
          <>
            <PillButton label="Change reward" tone="quiet" onPress={() => onAct('edit')} />
            <PillButton label="Give reward" onPress={() => onAct('reward')} />
          </>
        ) : null}
        {g.status === 'missed' || g.status === 'cancelled' ? <PillButton label="Try again" onPress={() => onAct('retry')} /> : null}
        {g.status === 'rewarded' ? <PillButton label="Set a bigger one" tone="quiet" onPress={() => onAct('again')} /> : null}
      </View>
    </Surface></View>
  );
}

function Insights({ k, goals }: { k: Child; goals: Goal[] }) {
  const reached = goals.filter((g) => g.status === 'achieved' || g.status === 'rewarded');
  const missed = goals.filter((g) => g.status === 'missed');
  const fin = reached.length + missed.length;
  const rate = fin ? Math.round((reached.length / fin) * 100) : 0;
  const types: Record<string, { r: number; n: number; label: string }> = {};
  for (const g of goals) {
    if (g.status === 'active' || g.status === 'cancelled') continue;
    const t = (types[g.type] ??= { r: 0, n: 0, label: g.type_label });
    t.n++;
    if (g.status !== 'missed') t.r++;
  }
  const rows = Object.values(types).sort((a, b) => b.r / b.n - a.r / a.n || b.n - a.n);
  const onTime = reached.filter((g) => g.achieved_at).map((g) => daysBetween(g.start_day, isoDay(g.achieved_at as string)) + 1);
  const avgDays = onTime.length ? Math.round((onTime.reduce((a, b) => a + b, 0) / onTime.length) * 10) / 10 : null;
  const given = goals.filter((g) => g.status === 'rewarded');
  const waits = given.filter((g) => g.achieved_at && g.rewarded_at).map((g) => (new Date(g.rewarded_at as string).getTime() - new Date(g.achieved_at as string).getTime()) / 86400000);
  const avgWait = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null;
  const tips: string[] = [];
  if (rows.length && rows[0].n >= 2 && rows[0].r / rows[0].n >= 0.6) tips.push(`${k.first_name} does best with "${rows[0].label}" goals (${rows[0].r} of ${rows[0].n} reached).`);
  const worst = rows[rows.length - 1];
  if (rows.length > 1 && worst.n >= 2 && worst.r / worst.n < 0.4) tips.push(`"${worst.label}" goals are often missed. Try a smaller target or a longer period.`);
  if (rate < 50 && fin >= 3) tips.push('Fewer than half the goals are reached. Smaller, one-week goals usually work better than big ones.');
  if (rate >= 85 && fin >= 3) tips.push(`Almost every goal is reached. ${k.first_name} is ready for bigger targets.`);
  if (avgWait !== null && avgWait > 3) tips.push(`Rewards are given about ${Math.round(avgWait)} days after a goal is reached. Rewards given quickly tend to motivate more.`);
  return (
    <Surface style={{ padding: 16, gap: 12, marginBottom: 12 }}>
      <View style={styles.cardHead}>
        <Kid c={k} size={32} />
        <Text style={[styles.cardTitle, { flex: 1 }]}>{k.name}</Text>
        <Text style={type.small}>{plural(goals.length, 'goal')} in total</Text>
      </View>
      {!fin ? (
        <View style={styles.empty}>
          <IconBadge name="chart" size={44} />
          <Text style={styles.emptyTitle}>Not enough history yet</Text>
          <Text style={styles.emptyText}>Insights appear once {k.first_name}&apos;s first goals finish.</Text>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={styles.ring}><Text style={styles.ringV}>{rate}%</Text><Text style={styles.ringL}>reached</Text></View>
            <View style={styles.minis}>
              {([['Reached', reached.length], ['Missed', missed.length], ['Avg. days to reach', avgDays ?? '-'], ['Rewards given', given.length]] as const).map(([l, v]) => (
                <View key={l} style={styles.mini}><Text style={styles.miniL}>{l}</Text><Text style={styles.miniV}>{v}</Text></View>
              ))}
            </View>
          </View>
          {rows.map((t) => {
            const p = Math.round((t.r / t.n) * 100);
            return (
              <View key={t.label} style={{ gap: 4 }}>
                <View style={styles.between}><Text style={styles.rowName}>{t.label}</Text><Text style={type.small}>{t.r} of {t.n}</Text></View>
                <Bar value={p} color={p >= 60 ? palette.teal : p >= 34 ? palette.blue : palette.amber} />
              </View>
            );
          })}
          {tips.map((t) => (
            <View key={t} style={styles.tip}><Icon name="bulb" size={15} color="#9A6A10" /><Text style={[type.small, { flex: 1, color: palette.ink }]}>{t}</Text></View>
          ))}
        </>
      )}
    </Surface>
  );
}

/** Set or change a goal: who, what, how much, by when, the reward and a message. */
function GoalForm({ d, start, edit, titleFor, onClose, onSaved }: {
  d: Data; start: Form; edit: Goal | null; titleFor: (f: Form) => string; onClose: () => void; onSaved: (msg: string, child: number | null) => Promise<void>;
}) {
  const { api } = useSession();
  const { height } = useWindowDimensions();
  const [f, setF] = useState<Form>(() => {
    const t = d.types.find((x) => x.key === start.type);
    return t?.course === 'required' && !start.course ? { ...start, course: d.courses[0]?.key ?? '' } : start;
  });
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const t = d.types.find((x) => x.key === f.type);
  const kid = d.children.find((c) => c.id === (edit ? edit.child_id : f.child));
  const set = (p: Partial<Form>) => {
    setF((x) => ({ ...x, ...p }));
    if (note?.bad) setNote(null);
  };
  const periods: [string, string, string, string | null][] = [
    ['week', 'This week', `to ${fDate(d.week_end)}`, d.week_end],
    ['2w', '2 weeks', `to ${fDate(addDays(d.today, 13))}`, addDays(d.today, 13)],
    ['month', '1 month', `to ${fDate(addDays(d.today, 29))}`, addDays(d.today, 29)],
    ['term', '3 months', `to ${fDate(addDays(d.today, 89))}`, addDays(d.today, 89)],
    ['custom', 'Pick a date', '', null],
  ];
  const title = edit ? edit.title : titleFor(f);
  const save = async () => {
    const target = parseInt(f.target, 10);
    if (!edit) {
      if (!f.child) return setNote({ text: 'Choose which child the goal is for.', bad: true });
      if (t && f.type !== 'course' && (Number.isNaN(target) || target < t.min || target > t.max)) return setNote({ text: `The target must be between ${t.min} and ${t.max}.`, bad: true });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.due)) return setNote({ text: 'Choose an end date.', bad: true });
    if (!f.reward.trim()) return setNote({ text: 'Write the reward your child will get, or tap one of the ideas.', bad: true });
    setBusy(true);
    setNote({ text: 'Saving…' });
    const name = kid?.first_name || 'Your child';
    try {
      const body: Record<string, unknown> = { due: f.due, reward: f.reward.trim(), note: f.note.trim() };
      if (edit) {
        await api.old(`/api/parent/goals/${edit.id}`, { method: 'PATCH', body });
        await onSaved(`Saved. ${name} has been told what changed.`, null);
      } else {
        Object.assign(body, { child_id: f.child, type: f.type, target: f.type === 'course' ? (t?.default ?? 0) : target, course: f.course || null, retry_of: f.retry_of });
        await api.old('/api/parent/goals', { method: 'POST', body });
        await onSaved(`Goal set. ${name} has been told and can see it on their dashboard.`, f.child);
      }
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : 'Please try again.', bad: true });
      setBusy(false);
    }
  };
  return (
    <Sheet visible onClose={onClose} title={edit ? (edit.status === 'achieved' ? 'Change the reward' : 'Change this goal') : f.retry_of ? 'Try this goal again' : 'Set a goal'}>
      <ScrollView style={{ maxHeight: height * 0.72 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 6 }}>
        <Text style={type.small}>{edit ? 'Your child is told what changed.' : 'Your child is told straight away and sees it on their dashboard.'}</Text>
        {edit ? (
          <View style={styles.locked}>
            <IconBadge name={fromFa(edit.icon)} size={38} />
            <Text style={[type.small, { flex: 1, color: palette.inkSoft }]}>
              <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{edit.title}</Text>
              {'\n'}{kid?.first_name} · {edit.progress_text}. What and how much can&apos;t change; remove it and set a new one for that.
            </Text>
          </View>
        ) : (
          <>
            {d.children.length > 1 ? (
              <>
                <Text style={styles.label}>For</Text>
                <View style={styles.wrap}>
                  {d.children.map((c) => <Choice key={c.id} on={f.child === c.id} label={c.name} onPress={() => set({ child: c.id })} />)}
                </View>
              </>
            ) : null}
            <Text style={styles.label}>What is the goal?</Text>
            <View style={{ gap: 8 }}>
              {d.types.map((x) => {
                const on = f.type === x.key;
                return (
                  <Pressable
                    key={x.key}
                    onPress={() => {
                      tap('select');
                      set({ type: x.key, target: String(x.default), course: x.course === 'none' ? '' : x.course === 'required' && !f.course ? d.courses[0]?.key ?? '' : f.course });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    style={[styles.type, on && styles.typeOn]}
                  >
                    <Icon name={fromFa(x.icon)} size={18} color={on ? palette.blue : palette.inkSoft} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{x.label}</Text>
                      {on ? <Text style={type.small}>{x.help}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {f.type !== 'course' && t ? (
              <>
                <Text style={styles.label}>{f.type === 'rank' ? 'Place or better' : f.type === 'score' ? 'Average score' : 'Target'}</Text>
                <View style={styles.targetRow}>
                  <TextInput value={f.target} onChangeText={(v) => set({ target: v.replace(/\D/g, '').slice(0, 5) })} inputMode="numeric" style={[styles.input, { flex: 1 }]} accessibilityLabel="Target" />
                  <Text style={styles.unit}>{t.unit}</Text>
                </View>
                <Text style={type.small}>{t.min} to {t.max}{f.type === 'score' ? `. Needs at least ${d.limits.score_min_tests || 3} tests in the period.` : f.type === 'rank' ? '. 1 means first place.' : ''}</Text>
              </>
            ) : null}
            {t && t.course !== 'none' ? (
              <>
                <Text style={styles.label}>Course</Text>
                <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled contentContainerStyle={{ gap: 6 }}>
                  {t.course === 'optional' ? <Choice on={!f.course} label="Any course" onPress={() => set({ course: '' })} wide /> : null}
                  {d.courses.map((c) => <Choice key={c.key} on={f.course === c.key} label={`${c.name} (${c.modules} modules)`} onPress={() => set({ course: c.key })} wide />)}
                </ScrollView>
                <Text style={type.small}>{f.type === 'course' ? 'Done when every module is passed.' : t.course === 'optional' ? 'Count only this course, or any.' : ''}</Text>
              </>
            ) : null}
          </>
        )}
        {!(edit && edit.status === 'achieved') ? (
          <>
            <Text style={styles.label}>By when?</Text>
            <View style={styles.wrap}>
              {periods.map(([k, label, sub, due]) => (
                <Choice key={k} on={f.period === k} label={label} sub={sub} onPress={() => set(due ? { period: k, due } : { period: k })} />
              ))}
            </View>
            {f.period === 'custom' ? (
              <>
                <TextInput value={f.due} onChangeText={(v) => set({ due: v.replace(/[^\d-]/g, '').slice(0, 10) })} placeholder="YYYY-MM-DD" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="End date" />
                <Text style={type.small}>{/^\d{4}-\d{2}-\d{2}$/.test(f.due) ? `${daysBetween(d.today, f.due) + 1} days including today` : `Up to ${d.limits.max_days || 120} days from ${edit ? 'the start' : 'today'}.`}</Text>
              </>
            ) : null}
          </>
        ) : null}
        <Text style={styles.label}>Reward</Text>
        <TextInput value={f.reward} onChangeText={(v) => set({ reward: v })} maxLength={120} placeholder="e.g. Movie night on Saturday" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Reward" />
        <View style={styles.wrap}>
          {d.reward_ideas.map((i) => (
            <Pressable key={i} onPress={() => { tap('select'); set({ reward: i }); }} accessibilityRole="button" style={styles.idea}>
              <Text style={styles.ideaText}>{i}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={type.small}>What you&apos;ll give your child when they reach the goal. Pick an idea or write your own.</Text>
        <Text style={styles.label}>Message to your child <Text style={type.small}>(optional)</Text></Text>
        <TextInput value={f.note} onChangeText={(v) => set({ note: v })} maxLength={300} multiline placeholder="e.g. I know you can do this. Ask me if you get stuck." placeholderTextColor={palette.inkFaint} style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]} accessibilityLabel="Message to your child" />
        <View style={styles.preview}>
          <Icon name="eye" size={16} color={palette.blue} />
          <Text style={[type.small, { flex: 1, color: palette.inkSoft }]}>
            <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{kid?.first_name || 'Your child'} will see: </Text>
            &quot;{title}&quot;{f.due ? ` by ${fDate(f.due)}` : ''}.{' '}
            {f.reward.trim() ? `Reward: ${f.reward.trim()}.` : <Text style={{ color: fgc('#9A6A10') }}>Add a reward so they know what they are working for.</Text>}
          </Text>
        </View>
        {note ? <Text style={[styles.note, note.bad && { color: palette.danger }]} accessibilityLiveRegion="polite">{note.text}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="Cancel" quiet onPress={onClose} /></View>
          <View style={{ flex: 1.5 }}><Btn title={edit ? 'Save changes' : 'Set goal'} busy={busy} onPress={() => void save()} /></View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

function RewardSheet({ g, kid, onClose, onDone }: { g: Goal; kid?: Child; onClose: () => void; onDone: () => Promise<void> }) {
  const { api } = useSession();
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible onClose={onClose} title="Give the reward">
      <View style={{ gap: 12 }}>
        <Text style={type.small}>{kid?.first_name} reached &quot;{g.title}&quot; on {fIso(g.achieved_at)}.</Text>
        <View style={styles.reward}>
          <Icon name="gift" size={17} color="#C24A6E" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.rewardText}>When you mark it as given</Text>
            {g.reward ? <Text style={type.small}>• <Text style={{ fontFamily: font.textBold }}>{g.reward}</Text>: give this to {kid?.first_name} yourself.</Text> : null}
            <Text style={type.small}>• The goal moves to History as rewarded.</Text>
            <Text style={type.small}>• {kid?.first_name} gets a notification with your message.</Text>
          </View>
        </View>
        <Text style={styles.label}>A message with it <Text style={type.small}>(optional)</Text></Text>
        <TextInput value={msg} onChangeText={setMsg} maxLength={300} multiline placeholder="e.g. So proud of you! Movie night is on Saturday." placeholderTextColor={palette.inkFaint} style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]} accessibilityLabel="A message with it" />
        {note ? <Text style={[styles.note, { color: palette.danger }]}>{note}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="Not yet" quiet onPress={onClose} /></View>
          <View style={{ flex: 1.5 }}>
            <Btn
              title="Mark as given"
              busy={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await api.old(`/api/parent/goals/${g.id}/reward`, { method: 'POST', body: { message: msg.trim() } });
                  await onDone();
                } catch (e) {
                  setNote(e instanceof Error ? e.message : 'Please try again.');
                  setBusy(false);
                }
              }}
            />
          </View>
        </View>
      </View>
    </Sheet>
  );
}

function RemoveSheet({ g, kid, onClose, onDone }: { g: Goal; kid?: Child; onClose: () => void; onDone: () => Promise<void> }) {
  const { api } = useSession();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible onClose={onClose} title="Are you sure you want to remove this goal?">
      <View style={{ gap: 12 }}>
        <Text style={styles.goalTitle}>{g.title}</Text>
        <Text style={type.body}>{kid?.first_name} is at {g.progress_text} ({g.pct}%). Removing it stops the goal and tells {kid?.first_name}. It stays in History.</Text>
        {note ? <Text style={[styles.note, { color: palette.danger }]}>{note}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="Keep it" quiet onPress={onClose} /></View>
          <View style={{ flex: 1.5 }}>
            <Btn
              title="Remove goal"
              danger
              busy={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await api.old(`/api/parent/goals/${g.id}/cancel`, { method: 'POST', body: {} });
                  await onDone();
                } catch (e) {
                  setNote(e instanceof Error ? e.message : 'Please try again.');
                  setBusy(false);
                }
              }}
            />
          </View>
        </View>
      </View>
    </Sheet>
  );
}

function Choice({ on, label, sub, onPress, wide }: { on: boolean; label: string; sub?: string; onPress: () => void; wide?: boolean }) {
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.choice, wide && { alignSelf: 'stretch' }, on && styles.choiceOn]}>
      <Text style={[styles.choiceText, on && { color: palette.blue }]}>{label}</Text>
      {sub ? <Text style={styles.choiceSub}>{sub}</Text> : null}
    </Pressable>
  );
}

function Btn({ title, onPress, quiet, danger, busy }: { title: string; onPress: () => void; quiet?: boolean; danger?: boolean; busy?: boolean }) {
  return (
    <Pressable
      onPress={() => { tap(danger ? 'error' : 'light'); onPress(); }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      style={({ pressed }) => [styles.btn, quiet && { backgroundColor: palette.paper }, danger && { backgroundColor: palette.danger }, (pressed || busy) && { opacity: 0.8 }]}
    >
      {busy ? <ActivityIndicator size="small" color={quiet ? palette.ink: fgc('#fff')} /> : null}
      <Text style={[styles.btnText, quiet && { color: palette.ink }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.rose, borderRadius: 16, padding: 14, marginTop: 14, flexWrap: 'wrap' },
  bannerText: { flex: 1, minWidth: 180, fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.ink },
  kid: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 8, paddingRight: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: 'transparent', maxWidth: 260 },
  kidOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  kidName: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  kpi: { width: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.surface, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: 'transparent' },
  kpiIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  kpiV: { fontFamily: font.textHeavy, fontSize: 18, color: palette.ink },
  kpiL: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  tabs: { gap: 6, marginTop: 18, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  count: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted, backgroundColor: palette.paper, minWidth: 20, textAlign: 'center', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, overflow: 'hidden' },
  h2: { fontFamily: font.display, fontSize: 22, color: palette.ink },
  goal: { padding: 16, gap: 12, marginBottom: 12 },
  goalTitle: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 26, borderRadius: radii.pill },
  statusText: { fontFamily: font.textBold, fontSize: 11.5 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pct: { fontFamily: font.textHeavy, fontSize: 14, color: palette.ink },
  timeMark: { position: 'absolute', top: -3, width: 2, height: 16, borderRadius: 1, backgroundColor: palette.ink, opacity: 0.35 },
  pill: { fontFamily: font.textBold, fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  reward: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: '#FFF5F8', borderRadius: 12, padding: 12 },
  rewardText: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  quote: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft, fontStyle: 'italic' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  sug: { gap: 6, backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: font.textHeavy, fontSize: 12.5, color: palette.blue },
  fchip: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center' },
  fchipOn: { backgroundColor: palette.blueSoft, borderColor: palette.blueSoft },
  fchipText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  histRow: { flexDirection: 'row', gap: 10, padding: 14, alignItems: 'flex-start' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  ring: { width: 86, height: 86, borderRadius: 43, borderWidth: 7, borderColor: palette.mint, alignItems: 'center', justifyContent: 'center' },
  ringV: { fontFamily: font.textHeavy, fontSize: 18, color: palette.ink },
  ringL: { fontFamily: font.textSemi, fontSize: 11, color: palette.inkMuted },
  minis: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mini: { width: '47%', flexGrow: 1, backgroundColor: palette.paper, borderRadius: 12, padding: 8 },
  miniL: { fontFamily: font.textSemi, fontSize: 11, color: palette.inkMuted },
  miniV: { fontFamily: font.textHeavy, fontSize: 16, color: palette.ink },
  rowName: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  tip: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: palette.butter, borderRadius: 12, padding: 10 },
  locked: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: -4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  type: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: palette.surface },
  typeOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  unit: { fontFamily: font.textBold, fontSize: 14, color: palette.inkSoft },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46, backgroundColor: palette.surface },
  idea: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.pill, backgroundColor: '#FFF5F8', borderWidth: 1, borderColor: '#F7D5E0' },
  ideaText: { fontFamily: font.textBold, fontSize: 12.5, color: '#A63D60' },
  preview: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: palette.sky, borderRadius: 12, padding: 12 },
  note: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft },
  choice: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: palette.surface },
  choiceOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  choiceText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  choiceSub: { fontFamily: font.textMedium, fontSize: 11.5, color: palette.inkMuted, marginTop: 1 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radii.button, backgroundColor: palette.blue },
  btnText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  empty: { alignItems: 'center', gap: 10, padding: 22 },
  emptyTitle: { fontFamily: font.display, fontSize: 18, color: palette.ink, textAlign: 'center' },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
