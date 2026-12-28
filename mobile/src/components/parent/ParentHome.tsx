import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { useEntrance } from '@/components/auth/useEntrance';
import { Wordmark } from '@/components/brand/Logo';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { Tag } from '@/components/kit';
import { Avatar, Bar, IconBadge, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { ChildChips, GradeChip, Kid, ReportSheet, Stat, Tile } from '@/components/parent/parts';
import { font, isDark, palette, radii, statusBar, type } from '@/constants/theme';
import { timeGreeting } from '@/lib/learner';
import { pageByKey } from '@/lib/pages';
import {
  KIND,
  dayLabel,
  goalLine,
  keyOf,
  kindOf,
  loadDashboard,
  loadGoals,
  pct,
  plural,
  thousands,
  type Dashboard,
  type DashChild,
  type GoalsData,
} from '@/lib/parent';
import { useSession } from '@/lib/session';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

const go = (to: string) => {
  tap('light');
  if (['/', '/children', '/progress', '/goals', '/messages', '/menu'].includes(to.split('?')[0])) router.navigate(to as never);
  else router.push(to as never);
};

/** The parent's home: the old parent dashboard's content, from the same data it was drawn with. */
export function ParentHome() {
  const insets = useSafeAreaInsets();
  const { api, user } = useSession();
  const [d, setD] = useState<Dashboard | null>(null);
  const [goals, setGoals] = useState<GoalsData | null | 'error'>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState<DashChild | null>(null);
  const first = useRef(true);

  const load = useCallback(
    () =>
      Promise.all([
        loadDashboard(api),
        loadGoals(api).catch(() => 'error' as const),
        api.old<{ read: boolean }[]>('/api/notifications').catch(() => []),
      ])
        .then(([dash, g, notes]) => {
          setD(dash);
          setGoals(g);
          setUnread(Array.isArray(notes) ? notes.filter((n) => !n.read).length : 0);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load your dashboard. Pull down to try again.')),
    [api],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void load();
    }, [load]),
  );

  const hero = useEntrance(0);
  const sheet = useEntrance(1, 24);

  const kids = d?.children ?? [];
  const st = d?.stats;
  const name = d?.parent.first_name || user?.firstname || '';

  return (
    <View style={styles.screen}>
      <StatusBar style={statusBar} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={palette.blue}
            progressViewOffset={insets.top}
          />
        }
      >
        {/* the old header: picture, greeting, what's going on, and the two numbers */}
        <Animated.View style={[styles.hero, { paddingTop: insets.top + 12 }, hero]}>
          <View style={styles.topRow}>
            <MenuButton bare />
            <Wordmark size={22} color={palette.ink} style={{ marginLeft: 2, flex: 1 }} />
            <Pressable
              onPress={() => go('/notifications')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
              style={({ pressed }) => [styles.bell, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="bell" size={22} color={palette.ink} />
              {unread ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => go('/menu')} hitSlop={6} accessibilityRole="button" accessibilityLabel="Your account and menu" style={({ pressed }) => pressed && { opacity: 0.8 }}>
              <Avatar url={d?.parent.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={36} />
            </Pressable>
          </View>
          <Text style={styles.hello} accessibilityRole="header" numberOfLines={2}>
            {timeGreeting()}{name ? `, ${name}` : ''}
          </Text>
          {d ? (
            <Text style={styles.lead}>
              {kids.length
                ? `Here is how ${kids.length === 1 ? `${kids[0].first_name} is` : `your ${kids.length} children are`} doing.${st?.pending_count ? '' : ''}`
                : "Link your child's account to follow their courses, grades and daily progress. Linking is free, and your child agrees to it."}
            </Text>
          ) : null}
          {kids.length ? (
            <View style={{ gap: 12, marginTop: 24 }}>
              {kids.map((c) => <KidCard key={c.id} c={c} />)}
            </View>
          ) : null}
        </Animated.View>

        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 32 }, sheet]}>
          {!d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.errorText}>{error}</Text>
              <PillButton label="Try again" tone="soft" onPress={() => void load()} />
            </View>
          ) : null}

          {d ? (
            <>
              {st?.pending_count ? (
                <Pressable onPress={() => go('/children')} accessibilityRole="button" style={({ pressed }) => [styles.banner, pressed && { opacity: 0.85 }]}>
                  <Icon name="clock" size={18} color={isDark ? '#F9B233' : '#7A4B00'} />
                  <Text style={styles.bannerText}>
                    {st.pending_count} link request{st.pending_count !== 1 ? 's' : ''} still waiting for your child&apos;s approval.
                  </Text>
                  <Text style={styles.bannerLink}>View requests</Text>
                </Pressable>
              ) : null}

              <GoalsCard goals={goals} />
              <QuickAccess />
              <Progress d={d} />
              <Attention d={d} />
              <RecentActivity d={d} />
              <Children d={d} onReport={setReport} />
              <Calendar d={d} />
              <FamilyBoard d={d} />
            </>
          ) : null}
        </Animated.View>
      </ScrollView>
      <ReportSheet child={report} onClose={() => setReport(null)} />
    </View>
  );
}

/** How a child is doing, in a word: the kit's status tag. */
function kidStatus(c: DashChild): { label: string; kind: 'good' | 'warn' | 'bad' | 'muted' } {
  if (!c.has_data) return { label: 'Just starting', kind: 'muted' };
  const score = c.can_see_grades && c.score_pct != null ? c.score_pct : null;
  if ((score != null && score < 50) || c.avg_progress < 15) return { label: 'Needs help', kind: 'bad' };
  if ((score != null && score < 65) || (c.can_see_grades && c.quiz_streak === 0)) return { label: 'Keep an eye', kind: 'warn' };
  return { label: 'Doing well', kind: 'good' };
}

/** A child at the top of the dashboard: badge, grade, a status word, one line on what stands out, and three numbers. */
function KidCard({ c }: { c: DashChild }) {
  const s = kidStatus(c);
  const weakest = c.prog?.weakest;
  const line = !c.has_data ? `${c.first_name} hasn't started a course yet.`
    : s.kind === 'good' ? c.modules_completed ? `${c.modules_completed} ${plural(c.modules_completed, 'module')} passed so far.` : 'On track.'
      : weakest && c.can_see_grades ? `${weakest.name} needs help.` : c.can_see_grades && c.quiz_streak === 0 ? 'No quiz yet today.' : 'Progress is slow this week.';
  return (
    <Tap scaleTo={0.98} onPress={() => go(pageByKey('parent-progress')?.to ?? '/')} accessibilityRole="button" accessibilityLabel={`${c.full_name}, ${s.label}`} style={styles.kidCard} testID={`kid-${c.id}`}>
      <View style={styles.kidHead}>
        <Kid c={c} size={48} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.kidName} numberOfLines={1}>
            {c.first_name} <Text style={styles.kidGrade}>{c.grade}</Text>
          </Text>
          <Text style={styles.kidLine} numberOfLines={2}>{line}</Text>
        </View>
        <Tag label={s.label} kind={s.kind} />
      </View>
      <View style={styles.statRow}>
        <Stat value={`${Math.round(c.avg_progress || 0)}%`} label="Courses" hidden={!c.can_see_grades && !c.has_data} />
        <Stat value={c.has_data && c.letter !== '-' ? c.letter : 'No grade yet'} label="Grade" hidden={!c.can_see_grades} />
        <Stat value={`${c.quiz_streak} ${plural(c.quiz_streak, 'day')}`} label="Quiz streak" hidden={!c.can_see_grades} />
      </View>
    </Tap>
  );
}

/** Quick access: the old dashboard's six shortcuts, in its order. */
function QuickAccess() {
  const QUICK: { label: string; icon: IconName; bg: string; fg: string; to: string }[] = [
    { label: 'Set a goal', icon: 'target', bg: palette.sky, fg: fgc('#2F6FC2'), to: '/goals?new=1' },
    { label: 'Give rewards', icon: 'gift', bg: palette.rose, fg: fgc('#C24A6E'), to: '/goals?tab=reward' },
    { label: 'Progress', icon: 'chart', bg: palette.mint, fg: fgc('#1E8E74'), to: pageByKey('parent-progress')?.to ?? '/' },
    { label: 'Messages', icon: 'message', bg: palette.lilac, fg: fgc('#6550C4'), to: '/messages' },
    { label: 'Children', icon: 'users', bg: palette.butter, fg: fgc('#B7791F'), to: '/children' },
    { label: 'Manage learner', icon: 'sliders', bg: palette.peach, fg: fgc('#C8602D'), to: pageByKey('parent-controls')?.to ?? '/' },
  ];
  return (
    <>
      <SectionTitle title="Quick access" />
      <View style={styles.quickGrid}>
        {QUICK.map((q) => (
          <Tap scaleTo={0.97}
            key={q.label}
            testID={`quick-${q.label}`}
            onPress={() => go(q.to)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.quick]}
          >
            <View style={styles.quickIcon}>
              <Icon name={q.icon} size={22} color={palette.blueDeep} />
            </View>
            <Text style={styles.quickLabel} numberOfLines={1}>{q.label}</Text>
          </Tap>
        ))}
      </View>
    </>
  );
}

/** Goals & rewards: rewards to give first, then goals ending soonest (up to four). */
function GoalsCard({ goals }: { goals: GoalsData | null | 'error' }) {
  const kids: Record<number, { first_name: string }> = {};
  if (goals && goals !== 'error') for (const c of goals.children) kids[c.id] = c;
  const list = goals && goals !== 'error' ? goals.goals.filter((g) => g.status === 'achieved' || g.status === 'active').slice(0, 4) : [];
  return (
    <>
      <SectionTitle title="Goals & rewards" action="All goals" onAction={() => go('/goals')} />
      <Surface>
        {goals === null ? (
          <ActivityIndicator color={palette.blue} style={{ margin: 18 }} />
        ) : goals === 'error' ? (
          <Empty icon="alert" text="Couldn't load goals." />
        ) : !goals.children.length ? (
          <Empty icon="link" text="Link a child to set goals." />
        ) : !list.length ? (
          <Empty icon="target" text="No goals running." action="Set one" onAction={() => go('/goals?new=1')} />
        ) : (
          list.map((g, i) => {
            const won = g.status === 'achieved';
            return (
              <Pressable
                key={g.id}
                onPress={() => go(won ? '/goals?tab=reward' : '/goals')}
                accessibilityRole="button"
                style={({ pressed }) => [styles.goal, i > 0 && styles.divider, pressed && { opacity: 0.7 }]}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.goalTitle} numberOfLines={2}>{won ? `Goal reached: ${g.title}` : g.title}</Text>
                      <Text style={styles.meta} numberOfLines={2}>{kids[g.child_id]?.first_name ?? ''} · {goalLine(g)}</Text>
                    </View>
                    {won ? <Tag label="Reached" kind="good" /> : null}
                  </View>
                  {won ? (
                    <View style={styles.giveBtn}>
                      <Icon name="gift" size={18} color="#14193B" />
                      <Text style={styles.giveText} numberOfLines={1}>Give the reward{g.reward ? `: ${g.reward}` : ''}</Text>
                    </View>
                  ) : (
                    <>
                      <Bar value={pct(g.pct)} color="#F9B233" />
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={styles.meta}>{pct(g.pct)}% · measured by Eschool</Text>
                        {g.reward ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
                            <Icon name="gift" size={14} color={isDark ? '#F9B233' : '#8A5200'} />
                            <Text style={[styles.meta, { color: isDark ? '#F9B233' : '#8A5200' }]} numberOfLines={1}>{g.reward}</Text>
                          </View>
                        ) : null}
                      </View>
                    </>
                  )}
                </View>
              </Pressable>
            );
          })
        )}
      </Surface>
    </>
  );
}

/** Recent activity: what the children finished, grouped by day, filtered by kind (and by child with several). */
function RecentActivity({ d }: { d: Dashboard }) {
  const [kind, setKind] = useState('all');
  const [child, setChild] = useState<number | string>('all');
  const [shown, setShown] = useState(7);
  const list = d.activities.filter((a) => (kind === 'all' || a.kind === kind) && (child === 'all' || a.child_id === child));
  const multi = d.children.length > 1;
  const KINDS: [string, string][] = [['all', 'All'], ['module', 'Modules'], ['quiz', 'Quizzes'], ['course', 'Courses'], ['streak', 'Streaks']];
  let last: string | null = null;
  return (
    <>
      <SectionTitle title="Recent activity" />
      <Surface style={{ padding: 14 }}>
        {multi ? (
          <View style={{ marginBottom: 10 }}>
            <ChildChips kids={d.children} value={child} onChange={(v) => { setChild(v); setShown(7); }} extra={{ key: 'all', label: 'All children' }} />
          </View>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {KINDS.map(([k, label]) => (
            <Pressable
              key={k}
              onPress={() => {
                tap('select');
                setKind(k);
                setShown(7);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === k }}
              aria-pressed={kind === k}
              style={[styles.filter, kind === k && styles.filterOn]}
            >
              <Text style={[styles.filterText, kind === k && { color: palette.blue }]}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {!list.length ? (
          <Empty
            icon="clock"
            text={d.activities.length ? 'Nothing matches this filter.' : d.children.length ? 'No activity yet. Finished modules, quizzes and courses will show here.' : 'Link a child to see what they are working on.'}
          />
        ) : (
          list.slice(0, shown).map((a, i) => {
            const label = dayLabel(a.day, d.today_key);
            const head = label !== last;
            last = label;
            const k = kindOf(a.kind);
            return (
              <View key={i}>
                {head ? <Text style={styles.dayHead}>{label}</Text> : null}
                <View style={styles.act}>
                  <View style={[styles.actIcon, { backgroundColor: k.bg }]}>
                    <Icon name={k.icon} size={17} color={k.fg} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.actTitle} numberOfLines={2}>{a.text}</Text>
                    <Text style={styles.meta} numberOfLines={1}>{[a.sub, multi ? a.child_first : '', a.time_ago].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {Number(a.ep) ? <Text style={styles.ep}>+{a.ep} EP</Text> : null}
                </View>
              </View>
            );
          })
        )}
        {list.length > shown ? (
          <Pressable onPress={() => setShown(shown + 7)} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}>
            <Text style={styles.moreText}>Show more ({list.length - shown})</Text>
          </Pressable>
        ) : null}
      </Surface>
    </>
  );
}

/** My children: rank, points, grade and quiz streak for each child, with their report. */
function Children({ d, onReport }: { d: Dashboard; onReport: (c: DashChild) => void }) {
  return (
    <>
      <SectionTitle title="My children" />
      {d.children.length ? (
        <>
          <Text style={[styles.meta, { marginTop: -6, marginBottom: 10 }]}>
            Rank is this month&apos;s Eschool leaderboard{d.stats.ranked_total ? ` (${d.stats.ranked_total} learners)` : ''}
          </Text>
          <View style={{ gap: 12 }}>
            {d.children.map((c) => (
              <Surface key={c.id} style={{ padding: 16, gap: 14 }}>
                <View style={styles.kidHead}>
                  <Kid c={c} size={48} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.kidName} numberOfLines={1}>{c.full_name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>{[c.grade, c.last_active ? `Active ${c.last_active}` : ''].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <Pressable
                    testID={`report-${c.id}`}
                    onPress={() => {
                      tap('light');
                      onReport(c);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.first_name}'s report`}
                    style={({ pressed }) => [styles.reportBtn, pressed && { opacity: 0.8 }]}
                  >
                    <Icon name="fileText" size={15} color={palette.blue} />
                    <Text style={styles.reportBtnText}>Report</Text>
                  </Pressable>
                </View>
                <View style={styles.statRow}>
                  <Stat value={c.rank ? `#${c.rank}` : 'Not on it'} label="Month rank" />
                  <Stat value={thousands(c.ep_total)} label="Points" />
                  <Stat value={c.has_data && c.letter !== '-' ? c.letter : 'None yet'} label="Grade" hidden={!c.can_see_grades} hiddenWord="Not shared" />
                  <Stat value={`${c.quiz_streak} ${plural(c.quiz_streak, 'day')}`} label="Streak" hidden={!c.can_see_grades} hiddenWord="Not shared" />
                </View>
              </Surface>
            ))}
          </View>
        </>
      ) : (
        <Surface>
          <Empty icon="users" text="No children linked yet." action="Link a child" onAction={() => go(pageByKey('parent-link')?.to ?? '/')} />
        </Surface>
      )}
    </>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The calendar: work completed and live classes, by day; pick a day for what happened on it. */
function Calendar({ d }: { d: Dashboard }) {
  const today = d.today_key;
  const [ty, tm] = today.split('-').map(Number);
  const [view, setView] = useState({ y: ty, m: tm });
  const [selected, setSelected] = useState(today);
  const byDate: Record<string, typeof d.calendar_events> = {};
  for (const e of d.calendar_events) (byDate[e.date] ??= []).push(e);
  const offset = (new Date(view.y, view.m - 1, 1).getDay() + 6) % 7;
  const days = new Date(view.y, view.m, 0).getDate();
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const move = (n: number) => {
    tap('select');
    const t = new Date(view.y, view.m - 1 + n, 1);
    setView({ y: t.getFullYear(), m: t.getMonth() + 1 });
  };
  const evs = (byDate[selected] ?? []).slice().sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  return (
    <>
      <SectionTitle title="Calendar" />
      <Surface style={{ padding: 14 }}>
        <View style={styles.calTop}>
          <Text style={styles.calTitle}>{MONTHS[view.m - 1]} {view.y}</Text>
          <Pressable onPress={() => move(-1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Previous month" style={styles.calNav}>
            <Icon name="chevronLeft" size={18} color={palette.ink} stroke={2.2} />
          </Pressable>
          <Pressable
            onPress={() => {
              tap('select');
              setView({ y: ty, m: tm });
              setSelected(today);
            }}
            accessibilityRole="button"
            style={styles.calToday}
          >
            <Text style={styles.calTodayText}>Today</Text>
          </Pressable>
          <Pressable onPress={() => move(1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Next month" style={styles.calNav}>
            <Icon name="chevronRight" size={18} color={palette.ink} stroke={2.2} />
          </Pressable>
        </View>
        <View style={styles.calRow}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((h) => (
            <Text key={h} style={styles.calHead}>{h}</Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={styles.calRow}>
            {cells.slice(r * 7, r * 7 + 7).map((n, i) => {
              if (!n) return <View key={i} style={styles.calCell} />;
              const key = keyOf(new Date(view.y, view.m - 1, n));
              const list = byDate[key] ?? [];
              const live = list.some((e) => e.kind === 'live');
              const done = list.some((e) => e.kind !== 'live');
              const on = key === selected;
              const isToday = key === today;
              return (
                <Pressable
                  key={i}
                  onPress={() => {
                    tap('select');
                    setSelected(key);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${n} ${MONTHS[view.m - 1]}${isToday ? ', today' : ''}${list.length ? `, ${list.length} item${list.length > 1 ? 's' : ''}` : ''}`}
                  style={styles.calCell}
                >
                  <View style={[styles.calDay, isToday && styles.calIsToday, on && styles.calPicked]}>
                    <Text style={[styles.calNum, isToday && { color: palette.blue, fontFamily: font.textBold }, on && { color: fgc('#fff') }]}>{n}</Text>
                  </View>
                  <View style={styles.dots}>
                    {done ? <View style={[styles.dot, { backgroundColor: palette.teal }]} /> : null}
                    {live ? <View style={[styles.dot, { backgroundColor: palette.blue }]} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={styles.legend}>
          <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: palette.teal }]} /><Text style={styles.meta}>Work completed</Text></View>
          <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: palette.blue }]} /><Text style={styles.meta}>Live class</Text></View>
        </View>
        <View style={styles.dayCard}>
          <Text style={styles.dayCardTitle}>{new Date(`${selected}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
          {evs.length ? (
            evs.map((e, i) => {
              const k = KIND[e.kind === 'live' ? 'live' : 'done'];
              return (
                <View key={i} style={styles.act}>
                  <View style={[styles.actIcon, { width: 32, height: 32, backgroundColor: k.bg }]}>
                    <Icon name={k.icon} size={15} color={k.fg} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.actTitle} numberOfLines={2}>{e.title}</Text>
                    <Text style={styles.meta}>{[e.kind === 'live' ? 'Live class' : e.child, e.time].filter(Boolean).join(' · ')}</Text>
                  </View>
                </View>
              );
            })
          ) : (
            <Text style={styles.meta}>Nothing on this day.</Text>
          )}
        </View>
      </Surface>
    </>
  );
}

/** Progress: each child's course progress, grade, score, quiz streak, last 7 days and courses (or all of them side by side). */
function Progress({ d }: { d: Dashboard }) {
  const kids = d.children;
  const [pick, setPick] = useState<number | string>(kids[0]?.id ?? 0);
  const c = kids.find((k) => k.id === pick);
  const perf = d.performance;
  return (
    <>
      <SectionTitle title="Progress" />
      {kids.length > 1 ? (
        <View style={{ marginTop: -4, marginBottom: 10 }}>
          <ChildChips kids={kids} value={pick} onChange={setPick} extra={{ key: 'compare', label: 'Compare', icon: 'layers' }} />
        </View>
      ) : null}
      <Text style={[styles.meta, { marginBottom: 10 }]}>
        Up to date each time you open this page, from every module test, quiz and course your {kids.length > 1 ? 'children have' : 'child has'} passed. They don&apos;t need to open their dashboard first.
      </Text>
      {!kids.length ? (
        <Surface><Empty icon="chart" text="Progress appears here once you link a child." /></Surface>
      ) : pick === 'compare' ? (
        <Surface style={{ padding: 14, gap: 12 }}>
          <View style={styles.tiles}>
            <Tile value={`${perf.avg_progress || 0}%`} label="Course progress" bg={palette.lilac} />
            <Tile value={perf.has_data ? perf.overall_letter : '-'} label="Average grade" bg={palette.sky} />
            <Tile value={perf.has_data ? `${perf.overall_average}%` : '-'} label="Average score" bg={palette.mint} />
          </View>
          {kids.map((k) => (
            <Pressable key={k.id} onPress={() => setPick(k.id)} accessibilityRole="button" style={({ pressed }) => [styles.cmpRow, pressed && { opacity: 0.7 }]}>
              <Kid c={k} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.actTitle}>{k.first_name}</Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {k.prog ? `${k.modules_completed} modules · ${k.prog.courses.length} ${plural(k.prog.courses.length, 'course')}` : !k.can_see_grades ? 'Not shared' : 'Not started yet'}
                </Text>
                {k.prog ? <View style={{ marginTop: 6 }}><Bar value={k.avg_progress} /></View> : null}
              </View>
              {k.prog ? <Text style={styles.coursePct}>{k.avg_progress}%</Text> : null}
              {k.prog && k.has_grade ? <GradeChip letter={k.letter} /> : <Text style={styles.meta}>-</Text>}
            </Pressable>
          ))}
        </Surface>
      ) : c ? (
        <ChildProgress c={c} />
      ) : null}
    </>
  );
}

function ChildProgress({ c }: { c: DashChild }) {
  const p = c.prog;
  const progressPage = pageByKey('parent-progress')?.to ?? '/';
  return (
    <Surface style={{ padding: 16, gap: 16 }}>
      <View style={styles.kidHead}>
        <Kid c={c} size={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.actTitle} numberOfLines={1}>{c.full_name}</Text>
          <Text style={styles.meta}>{p ? `Updated ${c.updated_ago || 'just now'}` : !c.can_see_grades ? 'Progress not shared' : 'Not started yet'}</Text>
        </View>
        {p && c.has_grade ? <GradeChip letter={c.letter} title={`Overall grade: ${c.score_pct}%`} /> : null}
      </View>
      {p ? (
        <>
          <View style={styles.tiles}>
            <Tile value={`${c.avg_progress}%`} label="Course progress" sub={`${c.modules_completed} modules · ${c.courses_completed} finished`} bg={palette.lilac} />
            <Tile value={c.has_grade ? c.letter : '-'} label="Overall grade" sub={c.has_grade ? `${c.score_pct}%` : 'No grades yet'} bg={palette.sky} />
            <Tile
              value={c.has_grade ? `${c.total_score} / ${c.total_possible}` : '-'}
              label="Total score"
              sub={`${c.has_grade ? Math.floor(c.total_possible / 100) : 0} ${c.total_possible === 100 ? 'subject' : 'subjects'}`}
              bg={palette.mint}
            />
            <Tile value={String(c.quiz_streak)} label="Quiz streak" sub={`${plural(c.quiz_streak, 'day')} in a row`} bg={palette.peach} />
          </View>
          <View>
            <View style={styles.rowBetween}>
              <Text style={styles.subHead}>Last 7 days</Text>
              <Text style={styles.meta}>
                {p.ep_7} EP{p.ep_7 !== p.ep_prev7 ? ` · ${p.ep_7 > p.ep_prev7 ? 'up' : 'down'} ${Math.abs(p.ep_7 - p.ep_prev7)} on the week before` : ' · same as the week before'}
              </Text>
            </View>
            <View style={styles.week} accessible accessibilityLabel={`Last 7 days: ${p.days.map((x) => `${x.label} ${x.ep} EP`).join(', ')}`}>
              {p.days.map((x) => (
                <View key={x.day} style={styles.weekCol}>
                  <Text style={styles.weekEp}>{x.ep || ''}</Text>
                  <View style={styles.weekTrack}>
                    <View style={[styles.weekBar, { height: `${Math.max(x.ep ? 8 : 0, Math.round((100 * x.ep) / Math.max(p.max_day, 1)))}%` }, x.today && { backgroundColor: palette.blue }]} />
                  </View>
                  <Text style={[styles.weekLabel, x.today && { color: palette.blue, fontFamily: font.textBold }]}>{x.label}</Text>
                </View>
              ))}
            </View>
          </View>
          <View style={{ gap: 12 }}>
            <View style={styles.rowBetween}>
              <Text style={styles.subHead}>Courses</Text>
              <Text style={styles.meta}>{p.courses.length} enrolled</Text>
            </View>
            {p.courses.length ? (
              p.courses.map((co) => (
                <View key={co.name} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.actTitle, { flex: 1 }]} numberOfLines={1}>{co.name}</Text>
                    {co.grade ? <Text style={styles.courseGrade}>{co.grade} · {co.score}%</Text> : null}
                    <Text style={styles.coursePct}>{co.progress}%</Text>
                  </View>
                  <Bar value={co.progress} color={co.progress >= 100 ? palette.teal : palette.blue} />
                  <Text style={styles.meta}>
                    {[
                      co.total ? `${co.passed} of ${co.total} module tests passed` : '',
                      co.progress >= 100 ? 'Finished' : co.idle ? `No work for ${co.last}` : co.last ? `Last worked ${co.last}` : 'Not started',
                    ].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.meta}>{c.first_name} hasn&apos;t joined a course yet.</Text>
            )}
          </View>
          {p.strongest || p.behind ? (
            <View style={styles.insights}>
              {p.strongest ? <Insight icon="star" color={palette.teal} text="Strongest" name={p.strongest.name} value={`${p.strongest.score}%`} /> : null}
              {p.weakest && p.weakest.name !== p.strongest?.name ? <Insight icon="target" color={palette.amber} text="Needs work" name={p.weakest.name} value={`${p.weakest.score}%`} /> : null}
              {p.behind && p.behind.progress < 50 ? <Insight icon="clock" color={palette.danger} text="Furthest behind" name={p.behind.name} value={`${p.behind.progress}% done`} /> : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <PillButton label="Set a goal" onPress={() => go(`/goals?new=1&child=${c.id}`)} />
                <PillButton label="Full report" tone="quiet" onPress={() => go(`${progressPage}?child=${c.id}`)} />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <PillButton label="Full report" tone="quiet" onPress={() => go(`${progressPage}?child=${c.id}`)} />
            </View>
          )}
        </>
      ) : (
        <View style={{ gap: 12 }}>
          <Text style={styles.body}>
            {!c.can_see_grades
              ? `Progress is private. ${c.first_name} can share it with you in Settings > Privacy.`
              : `${c.first_name} hasn't passed a module test or quiz yet. Progress appears here the moment they do.`}
          </Text>
          {c.can_see_grades ? (
            <View style={{ flexDirection: 'row' }}>
              <PillButton label="Set a first goal" onPress={() => go(`/goals?new=1&child=${c.id}`)} />
            </View>
          ) : null}
        </View>
      )}
    </Surface>
  );
}

function Insight({ icon, color, text, name, value }: { icon: IconName; color: string; text: string; name: string; value: string }) {
  return (
    <View style={styles.insight}>
      <Icon name={icon} size={15} color={color} />
      <Text style={styles.insightText} numberOfLines={2}>
        {text}: <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{name}</Text> ({value})
      </Text>
    </View>
  );
}

/** Worth your attention (or, before any child is linked, how to start). */
function Attention({ d }: { d: Dashboard }) {
  const tone = (level: string) =>
    level === 'bad' ? [palette.dangerSoft, palette.danger] : level === 'warn' ? [palette.butter, '#9A6A10'] : level === 'good' ? [palette.mint, '#1F8A6A'] : [palette.sky, '#2F6FC2'];
  return (
    <>
      <SectionTitle title={d.children.length ? 'Worth your attention' : 'Get started'} />
      {d.children.length ? <Text style={[styles.meta, { marginTop: -6, marginBottom: 10 }]}>Updated from your children&apos;s latest activity</Text> : null}
      <Surface style={{ padding: 14, gap: 10 }}>
        {!d.children.length ? (
          [
            ['Ask for a link code', 'Your child opens their dashboard and taps "Link a parent" to get a short code.'],
            ['Link them', 'Open Link a child and enter their email and the code.'],
            ['Follow their progress', 'Courses, grades, quizzes and streaks show up here as they study.'],
          ].map(([t, x], i) => (
            <Pressable key={t} disabled={i !== 1} onPress={() => go(pageByKey('parent-link')?.to ?? '/')} style={styles.step}>
              <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actTitle}>{t}</Text>
                <Text style={styles.meta}>{x}</Text>
              </View>
            </Pressable>
          ))
        ) : d.alerts.length ? (
          d.alerts.map((a, i) => {
            const [bg, fg] = tone(a.level);
            return (
              <View key={i} style={[styles.alert, { backgroundColor: bg }]}>
                <Icon name={fromFa(a.icon)} size={18} color={fg} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.alertText}>{a.text}</Text>
                  {d.children.length > 1 ? <Text style={styles.meta}>{a.child}</Text> : null}
                </View>
              </View>
            );
          })
        ) : (
          <View style={[styles.alert, { backgroundColor: palette.mint }]}>
            <Icon name="checkCircle" size={18} color="#1F8A6A" />
            <Text style={[styles.alertText, { flex: 1 }]}>Everything looks good. Nothing needs your attention right now.</Text>
          </View>
        )}
      </Surface>
    </>
  );
}

/** The family leaderboard: the children by average score, with their Eschool rank. */
function FamilyBoard({ d }: { d: Dashboard }) {
  const lb = d.leaderboard;
  return (
    <>
      <SectionTitle title="Family leaderboard" />
      {d.stats.ranked_total ? <Text style={[styles.meta, { marginTop: -6, marginBottom: 10 }]}>Eschool rank is out of {d.stats.ranked_total} learners this month</Text> : null}
      <Surface>
        {lb.length ? (
          lb.map((c, i) => {
            const top = i === 0 && c.has_data && lb.length > 1;
            return (
              <View key={c.id} style={[styles.lbRow, i > 0 && styles.divider]}>
                <Text style={[styles.lbPos, top && { color: fgc('#B7791F') }]}>{i + 1}</Text>
                <Kid c={c} size={36} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.actTitle} numberOfLines={1}>{c.full_name}</Text>
                    {top ? <Icon name="crown" size={14} color="#B7791F" /> : null}
                  </View>
                  <Text style={styles.meta}>Eschool rank {c.rank ? `#${c.rank}` : '-'} · Grade {c.has_data ? c.letter : '-'}</Text>
                </View>
                <Text style={styles.lbScore}>{c.has_data ? `${c.average}%` : '-'}</Text>
              </View>
            );
          })
        ) : (
          <Empty icon="trophy" text="Rankings appear once you link a child." />
        )}
      </Surface>
    </>
  );
}

function Empty({ icon, text, action, onAction }: { icon: IconName; text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty}>
      <IconBadge name={icon} size={44} />
      <Text style={styles.emptyText}>{text}</Text>
      {action && onAction ? <PillButton label={action} tone="soft" onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  hero: { paddingHorizontal: 24, paddingBottom: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  bell: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: 6, right: 5, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#FF5A4E',
    borderWidth: 2, borderColor: palette.surface, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontFamily: font.textHeavy, fontSize: 10, color: '#fff' },
  hello: { ...type.hero, marginTop: 24 },
  lead: { fontFamily: font.text, fontSize: 16, lineHeight: 24, color: palette.inkSoft, marginTop: 4 },
  kidCard: { padding: 16, borderRadius: 16, backgroundColor: palette.surface, gap: 16 },
  kidGrade: { fontFamily: font.text, fontSize: 14, color: palette.inkSoft },
  kidLine: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 2 },
  statRow: { flexDirection: 'row', gap: 8 },
  heroStats: { flexDirection: 'row', gap: 10, marginTop: 16 },
  heroStat: { flex: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 },
  heroNum: { fontFamily: font.textHeavy, fontSize: 24, color: palette.ink },
  heroLabel: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
  sheet: { flex: 1, paddingHorizontal: 24, paddingTop: 8 },
  errorBox: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: isDark ? '#3A2D10' : '#FFF1D2', borderRadius: 12, padding: 16, marginTop: 24 },
  bannerText: { flex: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: isDark ? '#F9D27A' : '#7A4B00' },
  bannerLink: { fontFamily: font.textSemi, fontSize: 14, color: isDark ? '#F9D27A' : '#7A4B00' },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quick: { width: '31%', flexGrow: 1, alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  quickIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  goal: { flexDirection: 'row', gap: 12, padding: 16, alignItems: 'center' },
  giveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 12, backgroundColor: '#F9B233', paddingHorizontal: 12 },
  giveText: { fontFamily: font.textSemi, fontSize: 16, color: '#14193B', flexShrink: 1 },
  goalPct: { width: 56, height: 56, borderRadius: 16, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', gap: 1 },
  goalPctText: { fontFamily: font.textHeavy, fontSize: 15, color: palette.blueInk },
  goalKid: { fontFamily: font.textBold, fontSize: 10.5, color: palette.inkSoft, maxWidth: 52 },
  goalTitle: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 24, color: palette.ink },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  filter: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.paper, justifyContent: 'center' },
  filterOn: { backgroundColor: palette.blueSoft },
  filterText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  dayHead: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase', marginTop: 14, marginBottom: 2 },
  act: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 },
  actIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actTitle: { fontFamily: font.textBold, fontSize: 14.5, lineHeight: 19, color: palette.ink },
  ep: { fontFamily: font.textBold, fontSize: 12, color: palette.teal, backgroundColor: palette.tealSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  more: { alignItems: 'center', paddingTop: 12, marginTop: 6, borderTopWidth: 1, borderColor: palette.line },
  moreText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  kidHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kidName: { fontFamily: font.display, fontSize: 18, color: palette.ink },
  reportBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: palette.blueSoft },
  reportBtnText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  calTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  calTitle: { flex: 1, fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  calNav: { width: 34, height: 34, borderRadius: 12, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  calToday: { height: 34, paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.paper, justifyContent: 'center' },
  calTodayText: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  calRow: { flexDirection: 'row' },
  calHead: { flex: 1, textAlign: 'center', fontFamily: font.textBold, fontSize: 12, color: palette.inkMuted, paddingBottom: 8 },
  calCell: { flex: 1, alignItems: 'center', height: 46 },
  calDay: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  calIsToday: { borderWidth: 2, borderColor: palette.blue },
  calPicked: { backgroundColor: palette.blue, borderColor: palette.blue },
  calNum: { fontFamily: font.textMedium, fontSize: 14, color: palette.ink },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', gap: 16, justifyContent: 'center', marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dayCard: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: palette.paper, gap: 2 },
  dayCardTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: 4 },
  cmpRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  coursePct: { fontFamily: font.textBold, fontSize: 13, color: palette.ink, minWidth: 38, textAlign: 'right' },
  courseGrade: { fontFamily: font.textBold, fontSize: 12, color: palette.inkMuted },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  subHead: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.8, color: palette.inkMuted, textTransform: 'uppercase' },
  week: { flexDirection: 'row', gap: 6, height: 120, marginTop: 10 },
  weekCol: { flex: 1, alignItems: 'center', gap: 4 },
  weekEp: { fontFamily: font.textBold, fontSize: 10.5, color: palette.inkMuted, height: 14 },
  weekTrack: { flex: 1, width: '70%', borderRadius: 8, backgroundColor: palette.paper, justifyContent: 'flex-end', overflow: 'hidden' },
  weekBar: { width: '100%', borderRadius: 8, backgroundColor: '#A9C0FA' },
  weekLabel: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  insights: { gap: 8, backgroundColor: palette.paper, borderRadius: 16, padding: 12 },
  insight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  insightText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: font.textHeavy, fontSize: 13, color: palette.blue },
  alert: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderRadius: 12, padding: 12 },
  alertText: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  lbRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  lbPos: { width: 18, textAlign: 'center', fontFamily: font.textHeavy, fontSize: 15, color: palette.inkMuted },
  lbScore: { fontFamily: font.textHeavy, fontSize: 16, color: palette.ink },
  empty: { alignItems: 'center', gap: 10, padding: 20 },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
