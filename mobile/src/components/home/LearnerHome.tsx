import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, type LearnerShell } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { useEntrance } from '@/components/auth/useEntrance';
import { Avatar, Bar, IconBadge, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { PersonRow } from '@/components/home/PersonRow';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { font, palette, statusBar, type, isDark } from '@/constants/theme';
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
import { grades as gradesOf, overview, shortCourseName } from '@/lib/progress';
import { nairobiDateKey } from '@/lib/learner';
import { loadSchedule, timeRange, type Schedule } from '@/lib/schedule';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { Sheet } from '@/components/settings/kit';
import { getItem, setItem } from '@/lib/storage';
import { FillBar, PopIn, Tap } from '@/components/motion';
import { Note, Thread } from '@/components/kit';
import { Wordmark } from '@/components/brand/Logo';
import { COURSES } from '@/constants/courses';
import { useFabRoom } from '@/components/shell/Notes';
import { fgc } from '@/lib/appearance';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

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
  const fabRoom = useFabRoom();
  const { api, user, signOut } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [search, setSearch] = useState('');
  const [gsOpen, setGsOpen] = useState(false);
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

  // Getting started pops up by itself once (the first time you sign in); after that it waits in its strip
  const firstSteps = !!data?.starter?.success && !data.starter.all_done && (data.starter.steps || []).length > 0;
  useEffect(() => {
    if (!firstSteps || !user?.id) return;
    let alive = true;
    const key = `eschool.gs.seen.${user.id}`;
    getItem(key).then((seen) => {
      if (!alive || seen) return;
      setItem(key, '1').catch(() => {});
      setGsOpen(true);
    });
    return () => {
      alive = false;
    };
  }, [firstSteps, user?.id]);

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
  // the course you're furthest into and haven't finished: the navy card at the top
  const resume = courses.find((c) => c.enrollment.progress > 0 && c.enrollment.progress < 100) ?? null;
  const starter = data?.starter;
  const showStarter = !!starter?.success && !starter.all_done && (starter.steps || []).length > 0;
  const won = !!starter?.success && starter.just_finished && !hideWin;
  const friends = data?.follow ? Number(data.follow.friends ?? data.follow.friends_followers) || 0 : 0;
  const requests = data?.follow ? Number(data.follow.friend_requests) || 0 : 0;
  const name = shell?.firstname || user?.firstname || 'there';

  return (
    <View style={styles.screen}>
      <StatusBar style={statusBar} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.blue} progressViewOffset={insets.top} />}
      >
        {/* the old dashboard's welcome: badge picture, notifications, greeting and today's quote */}
        <Animated.View style={[styles.heroInner, { paddingTop: insets.top + 12 }, hero]}>
          {/* menu, the Eschool name, notifications and you; then search */}
          <View style={styles.topRow}>
            <MenuButton bare />
            <Wordmark size={22} color={palette.ink} style={{ marginLeft: 2 }} />
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={() => {
                tap('light');
                router.push('/notifications');
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={data?.unread ? `Notifications, ${data.unread} unread` : 'Notifications'}
              style={({ pressed }) => [styles.bell, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="bell" size={24} color={palette.ink} stroke={2} />
              {data?.unread ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{data.unread > 9 ? '9+' : data.unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              testID="open-profile"
              onPress={() => {
                tap('light');
                router.navigate('/menu');
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Your profile"
              style={({ pressed }) => [styles.me, pressed && { opacity: 0.8 }]}
            >
              <Avatar url={shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={36} />
            </Pressable>
          </View>
          <Text style={styles.hello} accessibilityRole="header">
            {timeGreeting()}, {name}
          </Text>
          {shell?.quote_text ? (
            <Text style={styles.quote}>
              “{shell.quote_text}” {shell.quote_author}
            </Text>
          ) : null}
          <View style={styles.searchRow}>
            <View style={styles.searchBox}>
              <Icon name="search" size={20} color={palette.inkSoft} stroke={2} />
              <TextInput
                testID="home-search"
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => {
                  router.navigate({ pathname: '/courses', params: { q: search.trim() } });
                  setSearch('');
                }}
                placeholder="Search courses"
                placeholderTextColor={palette.inkFaint}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
                accessibilityLabel="Search for a course"
                style={styles.searchInput}
              />
            </View>
            <Pressable
              onPress={() => {
                tap('light');
                router.navigate('/courses');
              }}
              accessibilityRole="button"
              accessibilityLabel="Browse courses by grade and sort"
              style={({ pressed }) => [styles.filter, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="sliders" size={20} color={palette.blueDeep} stroke={2} />
            </Pressable>
          </View>
          {showStarter && !won && starter ? (
            <Pressable
              testID="gs-strip"
              onPress={() => {
                tap('light');
                setGsOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Getting started, ${starter.done} of ${starter.steps.length} done. Open the steps`}
              style={({ pressed }) => [styles.gsStrip, pressed && { opacity: 0.85 }]}
            >
              <View style={styles.gsStripIcon}>
                <Icon name="rocket" size={18} color={palette.blue} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.gsStripTitle}>
                  Getting started <Text style={styles.gsStripCount}>· {starter.done} of {starter.steps.length} done</Text>
                </Text>
                <Thread total={starter.steps.length} done={starter.done} size={8} />
              </View>
              <Icon name="chevronRight" size={18} color={palette.inkSoft} stroke={2} />
            </Pressable>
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

          {resume ? <ResumeCard enrollment={resume.enrollment} course={resume.course} /> : null}

          {stats ? (
            <Tap
              testID="open-progress"
              scaleTo={0.98}
              onPress={() => router.navigate('/progress')}
              accessibilityRole="button"
              accessibilityLabel={`Your progress: ${stats.activeCourses} active courses, ${stats.avgProgress}% average progress, module streak ${stats.moduleStreak}. Open Progress`}
              style={styles.prog}
            >
              {/* the progress card: average progress as a ring, then active courses and the module streak */}
              <View style={styles.progTop}>
                <Ring pct={stats.avgProgress} />
                <View style={{ flex: 1, gap: 12 }}>
                  <MiniStat icon="book" bg={palette.blueSoft} fg={palette.blue} value={String(stats.activeCourses)} label={stats.activeCourses === 1 ? 'Active course' : 'Active courses'} />
                  <MiniStat icon="flame" bg={palette.butter} fg={fgc('#B45309')} value={`${stats.moduleStreak} ${stats.moduleStreak === 1 ? 'day' : 'days'}`} label="Module streak" />
                </View>
              </View>
            </Tap>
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

            {showStarter && !won && starter ? (
              <Sheet visible={gsOpen} onClose={() => setGsOpen(false)} title="Getting started">
                <GettingStarted starter={starter} onGo={() => setGsOpen(false)} onLater={() => setGsOpen(false)} />
              </Sheet>
            ) : null}

            {/* your scores, right under your progress: a row you can swipe */}
            {data?.catalog.length ? <ScoreStats items={data.items} email={shell?.email ?? ''} userId={user?.id ?? 0} catalog={data.catalog} /> : null}

            <QuickActions />

            {data ? (
              <>
                <SectionTitle title="My courses" action="All courses" onAction={() => router.push('/courses')} />
                {courses.length ? (
                  <View style={{ gap: 12 }}>
                    {courses.map(({ enrollment, course }) => {
                      const status = courseStatus(enrollment.progress);
                      const tint = status === 'Completed' ? palette.teal : course.color || palette.blue;
                      return (
                        <Tap
                          key={course.id}
                          scaleTo={0.98}
                          onPress={() => router.push({ pathname: '/course/[id]', params: { id: course.id } })}
                          style={styles.course}
                          accessibilityRole="button"
                          accessibilityLabel={`${course.name}, ${status}, ${enrollment.progress}%`}
                        >
                          <View style={styles.courseTop}>
                            <View style={[styles.courseTile, { backgroundColor: tint }]}>
                              <Icon name={course.icon} size={22} color={fgc('#fff')} stroke={2} />
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.courseName} numberOfLines={2}>
                                {shortCourseName(course.name)}
                              </Text>
                              <Text style={[styles.status, status === 'Completed' && { color: palette.teal }]}>
                                {course.name.match(/Grade\s+\d+/i)?.[0] ?? course.code} · {status}
                              </Text>
                            </View>
                            <Text style={styles.coursePct}>{enrollment.progress}%</Text>
                          </View>
                          <View style={styles.track}>
                            <FillBar value={enrollment.progress} color={tint} />
                          </View>
                        </Tap>
                      );
                    })}
                  </View>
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

                {/* the month, right after your courses: tap a day for what you planned */}
                <MonthCalendar items={data.items} email={shell?.email ?? ''} schedule={data.schedule} />
                <RecentActivity items={data.items} email={shell?.email ?? ''} />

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
                    <Tap
                      onPress={() => router.push('/profile')}
                      accessibilityRole="button"
                      testID="friend-requests-link"
                      style={styles.requests}
                    >
                      <Text style={styles.requestsText}>
                        {requests} friend request{requests === 1 ? '' : 's'} waiting
                      </Text>
                      <View style={styles.review}>
                        <Text style={styles.reviewText}>Review</Text>
                      </View>
                    </Tap>
                  ) : null}
                  {data.people.length ? (
                    <View style={styles.divider}>
                      <Text style={[type.label, { marginTop: 14, marginBottom: 2, color: palette.inkSoft }]}>People you may know</Text>
                      {data.people.map((p) => (
                        <PersonRow key={`${p.id}-${p.state}`} person={p} onChanged={load} />
                      ))}
                    </View>
                  ) : (
                    <Text style={[styles.meta, { paddingBottom: 16 }]}>No learners to show yet.</Text>
                  )}
                </Surface>

                <Surface style={[styles.account, { marginBottom: 20 + fabRoom }]}>
                  <View style={styles.accountTop}>
                    <Avatar url={shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={44} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.accountName} numberOfLines={1}>
                        {[shell?.firstname || user?.firstname, shell?.lastname || user?.lastname].filter(Boolean).join(' ')}
                      </Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        Signed in as {shell?.email ?? user?.email}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <PillButton label="Settings" tone="soft" onPress={() => router.push('/settings')} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PillButton label="Sign out" tone="soft" onPress={signOut} />
                    </View>
                  </View>
                </Surface>
              </>
            ) : null}
          </Animated.View>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

/** "Pick up where you left off": the navy key-moment card, the amber thread of modules and the reward-amber button. */
function ResumeCard({ enrollment, course }: { enrollment: { completed: unknown[]; currentModule: number; progress: number }; course: (typeof COURSES)[number] }) {
  const total = course.modules || 1;
  const at = Math.min(total, (enrollment.currentModule ?? 0) + 1);
  return (
    <PopIn style={styles.resume} testID="resume-card">
      <View style={styles.resumeMark} pointerEvents="none" />
      <Text style={styles.resumeKicker}>Pick up where you left off</Text>
      <Text style={styles.resumeTitle} numberOfLines={2}>
        {shortCourseName(course.name)}
      </Text>
      <Text style={styles.resumeMeta}>
        Module {at} of {total} · {enrollment.progress}%
      </Text>
      <Thread total={total} done={enrollment.completed?.length ?? 0} onDark style={{ marginTop: 12 }} />
      <Tap
        onPress={() => router.push({ pathname: '/lesson/[id]/[module]', params: { id: course.id, module: String(enrollment.currentModule ?? 0) } })}
        accessibilityRole="button"
        accessibilityLabel={`Continue ${course.name}, module ${at}`}
        style={styles.resumeBtn}
      >
        <Text style={styles.resumeBtnText}>Continue lesson</Text>
      </Tap>
    </PopIn>
  );
}

/** Average progress as a ring that fills when the screen opens, the number in the middle. */
function Ring({ pct, size = 104, stroke = 10 }: { pct: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  const reduce = useReducedMotion();
  const fill = useSharedValue(reduce ? p : 0);
  useEffect(() => {
    fill.set(reduce ? p : withDelay(150, withTiming(p, { duration: 700, easing: Easing.bezier(0.32, 0.72, 0, 1) })));
  }, [fill, p, reduce]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - fill.get() / 100) }));
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`Average progress: ${p}%`}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={palette.blueSoft} strokeWidth={stroke} fill="none" />
        {p > 0 ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={palette.blue}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            animatedProps={arc}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={styles.ringValue}>{p}%</Text>
        <Text style={styles.ringLabel}>avg. progress</Text>
      </View>
    </View>
  );
}

/** One number beside the ring: an icon tile, the value, and what it is. */
function MiniStat({ icon, bg, fg, value, label }: { icon: IconName; bg: string; fg: string; value: string; label: string }) {
  return (
    <View style={styles.mini} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={[styles.miniIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={20} color={fg} stroke={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.miniValue}>{value}</Text>
        <Text style={styles.miniLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
}

/** Getting started (the pop-up's content): the steps from the old dashboard, each worth EP, and "Maybe later". */
function GettingStarted({ starter, onGo, onLater }: { starter: Starter; onGo: () => void; onLater: () => void }) {
  const total = starter.steps.length;
  const pct = Math.round((100 * starter.done) / total);
  return (
    <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false} testID="gs-sheet">
      <View style={styles.gsHead}>
        <Text style={styles.gsSub}>
          {starter.new_ep
            ? `Nice! You just earned +${starter.new_ep} EP. Keep going: each step gives +10 EP.`
            : `${total === 5 ? 'Five' : total} quick steps for your first days on Eschool. Each one gives you +10 EP.`}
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
          <Pressable
            key={s.key}
            testID={`step-${s.key}`}
            onPress={() => {
              onGo();
              setTimeout(() => (s.key === 'module' ? router.navigate('/courses') : router.push(to as never)), 120);
            }}
            accessibilityRole="button"
            style={({ pressed }) => pressed && { opacity: 0.7 }}
          >
            {row}
          </Pressable>
        ) : (
          <View key={s.key}>{row}</View>
        );
      })}
      <View style={{ marginTop: 14 }}>
        <PillButton label="Maybe later" tone="quiet" onPress={onLater} />
      </View>
    </ScrollView>
  );
}


/** Quick Actions: the old dashboard's six shortcuts, in its order. */
const QUICK: { key: string; label: string; icon: IconName; bg: string; fg: string; to: string }[] = [
  { key: 'profile', label: 'Profile', icon: 'user', bg: palette.sky, fg: fgc('#2F6FC2'), to: '/profile' },
  { key: 'leaderboard', label: 'Leaderboard', icon: 'trophy', bg: palette.butter, fg: fgc('#B7791F'), to: '/leaderboard' },
  { key: 'achievements', label: 'Achievements', icon: 'award', bg: palette.lilac, fg: fgc('#6550C4'), to: '/achievements' },
  { key: 'points', label: 'Eschool Points', icon: 'coins', bg: palette.peach, fg: fgc('#C8602D'), to: '/points' },
  { key: 'teachers', label: 'Teachers', icon: 'users', bg: palette.mint, fg: fgc('#1E8E74'), to: '/teachers' },
  { key: 'plans', label: 'Plans', icon: 'crown', bg: palette.rose, fg: fgc('#C24A6E'), to: '/plans' },
];

function QuickActions() {
  return (
    <>
      <SectionTitle title="Quick actions" />
      <View style={styles.quickGrid}>
        {QUICK.map((q) => (
          <Tap
            key={q.key}
            testID={`quick-${q.key}`}
            onPress={() => router.push(q.to as never)}
            accessibilityRole="button"
            accessibilityLabel={q.label}
            style={styles.quick}
          >
            <View style={styles.quickIcon}>
              <Icon name={q.icon} size={24} color={palette.blue} stroke={2} />
            </View>
            <Text style={styles.quickLabel} numberOfLines={2}>{q.label}</Text>
          </Tap>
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
  const word = !g.gradedCount ? 'No grade yet' : g.overallPercent >= 80 ? 'Excellent' : g.overallPercent >= 65 ? 'Good' : g.overallPercent >= 50 ? 'Fair' : 'Needs work';
  return (
    <View>
      <SectionTitle title="Academic strength" action="Full report" onAction={() => router.navigate('/progress')} />
      <Tap
        scaleTo={0.98}
        onPress={() => router.navigate('/progress')}
        accessibilityRole="button"
        accessibilityLabel={`Overall grade ${g.overallGrade}, ${word}. Total score ${g.totalScore} of ${g.totalPossible}. ${results} assessments. Quiz streak ${ov.quiz.current}. Open Progress`}
        style={styles.strength}
        testID="academic-strength"
      >
        <View style={styles.strengthTop}>
          <View style={styles.gradeBox}>
            <Text style={styles.gradeText} numberOfLines={1} adjustsFontSizeToFit>
              {g.overallGrade}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.strengthWord}>{word}</Text>
            <Text style={styles.strengthSub}>{g.subjects.length ? `Total score ${g.totalScore} out of ${g.totalPossible} · avg ${avg}%` : 'Your grade shows after your first quiz'}</Text>
          </View>
        </View>
        <View style={styles.strengthRow}>
          <Text style={styles.strengthLabel}>Assessments completed</Text>
          <Text style={styles.strengthValue}>{results}</Text>
        </View>
        <View style={styles.strengthRow}>
          <Text style={styles.strengthLabel}>Quiz streak</Text>
          <Text style={styles.strengthValue}>
            {ov.quiz.current} {ov.quiz.current === 1 ? 'day' : 'days'}
          </Text>
        </View>
        {ov.quiz.line ? <Note kind="warn" icon="flame" text={ov.quiz.line} style={{ marginTop: 12 }} /> : null}
      </Tap>
    </View>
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
      <Surface style={{ paddingHorizontal: 16, paddingTop: list.length ? 8 : 0 }}>
        {list.length ? (
          <>
            {list.slice(0, all ? list.length : 5).map((a, i) => {
              const kind = actType(a);
              const bad = kind === 'quiz-fail' || kind === 'event-incomplete';
              const good = kind === 'quiz-pass' || kind === 'complete' || kind === 'event-completed';
              return (
                <View key={i} style={styles.act}>
                  <View style={[styles.actIcon, bad ? { backgroundColor: palette.dangerSoft } : good ? { backgroundColor: palette.mint } : null]}>
                    <Icon name={ACT_ICON[kind ?? ''] ?? 'clock'} size={18} color={bad ? palette.danger : good ? palette.teal : palette.blue} stroke={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.actText}>{actText(a)}</Text>
                    <Text style={styles.meta}>{actAgo(a.timestamp)}</Text>
                  </View>
                </View>
              );
            })}
            {list.length > 5 ? (
              <Tap onPress={() => setAll((v) => !v)} accessibilityRole="button" style={styles.more}>
                <Text style={styles.moreText}>{all ? 'Show less' : `Show all ${list.length}`}</Text>
              </Tap>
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

type Ev = { title: string; time: string; completed: boolean; missed: boolean; dateKey: string; color?: string; kind?: string; range?: string; place?: string };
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
  const fromAccount: Ev[] = (schedule?.items ?? []).map((i) => ({
    title: i.title, time: i.time ?? '', completed: i.status === 'done', missed: i.status === 'missed', dateKey: i.day,
    color: i.color, kind: i.kind_label, range: timeRange(i), place: i.location || i.teacher || '',
  }));
  // marked days (holidays, exams...) from the Schedule
  const marks: Record<number, { label: string; color: string }[]> = {};
  for (const mk of schedule?.marks ?? []) {
    const [ky, km, kd] = mk.day.split('-').map(Number);
    if ((ky === y || mk.yearly) && km === m) (marks[kd] ??= []).push({ label: mk.label, color: mk.color });
  }
  for (const e of [...fromAccount, ...scheduleEvents(items, email)]) {
    const [ey, em, ed] = e.dateKey.split('-').map(Number);
    if (ey === y && em === m) (byDay[ed] ??= []).push(e);
  }
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const list = picked ? [...(byDay[picked] ?? [])].sort((a, b) => a.time.localeCompare(b.time)) : [];
  const dayKey = picked ? `${y}-${String(m).padStart(2, '0')}-${String(picked).padStart(2, '0')}` : '';
  const weekday = picked ? new Date(Date.UTC(y, m - 1, picked)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }) : '';
  return (
    <>
      <SectionTitle title="Calendar" action="Full calendar" onAction={() => router.push('/schedule')} />
      <Surface style={{ padding: 16 }}>
        <Text style={styles.calMonth}>
          {MONTHS[m - 1]} {y}
        </Text>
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
                    setPicked(d);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${MONTHS[m - 1]} ${d}${isToday ? ', today' : ''}${ev ? `, ${ev.length} event${ev.length === 1 ? '' : 's'}` : ''}${ev?.some((e) => e.missed) ? ', missed' : ''}`}
                  style={styles.calCell}
                >
                  <View style={[styles.calDay, isToday && styles.calToday, on && styles.calPicked]}>
                    <Text style={[styles.calNum, (isToday || on) && { color: fgc('#fff'), fontFamily: font.textSemi }]}>{d}</Text>
                  </View>
                  {ev || marks[d] ? (
                    <View style={[styles.calDot, ev?.some((e) => e.missed) && { backgroundColor: palette.danger }, !ev && marks[d] && { backgroundColor: marks[d][0].color }]} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </Surface>

      {/* the day you tapped: what you planned, in a pop-up */}
      <Sheet visible={!!picked} onClose={() => setPicked(null)} title={picked ? `${weekday}, ${picked} ${MONTHS[m - 1]}` : ''}>
        <View testID="day-plans">
          {picked && marks[picked]?.length ? (
            <View style={styles.dayMarks}>
              {marks[picked].map((mk, i) => (
                <View key={i} style={[styles.dayMark, { backgroundColor: `${mk.color}1F` }]}>
                  <View style={[styles.dayMarkDot, { backgroundColor: mk.color }]} />
                  <Text style={[styles.dayMarkText, { color: mk.color }]}>{mk.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {list.length ? (
            list.map((e, i) => (
              <View key={i} style={[styles.plan, i > 0 && { marginTop: 10 }]}>
                <View style={[styles.planBar, { backgroundColor: e.missed ? palette.danger : e.completed ? palette.teal : e.color || palette.blue }]} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[styles.planTitle, e.completed && { textDecorationLine: 'line-through', color: palette.inkMuted }]} numberOfLines={2}>{e.title}</Text>
                  <Text style={styles.planMeta} numberOfLines={1}>
                    {[e.range || e.time, e.kind, e.place].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {e.completed ? (
                  <View style={[styles.planTag, { backgroundColor: palette.mint }]}><Text style={[styles.planTagText, { color: palette.teal }]}>Done</Text></View>
                ) : e.missed ? (
                  <View style={[styles.planTag, { backgroundColor: palette.dangerSoft }]}><Text style={[styles.planTagText, { color: palette.danger }]}>Missed</Text></View>
                ) : null}
              </View>
            ))
          ) : (
            <View style={styles.dayEmpty}>
              <IconBadge name="calendar" size={48} />
              <Text style={styles.emptyTitle}>Nothing planned</Text>
              <Text style={styles.emptyText}>You have nothing on this day yet.</Text>
            </View>
          )}
          <View style={{ marginTop: 18, gap: 10 }}>
            <PillButton
              label={list.length ? 'Open in Schedule' : 'Plan something for this day'}
              onPress={() => {
                setPicked(null);
                setTimeout(() => router.push({ pathname: '/schedule', params: { day: dayKey } }), 120);
              }}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  heroInner: { paddingHorizontal: 24, paddingBottom: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 64, marginHorizontal: -10 },
  me: { width: 36, height: 36, marginLeft: 4, marginRight: 4 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 8 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  searchInput: { flex: 1, fontFamily: font.text, fontSize: 14, color: palette.ink, paddingVertical: 0 },
  filter: { width: 50, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.blueSoft },
  prog: { borderRadius: 16, backgroundColor: palette.surface, overflow: 'hidden' },
  progTop: { flexDirection: 'row', alignItems: 'center', gap: 20, padding: 16 },
  progFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 13, borderTopWidth: 1, borderTopColor: palette.line },
  ringValue: { fontFamily: font.display, fontSize: 24, lineHeight: 28, color: palette.ink },
  ringLabel: { fontFamily: font.text, fontSize: 11, lineHeight: 14, color: palette.inkSoft },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  miniIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  miniValue: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: palette.ink },
  miniLabel: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft },
  progressLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10 },
  progressLinkText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  bell: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 2,
    right: 1,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: palette.blue,
    borderWidth: 2,
    borderColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: font.textHeavy, fontSize: 10, color: '#fff' },
  hello: { ...type.hero, marginTop: 8 },
  gsStrip: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surface, borderRadius: 16, padding: 16, marginTop: 16 },
  gsStripIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  gsStripTitle: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  gsStripCount: { fontFamily: font.text, fontSize: 14, color: palette.inkSoft },
  quote: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 8 },
  sheet: { flex: 1, paddingHorizontal: 24, paddingTop: 24 },
  resume: { backgroundColor: isDark ? '#232B52' : '#14193B', borderRadius: 16, padding: 20, overflow: 'hidden', marginBottom: 24 },
  resumeMark: { position: 'absolute', top: -40, right: -30, width: 120, height: 120, borderRadius: 16, backgroundColor: palette.blue, transform: [{ rotate: '45deg' }], opacity: 0.9 },
  resumeKicker: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: '#C3CAEB' },
  resumeTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: '#FFFFFF', marginTop: 4, maxWidth: '78%' },
  resumeMeta: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: '#C3CAEB', marginTop: 16 },
  resumeBtn: { height: 48, borderRadius: 12, backgroundColor: palette.amber, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  resumeBtnText: { fontFamily: font.textSemi, fontSize: 16, color: '#14193B' },
  strength: { padding: 16, borderRadius: 16, backgroundColor: palette.surface },
  strengthTop: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 16, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: palette.line },
  gradeBox: { width: 72, height: 72, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  gradeText: { fontFamily: font.display, fontSize: 32, lineHeight: 38, color: palette.ink },
  strengthWord: { ...type.h3 },
  strengthSub: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 4 },
  strengthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  strengthLabel: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  strengthValue: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  track: { height: 8, borderRadius: 4, backgroundColor: palette.line, overflow: 'hidden' },
  courseTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  courseTile: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  accountTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  accountName: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  quick: { width: '31.5%', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 88, paddingVertical: 16, paddingHorizontal: 4, borderRadius: 16, backgroundColor: palette.surface },
  quickIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink, textAlign: 'center' },
  scoreCard: { width: 150, padding: 16, borderRadius: 16, backgroundColor: palette.surface },
  scoreIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  scoreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  scoreCell: { width: '48%', flexGrow: 1, borderRadius: 16, padding: 14 },
  scoreValue: { fontFamily: font.display, fontSize: 28, lineHeight: 32, color: palette.ink },
  scoreLabel: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink, marginTop: 4 },
  scoreSub: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft, marginTop: 2 },
  act: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 },
  actIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  actText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  more: { alignItems: 'center', justifyContent: 'center', height: 48, borderRadius: 12, backgroundColor: palette.fill, marginTop: 8, marginBottom: 16 },
  moreText: { fontFamily: font.textSemi, fontSize: 16, color: palette.ink },
  calRow: { flexDirection: 'row' },
  calHead: { flex: 1, textAlign: 'center', fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft, paddingBottom: 12 },
  calCell: { flex: 1, alignItems: 'center', height: 48 },
  calDay: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  calToday: { backgroundColor: palette.blue },
  calMonth: { ...type.h3, marginBottom: 16 },
  calPicked: { backgroundColor: palette.blueDeep },
  calNum: { fontFamily: font.text, fontSize: 14, color: palette.ink },
  calDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.amber, marginTop: 1 },
  dayMarks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  dayMark: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  dayMarkDot: { width: 7, height: 7, borderRadius: 4 },
  dayMarkText: { fontFamily: font.textBold, fontSize: 12.5 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  planBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  planTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  planMeta: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  planTag: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  planTagText: { fontFamily: font.textBold, fontSize: 11.5 },
  dayEmpty: { alignItems: 'center', paddingVertical: 14, gap: 4 },
  dayCard: { marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: palette.paper, gap: 8 },
  dayCardTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  dayEvent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorBox: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginBottom: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  stats: { flexDirection: 'row', paddingVertical: 18 },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statRule: { width: StyleSheet.hairlineWidth, backgroundColor: palette.lineStrong, marginVertical: 4 },
  statValue: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: palette.ink },
  statLabel: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft },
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
  meta: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft, marginTop: 2 },
  course: { padding: 16, borderRadius: 16, backgroundColor: palette.surface },
  divider: { borderTopWidth: 1, borderTopColor: palette.line },
  courseName: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 24, color: palette.ink },
  coursePct: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink, minWidth: 40, textAlign: 'right' },
  status: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkSoft },
  empty: { alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { ...type.h3, marginTop: 8 },
  emptyText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft, textAlign: 'center' },
  friendHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
  friendCount: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  requests: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 16 },
  requestsText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  review: { height: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  reviewText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  account: { padding: 16, marginTop: 32 },
});
