import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, type LearnerShell } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { useEntrance } from '@/components/auth/useEntrance';
import { Avatar, Bar, IconBadge, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { PersonRow } from '@/components/home/PersonRow';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { font, palette, type } from '@/constants/theme';
import {
  courseStatus,
  coursesToShow,
  homeStats,
  timeGreeting,
  type FollowStats,
  type Notification,
  type Person,
  type Starter,
} from '@/lib/learner';
import { useSession } from '@/lib/session';
import { getCourses, stateFrom, type CourseSummary } from '@/lib/courses';
import { grades as gradesOf, overview } from '@/lib/progress';
import { nairobiDateKey } from '@/lib/learner';
import { loadSchedule, type Schedule } from '@/lib/schedule';

type Data = {
  shell: LearnerShell;
  items: Record<string, string | null>;
  starter: Starter | null;
  follow: FollowStats | null;
  unread: number;
  people: Person[];
  catalog: CourseSummary[];
  schedule: Schedule | null;
};


/** The learner's home: the old dashboard's content (greeting, quote, numbers, Getting started, courses, friends). */
export function LearnerHome() {
  const insets = useSafeAreaInsets();
  const { api, user, signOut } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hideWin, setHideWin] = useState(false);
  const first = useRef(true);

  const fetchAll = useCallback(async (): Promise<Data> => {
    const month = nairobiDateKey().slice(0, 8);
    const [shell, storage, starter, follow, notes, people, list, schedule] = await Promise.all([
        api.learnerShell(),
        api.old<{ items: Record<string, string | null> }>('/api/storage'),
        api.old<Starter>('/api/starter').catch(() => null),
        api.old<FollowStats>('/api/people/follow-stats').catch(() => null),
        api.old<Notification[]>('/api/notifications').catch(() => [] as Notification[]),
        api.old<{ people: Person[] }>('/api/people?type=friends&q=').catch(() => ({ people: [] as Person[] })),
        getCourses(api).catch(() => null),
        loadSchedule(api, month + '01', month + '31').catch(() => null),
      ]);
    return {
      shell,
      items: storage.items || {},
      starter,
      follow,
      unread: Array.isArray(notes) ? notes.filter((n) => !n.read).length : 0,
      people: (people.people || []).slice(0, 3),
      catalog: list?.courses ?? [],
      schedule,
    };
  }, [api]);

  const load = useCallback(
    () =>
      fetchAll()
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load your home. Pull down to try again.')),
    [fetchAll],
  );

  // load when the screen opens...
  useEffect(() => {
    fetchAll()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load your home. Pull down to try again.'));
  }, [fetchAll]);
  // ...and again when coming back to it (e.g. after reading notifications or adding friends)
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      load();
    }, [load]),
  );

  const hero = useEntrance(0);
  const sheet = useEntrance(1, 24);
  const later = useEntrance(2, 24);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const shell = data?.shell;
  const stats = data && shell ? homeStats(data.items, shell) : null;
  const courses = data && shell ? coursesToShow(data.items, shell) : [];
  const starter = data?.starter;
  const showStarter = !!starter?.success && !starter.all_done && (starter.steps || []).length > 0;
  const won = !!starter?.success && starter.just_finished && !hideWin;
  const friends = data?.follow ? Number(data.follow.friends ?? data.follow.friends_followers) || 0 : 0;
  const requests = data?.follow ? Number(data.follow.friend_requests) || 0 : 0;
  const name = shell?.firstname || user?.firstname || 'there';

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.blue} progressViewOffset={insets.top} />}
      >
        {/* the old dashboard's welcome: badge picture, notifications, greeting and today's quote */}
        <Animated.View style={[styles.heroInner, { paddingTop: insets.top + 12 }, hero]}>
          <View style={styles.topRow}>
            <Pressable
              testID="open-settings"
              onPress={() => {
                tap('light');
                router.push('/settings');
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Your profile and settings"
              style={({ pressed }) => [styles.me, pressed && { opacity: 0.8 }]}
            >
              <Avatar url={shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={46} />
            </Pressable>
            <Pressable
              onPress={() => {
                tap('light');
                router.push('/notifications');
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={data?.unread ? `Notifications, ${data.unread} unread` : 'Notifications'}
              style={({ pressed }) => [styles.bell, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="bell" size={22} color={palette.ink} />
              {data?.unread ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{data.unread > 9 ? '9+' : data.unread}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          <Text style={styles.hello}>{timeGreeting()}</Text>
          <Text style={styles.name} accessibilityRole="header" numberOfLines={1}>
            Welcome back, {name}
          </Text>
          {shell?.quote_text ? (
            <View style={styles.quoteCard}>
              <Icon name="sparkle" size={16} color={palette.blue} />
              <Text style={styles.quote}>
                {shell.quote_text} <Text style={styles.quoteBy}>— {shell.quote_author}</Text>
              </Text>
            </View>
          ) : null}
        </Animated.View>

        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 32 }, sheet]}>
          {!data && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.errorText}>{error}</Text>
              <PillButton label="Try again" tone="soft" onPress={load} />
            </View>
          ) : null}

          {stats ? (
            <Pressable
              testID="open-progress"
              onPress={() => {
                tap('light');
                router.navigate('/progress');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Your progress: ${stats.activeCourses} active courses, ${stats.avgProgress}% average progress, module streak ${stats.moduleStreak}. Open Progress`}
              style={({ pressed }) => pressed && { transform: [{ scale: 0.99 }], opacity: 0.95 }}
            >
              <Surface style={styles.stats}>
                <Stat value={String(stats.activeCourses)} label="Active courses" />
                <View style={styles.statRule} />
                <Stat value={`${stats.avgProgress}%`} label="Avg. progress" />
                <View style={styles.statRule} />
                <Stat value={String(stats.moduleStreak)} label="Module streak" hint="days in a row" flame={stats.moduleStreak > 0} />
              </Surface>
              <View style={styles.progressLink}>
                <Text style={styles.progressLinkText}>See grades, EP and study time</Text>
                <Icon name="chevronRight" size={15} color={palette.blue} stroke={2.2} />
              </View>
            </Pressable>
          ) : null}

          <Animated.View style={later}>
            {won ? (
              <Surface style={styles.win}>
                <IconBadge name="sparkle" color="#fff" bg={palette.teal} size={48} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.winTitle}>You finished Getting started!</Text>
                  <Text style={styles.winText}>
                    You earned the <Text style={{ fontFamily: font.textBold }}>Hello, Eschool</Text> badge
                    {starter?.new_ep ? ` and +${starter.new_ep} EP` : ''}. Welcome aboard.
                  </Text>
                  <View style={{ flexDirection: 'row', marginTop: 12 }}>
                    <PillButton label="Close" tone="quiet" onPress={() => setHideWin(true)} />
                  </View>
                </View>
              </Surface>
            ) : null}

            {showStarter && !won && starter ? <GettingStarted starter={starter} /> : null}

            <QuickActions />

            {data ? (
              <>
                <SectionTitle title="My courses" action="All courses" onAction={() => router.push('/courses')} />
                {courses.length ? (
                  <Surface>
                    {courses.map(({ enrollment, course }, i) => {
                      const status = courseStatus(enrollment.progress);
                      return (
                        <Pressable
                          key={course.id}
                          onPress={() => {
                            tap('light');
                            router.push({ pathname: '/course/[id]', params: { id: course.id } });
                          }}
                          style={({ pressed }) => [styles.course, i > 0 && styles.divider, pressed && { opacity: 0.7 }]}
                          accessibilityRole="button"
                          accessibilityLabel={`${course.name}, ${status}, ${enrollment.progress}%`}
                        >
                          <IconBadge name={course.icon} color={course.color} bg={`${course.color}18`} size={46} />
                          <View style={{ flex: 1, gap: 6 }}>
                            <Text style={styles.courseName} numberOfLines={2}>
                              {course.name}
                            </Text>
                            <View style={styles.courseMeta}>
                              <View style={{ flex: 1 }}>
                                <Bar value={enrollment.progress} color={status === 'Completed' ? palette.teal : palette.blue} />
                              </View>
                              <Text style={styles.coursePct}>{enrollment.progress}%</Text>
                            </View>
                            <Text style={[styles.status, status === 'Completed' && { color: palette.teal }, status === 'In progress' && { color: palette.blue }]}>
                              {status === 'Completed' ? '✓ Completed' : status}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </Surface>
                ) : (
                  <Surface style={styles.empty}>
                    <IconBadge name="book" size={52} />
                    <Text style={styles.emptyTitle}>No courses yet</Text>
                    <Text style={styles.emptyText}>You haven’t started a course yet. Pick one and your progress shows up here, and on the website too.</Text>
                    <View style={{ marginTop: 14 }}>
                      <PillButton label="Browse courses" onPress={() => router.push('/courses')} />
                    </View>
                  </Surface>
                )}

                {data.catalog.length ? <ScoreStats items={data.items} email={shell?.email ?? ''} userId={user?.id ?? 0} catalog={data.catalog} /> : null}
                <RecentActivity items={data.items} email={shell?.email ?? ''} />
                <MonthCalendar items={data.items} email={shell?.email ?? ''} schedule={data.schedule} />

                <SectionTitle title="Friends" action="Find learners" onAction={() => router.push('/friends')} />
                <Surface style={{ paddingHorizontal: 16 }}>
                  <View style={styles.friendHead}>
                    <IconBadge name="users" size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.friendCount}>
                        {friends} friend{friends === 1 ? '' : 's'}
                      </Text>
                      <Text style={styles.meta}>Learners you’re connected with</Text>
                    </View>
                  </View>
                  {requests ? (
                    <Pressable
                      onPress={() => router.push('/profile')}
                      accessibilityRole="button"
                      testID="friend-requests-link"
                      style={({ pressed }) => [styles.requests, pressed && { opacity: 0.8 }]}
                    >
                      <Icon name="userPlus" size={18} color={palette.blue} />
                      <Text style={styles.requestsText}>
                        {requests} friend request{requests === 1 ? '' : 's'} waiting
                      </Text>
                      <Text style={styles.review}>Review</Text>
                      <Icon name="chevronRight" size={16} color={palette.blue} stroke={2.2} />
                    </Pressable>
                  ) : null}
                  {data.people.length ? (
                    <View style={styles.divider}>
                      <Text style={[type.overline, { marginTop: 14, marginBottom: 2 }]}>PEOPLE YOU MAY KNOW</Text>
                      {data.people.map((p) => (
                        <PersonRow key={`${p.id}-${p.state}`} person={p} onChanged={load} />
                      ))}
                    </View>
                  ) : (
                    <Text style={[styles.meta, { paddingBottom: 16 }]}>No learners to show yet.</Text>
                  )}
                </Surface>

                <View style={styles.account}>
                  <Text style={styles.meta} numberOfLines={1}>
                    Signed in as {shell?.email ?? user?.email}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <PillButton label="Settings" tone="quiet" onPress={() => router.push('/settings')} />
                    <PillButton label="Sign out" tone="quiet" onPress={signOut} />
                  </View>
                </View>
              </>
            ) : null}
          </Animated.View>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function Stat({ value, label, hint, flame }: { value: string; label: string; hint?: string; flame?: boolean }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {flame ? <Icon name="flame" size={18} color={palette.amber} stroke={2} /> : null}
        <Text style={styles.statValue}>{value}</Text>
      </View>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </View>
  );
}

/** Getting started: the steps from the old dashboard, each worth EP; it goes away when all are done. */
function GettingStarted({ starter }: { starter: Starter }) {
  const total = starter.steps.length;
  const pct = Math.round((100 * starter.done) / total);
  return (
    <>
      <SectionTitle title="Getting started" />
      <Surface style={{ padding: 16 }}>
        <View style={styles.gsHead}>
          <Text style={styles.gsSub}>
            {starter.new_ep
              ? `Nice! You just earned +${starter.new_ep} EP. Keep going: each step gives +10 EP.`
              : `${total === 5 ? 'Five' : total} quick steps to get going on Eschool. Each one gives you +10 EP.`}
          </Text>
          <Text style={styles.gsCount}>
            <Text style={{ fontFamily: font.textHeavy, color: palette.ink }}>{starter.done}</Text> / {total}
          </Text>
        </View>
        <View style={{ marginTop: 12, marginBottom: 6 }} accessible accessibilityLabel={`Getting started, ${pct}% done`}>
          <Bar value={pct} color={palette.teal} height={8} />
        </View>
        {starter.steps.map((s) => {
          // where each step is done in the app
          const to = ({ module: '/courses', friend: '/friends', goal: '/schedule?tab=goals', mission: '/career', parent: '/settings/parents' } as Record<string, string>)[s.key];
          const opensInApp = !!to && !s.done;
          const row = (
            <View style={styles.step}>
              <IconBadge name={s.done ? 'check' : fromFa(s.icon)} color={s.done ? '#fff' : palette.blue} bg={s.done ? palette.teal : palette.blueSoft} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepTitle, s.done && styles.stepDone]}>{s.title}</Text>
                <Text style={styles.meta}>{s.done ? `Done · +${s.ep} EP` : s.hint}</Text>
              </View>
              {s.done ? null : <Text style={styles.ep}>+{s.ep} EP</Text>}
              {opensInApp ? <Icon name="chevronRight" size={16} color={palette.inkFaint} stroke={2.2} /> : null}
            </View>
          );
          return opensInApp ? (
            <Pressable key={s.key} testID={`step-${s.key}`} onPress={() => (s.key === 'module' ? router.navigate('/courses') : router.push(to as never))} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.7 }}>
              {row}
            </Pressable>
          ) : (
            <View key={s.key}>{row}</View>
          );
        })}
      </Surface>
    </>
  );
}


/** Quick Actions: the old dashboard's six shortcuts, in its order. */
const QUICK: { key: string; label: string; icon: IconName; bg: string; fg: string; to: string }[] = [
  { key: 'profile', label: 'Profile', icon: 'user', bg: palette.sky, fg: '#2F6FC2', to: '/profile' },
  { key: 'leaderboard', label: 'Leaderboard', icon: 'trophy', bg: palette.butter, fg: '#B7791F', to: '/leaderboard' },
  { key: 'achievements', label: 'Achievements', icon: 'award', bg: palette.lilac, fg: '#6550C4', to: '/achievements' },
  { key: 'points', label: 'Eschool Points', icon: 'coins', bg: palette.peach, fg: '#C8602D', to: '/points' },
  { key: 'teachers', label: 'Teachers', icon: 'users', bg: palette.mint, fg: '#1E8E74', to: '/teachers' },
  { key: 'plans', label: 'Plans', icon: 'crown', bg: palette.rose, fg: '#C24A6E', to: '/plans' },
];

function QuickActions() {
  return (
    <>
      <SectionTitle title="Quick actions" />
      <View style={styles.quickGrid}>
        {QUICK.map((q) => (
          <Pressable
            key={q.key}
            testID={`quick-${q.key}`}
            onPress={() => {
              tap('light');
              router.push(q.to as never);
            }}
            accessibilityRole="button"
            accessibilityLabel={q.label}
            style={({ pressed }) => [styles.quick, pressed && { transform: [{ scale: 0.97 }] }]}
          >
            <View style={[styles.quickIcon, { backgroundColor: q.bg }]}>
              <Icon name={q.icon} size={22} color={q.fg} />
            </View>
            <Text style={styles.quickLabel} numberOfLines={1}>{q.label}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

/** Total score, overall grade, assessments and quiz streak: worked out as on the old dashboard (and Progress). */
function ScoreStats({ items, email, userId, catalog }: { items: Record<string, string | null>; email: string; userId: number; catalog: CourseSummary[] }) {
  const state = stateFrom(items, email, userId, catalog);
  const g = gradesOf(state, catalog);
  const ov = overview(state, catalog);
  const results = g.subjects.reduce((t, s) => t + s.items.length, 0);
  const avg = g.subjects.length ? Math.round(g.totalScore / g.subjects.length) : 0;
  const cells = [
    { label: 'Total score', value: g.subjects.length ? `${g.totalScore}` : '—', sub: g.subjects.length ? `out of ${g.totalPossible} · avg ${avg}%` : 'No results yet', bg: palette.sky },
    { label: 'Overall grade', value: g.overallGrade, sub: g.gradedCount ? `${g.overallPercent}% average` : 'After your first quiz', bg: palette.mint },
    { label: 'Assessments', value: String(results), sub: `${ov.enrolled.length} course${ov.enrolled.length === 1 ? '' : 's'}`, bg: palette.lilac },
    { label: 'Quiz streak', value: String(ov.quiz.current), sub: ov.quiz.line, bg: palette.peach },
  ];
  return (
    <Pressable onPress={() => router.navigate('/progress')} accessibilityRole="button" accessibilityLabel="Your scores. Open Progress" style={({ pressed }) => [styles.scoreGrid, pressed && { opacity: 0.92 }]}>
      {cells.map((c) => (
        <View key={c.label} style={[styles.scoreCell, { backgroundColor: c.bg }]} accessible accessibilityLabel={`${c.label}: ${c.value}, ${c.sub}`}>
          <Text style={styles.scoreValue}>{c.value}</Text>
          <Text style={styles.scoreLabel}>{c.label}</Text>
          <Text style={styles.scoreSub} numberOfLines={1}>{c.sub}</Text>
        </View>
      ))}
    </Pressable>
  );
}

type Act = { type?: string; action?: string; event?: string; courseName?: string; extra?: string; timestamp?: number | string; message?: string };
const ACT_ICON: Record<string, IconName> = {
  start: 'play', complete: 'checkCircle', 'quiz-start': 'list', 'quiz-pass': 'trophy', 'quiz-fail': 'xCircle', 'quiz-done': 'checkCircle',
  'event-added': 'calendar', 'event-completed': 'calendar', 'event-deleted': 'calendar', 'event-updated': 'calendar', 'event-incomplete': 'alert',
};
/** normalizeActivityType() from the old dashboard */
function actType(a: Act): string | null {
  const raw = String(a.type || a.action || a.event || '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[_\s]+/g, '-');
  if (ACT_ICON[raw]) return raw;
  const has = (...w: string[]) => w.some((x) => raw.includes(x));
  if (has('event')) {
    if (has('add', 'creat', 'schedul')) return 'event-added';
    if (has('incomplete', 'miss')) return 'event-incomplete';
    if (has('complet', 'done', 'finish')) return 'event-completed';
    if (has('delet', 'remov')) return 'event-deleted';
    if (has('updat', 'edit')) return 'event-updated';
    return null;
  }
  if (has('quiz', 'test', 'exam', 'assessment')) return has('pass') ? 'quiz-pass' : has('fail') ? 'quiz-fail' : has('start', 'begin', 'open') ? 'quiz-start' : 'quiz-done';
  if (has('start', 'begin', 'enrol', 'enroll', 'join', 'open')) return 'start';
  if (has('complet', 'finish')) return 'complete';
  return null;
}
function actText(a: Act): string {
  const n = a.courseName ?? '';
  const x = a.extra ?? '';
  switch (actType(a)) {
    case 'start': return `You started "${n}"`;
    case 'complete': return `You completed "${n}"`;
    case 'quiz-start': return `You started the "${n}" quiz`;
    case 'quiz-pass': return `You passed the "${n}" quiz (${x})`;
    case 'quiz-fail': return `You attempted the "${n}" quiz (${x})`;
    case 'quiz-done': return `You completed the "${n}" quiz${x ? ` (${x})` : ''}`;
    case 'event-added': return `You scheduled "${n}"${x ? ` — ${x}` : ''}`;
    case 'event-completed': return `You completed the event "${n}"`;
    case 'event-deleted': return `You deleted the event "${n}"`;
    case 'event-updated': return `You updated the event "${n}"`;
    case 'event-incomplete': return `You missed the event "${n}"`;
    default: return a.message || (n ? `${String(a.type || 'Activity').replace(/[-_]+/g, ' ')}: "${n}"` : 'Recent activity');
  }
}
function actAgo(ts: unknown): string {
  const t = typeof ts === 'string' ? Date.parse(ts) : Number(ts);
  if (!t || Number.isNaN(t)) return '';
  const d = Math.floor((Date.now() - t) / 1000);
  if (d < 60) return 'Just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} hr ago`;
  if (d < 172800) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Recent Activity: the same list as the old dashboard (5, then "Show all"). */
function RecentActivity({ items, email }: { items: Record<string, string | null>; email: string }) {
  const [all, setAll] = useState(false);
  let list: Act[] = [];
  try {
    const v = JSON.parse(items[`recentActivity_${email}`] || '[]');
    list = Array.isArray(v) ? v : [];
  } catch {
    list = [];
  }
  return (
    <>
      <SectionTitle title="Recent activity" />
      <Surface style={{ paddingHorizontal: 16, paddingVertical: list.length ? 6 : 0 }}>
        {list.length ? (
          <>
            {list.slice(0, all ? list.length : 5).map((a, i) => {
              const kind = actType(a);
              return (
                <View key={i} style={[styles.act, i > 0 && styles.divider]}>
                  <View style={[styles.actIcon, kind === 'quiz-fail' || kind === 'event-incomplete' ? { backgroundColor: palette.dangerSoft } : null]}>
                    <Icon name={ACT_ICON[kind ?? ''] ?? 'clock'} size={17} color={kind === 'quiz-fail' || kind === 'event-incomplete' ? palette.danger : palette.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.actText}>{actText(a)}</Text>
                    <Text style={styles.meta}>{actAgo(a.timestamp)}</Text>
                  </View>
                </View>
              );
            })}
            {list.length > 5 ? (
              <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}>
                <Text style={styles.moreText}>{all ? 'Show less' : `Show all ${list.length}`}</Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <View style={styles.empty}>
            <IconBadge name="clock" size={48} />
            <Text style={styles.emptyText}>No recent activity yet. Start a course or quiz to see it here.</Text>
            <View style={{ marginTop: 12 }}>
              <PillButton label="Browse courses" onPress={() => router.push('/courses')} />
            </View>
          </View>
        )}
      </Surface>
    </>
  );
}

type Ev = { title: string; time: string; completed: boolean; missed: boolean; dateKey: string };
/** loadScheduleEvents(): the events the Schedule page saved. */
function scheduleEvents(items: Record<string, string | null>, email: string): Ev[] {
  try {
    let v = JSON.parse(items[`scheduleData_${email}`] || '[]');
    if (v && !Array.isArray(v) && Array.isArray(v.events)) v = v.events;
    if (!Array.isArray(v)) return [];
    return v
      .filter((e: Record<string, unknown>) => e && !e.deleted)
      .map((e: Record<string, unknown>) => {
        let dateKey: string | null = null;
        if (e.year !== undefined && e.month !== undefined && e.day !== undefined) {
          dateKey = `${e.year}-${String(Number(e.month) + 1).padStart(2, '0')}-${String(e.day).padStart(2, '0')}`;
        } else {
          const d = e.date ?? e.dueDate ?? e.due_date ?? e.start ?? e.day;
          const m = typeof d === 'string' ? d.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
          dateKey = m ? `${m[1]}-${m[2]}-${m[3]}` : d ? nairobiDateKey(new Date(d as string)) : null;
        }
        return {
          title: String(e.title || e.name || e.courseName || 'Untitled event'),
          time: String(e.time || e.startTime || e.start_time || ''),
          completed: !!(e.completed || e.done || e.status === 'completed'),
          missed: e.status === 'incomplete',
          dateKey: dateKey ?? '',
        };
      })
      .filter((e: Ev) => e.dateKey);
  } catch {
    return [];
  }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The old dashboard's calendar: this month, today ringed, days with Schedule events marked; tap a day to see them. */
function MonthCalendar({ items, email, schedule }: { items: Record<string, string | null>; email: string; schedule: Schedule | null }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [y, m, today] = nairobiDateKey().split('-').map(Number);
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDay: Record<number, Ev[]> = {};
  // the events in the account (where the Schedule keeps them), and any still only in old saved storage
  const fromAccount: Ev[] = (schedule?.items ?? []).map((i) => ({ title: i.title, time: i.time ?? '', completed: i.status === 'done', missed: i.status === 'missed', dateKey: i.day }));
  for (const e of [...fromAccount, ...scheduleEvents(items, email)]) {
    const [ey, em, ed] = e.dateKey.split('-').map(Number);
    if (ey === y && em === m) (byDay[ed] ??= []).push(e);
  }
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const list = picked ? byDay[picked] ?? [] : [];
  return (
    <>
      <SectionTitle title={`${MONTHS[m - 1]} ${y}`} action="Full calendar" onAction={() => router.push('/schedule')} />
      <Surface style={{ padding: 14 }}>
        <View style={styles.calRow}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <Text key={d} style={styles.calHead}>{d}</Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={styles.calRow}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} style={styles.calCell} />;
              const ev = byDay[d];
              const isToday = d === today;
              const on = picked === d;
              return (
                <Pressable
                  key={i}
                  onPress={() => {
                    tap('select');
                    setPicked(on ? null : d);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${MONTHS[m - 1]} ${d}${isToday ? ', today' : ''}${ev ? `, ${ev.length} event${ev.length === 1 ? '' : 's'}` : ''}${ev?.some((e) => e.missed) ? ', missed' : ''}`}
                  style={styles.calCell}
                >
                  <View style={[styles.calDay, isToday && styles.calToday, on && styles.calPicked]}>
                    <Text style={[styles.calNum, isToday && { color: palette.blue, fontFamily: font.textBold }, on && { color: '#fff' }]}>{d}</Text>
                  </View>
                  {ev ? <View style={[styles.calDot, ev.some((e) => e.missed) && { backgroundColor: palette.danger }]} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
        {picked ? (
          <View style={styles.dayCard}>
            <Text style={styles.dayCardTitle}>{MONTHS[m - 1]} {picked}</Text>
            {list.length ? (
              list.map((e, i) => (
                <View key={i} style={styles.dayEvent}>
                  <Icon name={e.completed ? 'checkCircle' : e.missed ? 'alert' : 'calendar'} size={16} color={e.completed ? palette.teal : e.missed ? palette.danger : palette.blue} />
                  <Text style={styles.actText} numberOfLines={1}>{e.title}</Text>
                  {e.time ? <Text style={styles.meta}>{e.time}</Text> : null}
                </View>
              ))
            ) : (
              <Text style={styles.meta}>Nothing planned for this day.</Text>
            )}
          </View>
        ) : null}
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  heroInner: { paddingHorizontal: 20, paddingBottom: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  me: { width: 46, height: 46 },
  progressLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10 },
  progressLinkText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  bell: { width: 46, height: 46, borderRadius: 23, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 6,
    right: 5,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#FF5A4E',
    borderWidth: 2,
    borderColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: font.textHeavy, fontSize: 10, color: '#fff' },
  hello: { fontFamily: font.textSemi, fontSize: 15, color: palette.inkMuted, marginTop: 22 },
  name: { ...type.hero, fontSize: 30, lineHeight: 36, marginTop: 2 },
  quoteCard: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: palette.sky, borderRadius: 18, padding: 14, marginTop: 16 },
  quote: { flex: 1, fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
  quoteBy: { fontFamily: font.textBold, fontSize: 13, color: palette.inkMuted },
  sheet: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quick: { width: '31.5%', flexGrow: 1, alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  quickIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: font.textSemi, fontSize: 13, color: palette.ink },
  scoreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  scoreCell: { width: '48%', flexGrow: 1, borderRadius: 18, padding: 14 },
  scoreValue: { fontFamily: font.textHeavy, fontSize: 24, color: palette.ink },
  scoreLabel: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink, marginTop: 2 },
  scoreSub: { fontFamily: font.textMedium, fontSize: 12, color: palette.inkSoft, marginTop: 2 },
  act: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 12 },
  actIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  actText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 19, color: palette.ink },
  more: { alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderColor: palette.line },
  moreText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  calRow: { flexDirection: 'row' },
  calHead: { flex: 1, textAlign: 'center', fontFamily: font.textBold, fontSize: 12, color: palette.inkMuted, paddingBottom: 8 },
  calCell: { flex: 1, alignItems: 'center', height: 44 },
  calDay: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  calToday: { borderWidth: 2, borderColor: palette.blue },
  calPicked: { backgroundColor: palette.blue, borderColor: palette.blue },
  calNum: { fontFamily: font.textMedium, fontSize: 14, color: palette.ink },
  calDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.amber, marginTop: 1 },
  dayCard: { marginTop: 8, padding: 12, borderRadius: 14, backgroundColor: palette.paper, gap: 8 },
  dayCardTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  dayEvent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorBox: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginBottom: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  stats: { flexDirection: 'row', paddingVertical: 18 },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statRule: { width: StyleSheet.hairlineWidth, backgroundColor: palette.lineStrong, marginVertical: 4 },
  statValue: { fontFamily: font.textHeavy, fontSize: 26, color: palette.ink, letterSpacing: -0.5 },
  statLabel: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkSoft, marginTop: 2 },
  statHint: { fontFamily: font.textMedium, fontSize: 11, color: palette.inkFaint, marginTop: 1 },
  win: { flexDirection: 'row', gap: 14, padding: 16, marginTop: 20, borderColor: '#BFE8E1', backgroundColor: '#F3FBF9' },
  winTitle: { fontFamily: font.display, fontSize: 19, color: palette.ink },
  winText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 4 },
  gsHead: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  gsSub: { flex: 1, fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  gsCount: { fontFamily: font.textSemi, fontSize: 14, color: palette.inkMuted },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  stepTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  stepDone: { color: palette.inkMuted },
  ep: { fontFamily: font.textBold, fontSize: 12, color: palette.teal, backgroundColor: palette.tealSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted, marginTop: 1 },
  course: { flexDirection: 'row', gap: 14, padding: 16, alignItems: 'flex-start' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  courseName: { fontFamily: font.textBold, fontSize: 15.5, lineHeight: 21, color: palette.ink },
  courseMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  coursePct: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft, minWidth: 36, textAlign: 'right' },
  status: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted },
  empty: { alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontFamily: font.display, fontSize: 20, color: palette.ink, marginTop: 4 },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
  friendHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
  friendCount: { fontFamily: font.textHeavy, fontSize: 18, color: palette.ink },
  requests: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.blueSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  requestsText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, color: palette.blueInk },
  review: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'space-between', marginTop: 32 },
});
