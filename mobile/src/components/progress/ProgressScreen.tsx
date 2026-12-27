import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { CourseGlyph, ProgressRing, Segmented, tint } from '@/components/courses/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { PageState, Sheet, styles as kit, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type, isDark } from '@/constants/theme';
import type { CourseSummary, SavedState } from '@/lib/courses';
import {
  courseOf,
  EP_GOAL_PRESETS,
  formatTime,
  grades as gradesOf,
  overview,
  progressPayload,
  readStudy,
  shortCourseName,
  studyWeek,
  timeLeft,
  type EpSummary,
  type Grades,
  type Subject,
} from '@/lib/progress';
import { useSession } from '@/lib/session';
import { useCourseList } from '@/lib/use-courses';
import { Tap, Reveal, FillBar } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

type Tab = 'overview' | 'courses' | 'grades' | 'time';
type Rank = { rank: number; total: number; ep: number } | null;

const GRADE_COLORS: Record<string, string> = { A: '#0F9F8F', B: '#2563EB', C: '#B7791F', D: '#D9480F', F: '#C8372D' };
const gradeColor = (g: string | null) => GRADE_COLORS[(g ?? 'C')[0]] ?? palette.inkMuted;
const shortDate = (key: string) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

/** Progress: the same numbers as the website's Progress page, laid out for a phone. */
export function ProgressScreen({ tab: isTab = false }: { tab?: boolean }) {
  const { api, user } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const { list, state, error, reload } = useCourseList();
  const [ep, setEp] = useState<EpSummary | null>(null);
  const [rank, setRank] = useState<Rank>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [refreshing, setRefreshing] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const toast = useToast();
  const catalog = useMemo(() => list?.courses ?? [], [list]);

  // like the website's page: tell the server what's finished (with the grades), then show its EP answer
  const fetchEp = useCallback(async (s: SavedState) => {
    let d: (EpSummary & { success?: boolean }) | null = null;
    if (catalog.length) d = await api.old<EpSummary & { success?: boolean }>('/api/ep/sync', { method: 'POST', body: progressPayload(s, catalog) }).catch(() => null);
    if (!d?.success) d = await api.old<EpSummary & { success?: boolean }>('/api/ep/summary').catch(() => null);
    const lb = await api.old<{ me?: { rank: number; ep: number }; total: number }>('/api/leaderboard?limit=1').catch(() => null);
    return { ep: d, rank: lb?.me ? { rank: lb.me.rank, total: lb.total, ep: lb.me.ep } : null };
  }, [api, catalog]);

  useEffect(() => {
    if (!state) return;
    let alive = true;
    fetchEp(state).then((r) => {
      if (!alive) return;
      if (r.ep) setEp(r.ep);
      if (r.rank) setRank(r.rank);
    });
    return () => {
      alive = false;
    };
  }, [state, fetchEp]);

  const ov = useMemo(() => (state && catalog.length ? overview(state, catalog) : null), [state, catalog]);
  const g = useMemo(() => (state && catalog.length ? gradesOf(state, catalog) : null), [state, catalog]);
  const study = useMemo(() => studyWeek(readStudy(state?.items ?? {}, user?.email ?? '')), [state, user?.email]);
  const totalStudy = useMemo(() => readStudy(state?.items ?? {}, user?.email ?? '').totalSeconds, [state, user?.email]);

  const share = async () => {
    if (!ov || !g) return;
    const lines = [
      `${user?.firstname ?? ''}'s Eschool progress`,
      `Overall progress: ${ov.progress}% (${ov.modules} modules, ${ov.enrolled.length} courses)`,
      `Overall grade: ${g.overallGrade}${g.overallGrade !== 'N/A' ? ` (${g.overallPercent}% average)` : ''}`,
      `Total score: ${g.totalScore} / ${g.totalPossible}`,
      `Quiz days passed: ${ov.quizDaysPassed}`,
      `Quiz streak: ${ov.quiz.current} (best ${ov.quiz.best}) · Module streak: ${ov.module.current} (best ${ov.module.best})`,
      ep ? `EP this week: ${ep.week.ep}${ep.week.goal ? ` of ${ep.week.goal}` : ''} · Total EP: ${ep.total} (Level ${ep.level})` : '',
      `Study time: ${formatTime(totalStudy)}`,
      '',
      ...g.subjects.map((s) => `${s.name}: ${s.grade ?? '-'} (${s.average}%)`),
    ].filter((l) => l !== null);
    await Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader
        title="Progress"
        back={!isTab}
        right={
          ov ? (
            <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share my progress report" hitSlop={8} style={({ pressed }) => [styles.headBtn, pressed && { backgroundColor: palette.blueSoft }]}>
              <Icon name="download" size={18} color={palette.ink} />
            </Pressable>
          ) : undefined
        }
      />
      {!list || !state ? (
        <PageState loading={!error} error={error} onRetry={reload} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 40 + fabRoom }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={palette.blue}
              onRefresh={async () => {
                setRefreshing(true);
                await reload();
                setRefreshing(false);
              }}
            />
          }
        >
          <Text style={styles.h1} accessibilityRole="header">
            Your report card
          </Text>
          <Text style={styles.lead}>Courses, grades, points and study time in one place.</Text>
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={{ marginTop: 24 }}>
            <WeekCard ep={ep} rank={rank} onSetGoal={() => setGoalOpen(true)} />
          </Animated.View>

          <View style={{ marginTop: 24 }}>
            <Segmented<Tab>
              value={tab}
              onChange={setTab}
              options={[
                { value: 'overview', label: 'Overview' },
                { value: 'courses', label: 'Courses' },
                { value: 'grades', label: 'Grades' },
                { value: 'time', label: 'Time' },
              ]}
            />
          </View>

          {ov && g ? (
            <Animated.View key={tab} entering={FadeIn.duration(220)} style={{ marginTop: 18 }}>
              {tab === 'overview' ? <Overview ov={ov} g={g} totalStudy={totalStudy} ep={ep} catalog={catalog} /> : null}
              {tab === 'courses' ? <Courses ov={ov} catalog={catalog} /> : null}
              {tab === 'grades' ? <GradesTab g={g} /> : null}
              {tab === 'time' ? <TimeTab study={study} total={totalStudy} /> : null}
            </Animated.View>
          ) : null}
        </ScrollView>
      )}
      <GoalSheet
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        onSaved={(d) => {
          setEp(d);
          setGoalOpen(false);
          toast.show('Weekly goal set');
        }}
      />
      {toast.element}
    </View>
  );
}

// ---------------------------------------------------------------- this week

function WeekCard({ ep, rank, onSetGoal }: { ep: EpSummary | null; rank: Rank; onSetGoal: () => void }) {
  if (!ep) {
    return (
      <View style={[styles.week, { minHeight: 172, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={styles.weekKicker}>Loading your EP…</Text>
      </View>
    );
  }
  const w = ep.week;
  const toGo = w.goal ? Math.max(0, w.goal - w.ep) : 0;
  return (
    <View style={styles.week} testID="week-card">
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.weekKicker}>This week · {shortDate(w.start)} – {shortDate(w.end)}</Text>
          <Text style={styles.weekEp} accessibilityLabel={`${w.ep} EP this week`}>
            {w.ep.toLocaleString()}
            <Text style={styles.weekEpUnit}> EP</Text>
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          <View style={styles.levelPill}>
            <Icon name="star" size={13} color={palette.amber} stroke={2.2} />
            <Text style={styles.levelText}>Level {ep.level}</Text>
          </View>
          <Text style={styles.weekTotalLabel}>
            <Text style={{ fontFamily: font.textBold, color: '#FFFFFF' }}>{ep.total.toLocaleString()}</Text> EP in total
          </Text>
        </View>
      </View>
      {rank ? (
        <Pressable onPress={() => router.push('/leaderboard')} accessibilityRole="button" accessibilityLabel="Open the leaderboard" style={({ pressed }) => [styles.rank, pressed && { opacity: 0.8 }]}>
          <View style={styles.rankIcon}>
            <Icon name="trophy" size={16} color="#F9B233" />
          </View>
          <Text style={styles.rankText}>{rank.ep > 0 ? `#${rank.rank} of ${rank.total} this month` : 'Earn EP this month to get a rank'}</Text>
          <Icon name="chevronRight" size={15} color="#C3CAEB" stroke={2.2} />
        </Pressable>
      ) : null}

      {w.goal ? (
        <View style={{ marginTop: 18 }}>
          <View style={styles.goalRow}>
            <Text style={styles.goalText}>
              Goal <Text style={{ fontFamily: font.textBold, color: '#FFFFFF' }}>{w.goal.toLocaleString()} EP</Text>
            </Text>
            <Text style={styles.goalText}>{w.percent ?? 0}%</Text>
          </View>
          <GoalBar percent={w.percent ?? 0} />
          <View style={[styles.goalRow, { marginTop: 10 }]}>
            <Text style={styles.weekFoot}>{timeLeft(w.seconds_left)} left</Text>
            <Text style={styles.weekFoot}>{toGo > 0 ? `${toGo.toLocaleString()} EP to go` : 'Goal reached. Extra EP still counts.'}</Text>
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={[styles.weekFoot, { flex: 1 }]}>Set a weekly EP goal to see how you’re doing. {timeLeft(w.seconds_left)} left this week.</Text>
          <Pressable
            onPress={() => {
              tap('light');
              onSetGoal();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.goalBtn, pressed && { opacity: 0.85 }]}
          >
            <Icon name="target" size={16} color="#14193B" />
            <Text style={styles.goalBtnText}>Set my goal</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function GoalBar({ percent }: { percent: number }) {
  return (
    <View style={styles.goalTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <FillBar value={percent} color={palette.amber} style={{ borderRadius: 4 }} delay={150} />
    </View>
  );
}

/** Choosing the weekly goal: a number or a preset, then a second tap to lock it (it can't be changed later). */
function GoalSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (d: EpSummary) => void }) {
  const { api } = useSession();
  const [value, setValue] = useState('100');
  const [confirmFor, setConfirmFor] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const goal = parseInt(value, 10);

  const save = async () => {
    setError(null);
    if (!Number.isFinite(goal) || goal < 10 || goal > 100000) return setError('Pick a goal between 10 and 100,000 EP.');
    if (confirmFor !== goal) return setConfirmFor(goal);
    setBusy(true);
    try {
      const d = await api.old<EpSummary>('/api/ep/goal', { method: 'POST', body: { goal } });
      setConfirmFor(null);
      onSaved(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your goal. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={open} onClose={onClose} title="Your weekly EP goal">
      <Text style={[type.small, { marginBottom: 14 }]}>How many EP do you want to earn each week? Modules, quizzes and activities all earn EP.</Text>
      <View style={styles.goalInputRow}>
        <TextInput
          value={value}
          onChangeText={(v) => {
            setValue(v.replace(/\D/g, '').slice(0, 6));
            setConfirmFor(null);
          }}
          keyboardType="number-pad"
          accessibilityLabel="Weekly EP goal"
          style={styles.goalInput}
        />
        <Text style={styles.goalUnit}>EP</Text>
      </View>
      <View style={styles.presets}>
        {EP_GOAL_PRESETS.map((v) => (
          <Tap scaleTo={0.97}
            key={v}
            onPress={() => {
              tap('select');
              setValue(String(v));
              setConfirmFor(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${v} EP`}
            style={({ pressed }) => [styles.preset, goal === v && styles.presetOn]}
          >
            <Text style={[styles.presetText, goal === v && { color: fgc('#fff') }]}>{v}</Text>
          </Tap>
        ))}
      </View>
      <View style={[styles.lockNote, confirmFor !== null && { backgroundColor: palette.dangerSoft }]}>
        <Icon name="lock" size={15} color={confirmFor !== null ? palette.danger : '#8A5A0B'} />
        <Text style={[styles.lockText, confirmFor !== null && { color: palette.danger }]}>
          {confirmFor !== null ? `Lock your goal at ${confirmFor.toLocaleString()} EP? It can't be changed later.` : "Choose carefully: once you save your goal, it can't be changed."}
        </Text>
      </View>
      {error ? <Text style={[kit.fieldError, { marginBottom: 8 }]}>{error}</Text> : null}
      <Pressable
        onPress={() => {
          tap(confirmFor !== null ? 'success' : 'light');
          save();
        }}
        disabled={busy}
        accessibilityRole="button"
        style={({ pressed }) => [kit.sheetBtn, { backgroundColor: confirmFor !== null ? palette.ink : palette.blue }, pressed && { opacity: 0.88 }, busy && { opacity: 0.6 }]}
      >
        <Text style={kit.sheetBtnText}>{busy ? 'Saving…' : confirmFor !== null ? 'Confirm goal' : 'Save'}</Text>
      </Pressable>
    </Sheet>
  );
}

// ---------------------------------------------------------------- overview

type Ov = NonNullable<ReturnType<typeof overview>>;

function Overview({ ov, g, totalStudy, ep, catalog }: { ov: Ov; g: Grades; totalStudy: number; ep: EpSummary | null; catalog: CourseSummary[] }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <ProgressRing value={ov.progress} size={88} stroke={9} label={`${ov.progress}%`} color={palette.blue} track={palette.blueSoft} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardKicker}>Overall progress</Text>
            <Text style={styles.cardLine}>{ov.enrolled.length ? `${ov.modules} module${ov.modules === 1 ? '' : 's'} done · ${ov.enrolled.length} course${ov.enrolled.length === 1 ? '' : 's'}` : 'Enrol in a course to start'}</Text>
          </View>
        </View>
        <View style={styles.miniRow}>
          <Mini icon="award" bg={palette.mint} fg="#1E8E74" label="Grade" value={g.overallGrade} color={g.overallGrade === 'N/A' ? palette.inkMuted : gradeColor(g.overallGrade)} />
          <Mini icon="checkCircle" bg={palette.lilac} fg="#6550C4" label="Quiz days" value={String(ov.quizDaysPassed)} />
          <Mini icon="clock" bg={palette.sky} fg="#2F6FC2" label="Study" value={formatTime(totalStudy)} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <StreakCard title="Quiz streak" icon="flame" info={ov.quiz} color="#C8602D" />
        <StreakCard title="Module streak" icon="bolt" info={ov.module} color={palette.blue} />
      </View>

      {ep && ep.history?.length ? <EpHistory ep={ep} /> : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Progress by subject</Text>
        {ov.enrolled.length ? (
          ov.enrolled.map((e, i) => {
            const c = courseOf(catalog, e);
            if (!c) return null;
            return (
              <View key={e.courseId} style={styles.subjectRow} accessible accessibilityLabel={`${shortCourseName(c.name)} ${e.progress || 0}%, ${e.completed.length} of ${c.modules.length} modules`}>
                <Text style={styles.subjectName} numberOfLines={1}>{shortCourseName(c.name)}</Text>
                <GrowBar value={e.progress || 0} color={c.color || palette.blue} delay={i * 70} />
                <Text style={styles.subjectCount}>{e.completed.length}/{c.modules.length}</Text>
              </View>
            );
          })
        ) : (
          <Empty icon="chart" text="No courses yet. Enrol in a course to see your progress here." action="Browse courses" onAction={() => router.push('/courses')} />
        )}
      </View>

      {ov.enrolled.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Course status</Text>
          <StatusBarStack s={ov.status} />
        </View>
      ) : null}
    </View>
  );
}

function Mini({ icon, bg, fg, label, value, color = palette.ink }: { icon: IconName; bg: string; fg: string; label: string; value: string; color?: string }) {
  return (
    <View style={styles.mini} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={[styles.miniIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={16} color={fg} stroke={2} />
      </View>
      <Text style={[styles.miniValue, { color }]} numberOfLines={1}>{value}</Text>
      <Text style={styles.miniLabel}>{label}</Text>
    </View>
  );
}

function StreakCard({ title, icon, info, color }: { title: string; icon: 'flame' | 'bolt'; info: Ov['quiz']; color: string }) {
  const c = color;
  return (
    <View style={[styles.card, { flex: 1, padding: 16 }]} accessible accessibilityLabel={`${title}: ${info.current}. ${info.line}`}>
      <View style={[styles.streakIcon, { backgroundColor: tint(color, 0.12) }]}>
        <Icon name={icon} size={18} color={c} />
      </View>
      <Text style={styles.streakNum}>{info.current}</Text>
      <Text style={styles.streakTitle}>{title}</Text>
      <Text style={styles.streakLine} numberOfLines={2}>{info.line}</Text>
    </View>
  );
}

/** The last weeks' EP as small columns (this week in blue). */
function EpHistory({ ep }: { ep: EpSummary }) {
  const weeks = ep.history.slice(-8);
  const max = Math.max(1, ...weeks.map((w) => w.ep));
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={styles.cardTitle}>EP by week</Text>
        <Text style={styles.cardSmall}>Best week {ep.best_week.toLocaleString()} EP</Text>
      </View>
      <View style={styles.histRow} accessible accessibilityLabel={`EP by week: ${weeks.map((w) => `${shortDate(w.start)} ${w.ep}`).join(', ')}`}>
        {weeks.map((w, i) => (
          <View key={w.start} style={styles.histCol}>
            <GrowColumn value={(w.ep / max) * 100} color={i === weeks.length - 1 ? palette.blue : '#BFD0F7'} delay={i * 50} />
            <Text style={[styles.histLabel, i === weeks.length - 1 && { color: palette.blue, fontFamily: font.textBold }]}>{i === weeks.length - 1 ? 'Now' : shortDate(w.start).split(' ')[1]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function GrowBar({ value, color, delay = 0 }: { value: number; color: string; delay?: number }) {
  return (
    <View style={styles.barTrack}>
      <FillBar value={value} color={color} style={{ borderRadius: 5 }} delay={delay} />
    </View>
  );
}

function GrowColumn({ value, color, delay = 0 }: { value: number; color: string; delay?: number }) {
  return (
    <View style={styles.colTrack}>
      <FillBar vertical value={value > 0 ? Math.max(6, value) : 0} color={color} style={{ borderRadius: 8 }} delay={delay} />
    </View>
  );
}

function StatusBarStack({ s }: { s: Ov['status'] }) {
  const total = s.completed + s.inProgress + s.notStarted || 1;
  const parts = [
    { n: s.completed, label: 'Completed', color: palette.teal },
    { n: s.inProgress, label: 'In progress', color: palette.amber },
    { n: s.notStarted, label: 'Not started', color: fgc('#D6DAE3') },
  ];
  return (
    <View>
      <View style={styles.stack}>
        {parts.filter((p) => p.n).map((p) => (
          <View key={p.label} style={{ flex: p.n / total, backgroundColor: p.color }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        {parts.map((p) => (
          <View key={p.label} style={{ flex: 1 }} accessible accessibilityLabel={`${p.n} ${p.label}`}>
            <Text style={styles.statusNum}>{p.n}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[styles.dot, { backgroundColor: p.color }]} />
              <Text style={styles.cardSmall}>{p.label}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function Empty({ icon, text, action, onAction }: { icon: 'chart' | 'clock' | 'award' | 'book'; text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 18, gap: 10 }}>
      <Icon name={icon} size={26} color={palette.inkFaint} />
      <Text style={[type.small, { textAlign: 'center', lineHeight: 19 }]}>{text}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" style={({ pressed }) => [styles.emptyBtn, pressed && { opacity: 0.8 }]}>
          <Text style={styles.emptyBtnText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- courses

function Courses({ ov, catalog }: { ov: Ov; catalog: CourseSummary[] }) {
  if (!ov.enrolled.length) return <View style={styles.card}><Empty icon="book" text="Your courses will show here once you start one." action="Browse courses" onAction={() => router.push('/courses')} /></View>;
  return (
    <View style={{ gap: 12 }}>
      {ov.enrolled.map((e) => {
        const c = courseOf(catalog, e);
        if (!c) return null;
        const done = (e.progress || 0) >= 100;
        return (
          <Pressable
            key={e.courseId}
            testID="progress-course"
            onPress={() => {
              tap('light');
              router.push({ pathname: '/course/[id]', params: { id: c.id } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`${c.name}, ${e.progress || 0}% done`}
            style={({ pressed }) => [styles.card, styles.courseRow, pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] }]}
          >
            <CourseGlyph icon={c.icon} color={c.color} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.courseName} numberOfLines={1}>{c.name}</Text>
              <Text style={styles.cardSmall}>{c.code} · {c.grade}</Text>
              <View style={styles.courseFacts}>
                <Text style={styles.courseFact}><Text style={styles.courseFactNum}>{e.completed.length}/{c.modules.length}</Text> modules</Text>
                <Text style={styles.courseFact}><Text style={styles.courseFactNum}>{e.exercisesCompleted || 0}</Text> exercises</Text>
                <Text style={styles.courseFact}><Text style={styles.courseFactNum}>{e.quizPassed ? 1 : 0}/{c.has_quiz ? 1 : 0}</Text> quizzes</Text>
              </View>
            </View>
            <ProgressRing value={e.progress || 0} size={52} stroke={5} color={done ? palette.teal : c.color || palette.blue} label={`${e.progress || 0}%`} />
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- grades

function GradesTab({ g }: { g: Grades }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={{ gap: 14 }}>
      <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 16 }]}>
        <View style={[styles.gradeBig, { backgroundColor: g.overallGrade === 'N/A' ? palette.paper : tint(gradeColor(g.overallGrade), 0.12) }]}>
          <Text style={[styles.gradeBigText, { color: g.overallGrade === 'N/A' ? palette.inkFaint : gradeColor(g.overallGrade) }]}>{g.overallGrade}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardKicker}>Overall grade</Text>
          <Text style={styles.cardLine}>{g.gradedCount ? `${g.overallPercent}% average across ${g.gradedCount} subject${g.gradedCount === 1 ? '' : 's'}` : 'Your grade appears after your first quiz or module test.'}</Text>
          {g.subjects.length ? <Text style={[styles.cardSmall, { marginTop: 4 }]}>Total score {g.totalScore} / {g.totalPossible}</Text> : null}
        </View>
      </View>

      {g.subjects.map((s) => (
        <SubjectCard key={s.name} s={s} open={open === s.name} onToggle={() => setOpen(open === s.name ? null : s.name)} />
      ))}

      <View style={styles.how}>
        <Text style={styles.howTitle}>How grades work</Text>
        <Text style={styles.howText}>
          A course grade is 30% module tests (your best score on each) and 70% course quizzes (your best try each day). If only one of
          the two exists so far, it counts fully. The Daily Quiz Test is its own subject, and your overall grade is the average of your
          graded subjects. EP is separate: it measures effort.
        </Text>
      </View>
    </View>
  );
}

function SubjectCard({ s, open, onToggle }: { s: Subject; open: boolean; onToggle: () => void }) {
  const color = gradeColor(s.grade);
  const passing = s.average >= 60;
  return (
    <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
      <Pressable
        onPress={() => {
          tap('light');
          onToggle();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${s.name}: grade ${s.grade ?? 'none'}, ${s.average}%. ${s.detail}`}
        style={({ pressed }) => [styles.subjectHead, pressed && { backgroundColor: bgc('#F7F6F2') }]}
      >
        <View style={[styles.gradeChip, { backgroundColor: tint(color, 0.12) }]}>
          <Text style={[styles.gradeChipText, { color }]}>{s.grade ?? '–'}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.courseName} numberOfLines={1}>{s.name}</Text>
          <Text style={styles.cardSmall} numberOfLines={2}>{s.detail}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.subjectPct}>{s.average}%</Text>
          <Text style={[styles.cardSmall, { color: passing ? palette.teal : palette.danger }]}>{passing ? 'Passing' : 'Needs work'}</Text>
        </View>
      </Pressable>
      <Reveal open={open}>
        <View style={styles.items}>
          {s.items.map((it, i) => (
            <View key={i} style={styles.item}>
              <Icon name={it.passed ? 'checkCircle' : 'xCircle'} size={16} color={it.passed ? palette.teal : palette.danger} />
              <Text style={styles.itemText} numberOfLines={1}>
                {it.kind === 'module' ? it.label : it.kind === 'daily' ? 'Daily Quiz Test' : 'Course quiz'}
                {it.dateKey ? ` · ${shortDate(it.dateKey)}` : ''}
                {it.attempts > 1 ? ` · ${it.attempts} tries` : ''}
              </Text>
              <Text style={styles.itemPct}>{it.percentage}%</Text>
            </View>
          ))}
        </View>
      </Reveal>
    </View>
  );
}

// ---------------------------------------------------------------- study time

function TimeTab({ study, total }: { study: ReturnType<typeof studyWeek>; total: number }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.card}>
        <Text style={styles.cardKicker}>This week</Text>
        <Text style={styles.timeBig}>{formatTime(study.week)}</Text>
        {study.max > 0 ? (
          <View style={styles.weekChart} accessible accessibilityLabel={`Study time this week: ${study.days.map((d) => `${d.label} ${formatTime(d.seconds)}`).join(', ')}`}>
            {study.days.map((d, i) => (
              <View key={d.key} style={styles.dayCol}>
                <Text style={styles.dayValue}>{d.seconds > 0 ? formatTime(d.seconds) : ''}</Text>
                <GrowColumn value={(d.seconds / study.max) * 100} color={d.today ? palette.blue : '#9DB6EF'} delay={i * 50} />
                <Text style={[styles.dayLabel, d.today && { color: palette.blue, fontFamily: font.textBold }]}>{d.label}</Text>
                <Text style={[styles.dayDate, d.future && { color: palette.inkFaint }]}>{d.date}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Empty icon="clock" text="No study time recorded this week yet. Time counts while you’re active on Eschool, in the app or on the website." />
        )}
      </View>
      <View style={[styles.card, styles.timeGrid]}>
        <TimeStat label="Total study time" value={formatTime(total)} />
        <TimeStat label="Daily average this week" value={formatTime(study.average)} />
        <TimeStat label="Active days this week" value={String(study.activeDays)} />
        <TimeStat label="Best study day" value={study.best?.label ?? '--'} />
      </View>
    </View>
  );
}

function TimeStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.timeStat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.timeStatValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.cardSmall}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  headBtn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  h1: { ...type.hero, marginTop: 8 },
  lead: { ...type.body, marginTop: 8 },
  // the navy key-moment card (the kit's 30% navy)
  week: { borderRadius: 16, padding: 20, backgroundColor: isDark ? '#232B52' : '#14193B' },
  weekKicker: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: '#C3CAEB' },
  weekEp: { fontFamily: font.display, fontSize: 40, lineHeight: 48, color: '#FFFFFF', marginTop: 4 },
  weekEpUnit: { fontFamily: font.text, fontSize: 18, color: '#C3CAEB' },
  weekTotal: { fontFamily: font.display, fontSize: 24, color: palette.ink },
  weekTotalLabel: { fontFamily: font.text, fontSize: 12, color: '#C3CAEB' },
  levelPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 28, borderRadius: 8, backgroundColor: 'rgba(255, 255, 255, 0.12)' },
  levelText: { fontFamily: font.textSemi, fontSize: 13, color: '#FFFFFF' },
  rankIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: 'rgba(249, 178, 51, 0.16)', alignItems: 'center', justifyContent: 'center' },
  rank: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.12)' },
  rankText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, color: '#FFFFFF' },
  goalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  goalText: { fontFamily: font.text, fontSize: 14, color: '#C3CAEB' },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.16)', overflow: 'hidden' },
  goalFill: { height: 10, borderRadius: 5, backgroundColor: palette.blue },
  weekFoot: { fontFamily: font.text, fontSize: 14, color: '#C3CAEB', lineHeight: 20 },
  goalBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: palette.amber, paddingHorizontal: 16, height: 44, borderRadius: 12 },
  goalBtnText: { fontFamily: font.textSemi, fontSize: 14, color: '#14193B' },
  goalInputRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, justifyContent: 'center', marginVertical: 6 },
  goalInput: { fontFamily: font.display, fontSize: 54, color: palette.ink, minWidth: 140, textAlign: 'center', outlineWidth: 0, borderBottomWidth: 2, borderColor: palette.lineStrong },
  goalUnit: { fontFamily: font.textBold, fontSize: 20, color: palette.inkMuted },
  presets: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' },
  preset: { height: 40, minWidth: 56, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface },
  presetOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  presetText: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  lockNote: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#FDF4DF', borderRadius: 12, padding: 12, marginTop: 18, marginBottom: 12 },
  lockText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: '#7A4E0A' },
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 16 },
  cardKicker: { ...type.overline },
  cardTitle: { ...type.h3, marginBottom: 16 },
  cardLine: { fontFamily: font.textMedium, fontSize: 14, color: palette.inkSoft, marginTop: 4, lineHeight: 20 },
  cardSmall: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, lineHeight: 17 },
  miniRow: { flexDirection: 'row', gap: 8, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: palette.line },
  mini: { flex: 1, alignItems: 'center', gap: 4 },
  miniIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  miniValue: { fontFamily: font.textHeavy, fontSize: 17, color: palette.ink },
  miniLabel: { fontFamily: font.textMedium, fontSize: 12, color: palette.inkMuted },
  streakIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  streakNum: { fontFamily: font.textHeavy, fontSize: 30, lineHeight: 36, color: palette.ink, marginTop: 12 },
  streakTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  streakLine: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, marginTop: 3, lineHeight: 17 },
  histRow: { flexDirection: 'row', gap: 8, height: 120, alignItems: 'flex-end' },
  histCol: { flex: 1, alignItems: 'center', height: '100%', gap: 6 },
  histLabel: { fontFamily: font.textMedium, fontSize: 10.5, color: palette.inkMuted },
  colTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', borderRadius: 8, backgroundColor: '#F2F5FA', overflow: 'hidden' },
  colFill: { width: '100%', borderRadius: 8 },
  subjectRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  subjectName: { width: 96, fontFamily: font.textSemi, fontSize: 13.5, color: palette.ink },
  subjectCount: { width: 40, textAlign: 'right', fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted, fontVariant: ['tabular-nums'] },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: palette.paper, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5 },
  stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: palette.paper, gap: 2 },
  statusNum: { fontFamily: font.display, fontSize: 26, color: palette.ink },
  dot: { width: 8, height: 8, borderRadius: 4 },
  emptyBtn: { paddingHorizontal: 16, height: 40, borderRadius: 12, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { fontFamily: font.textBold, fontSize: 14, color: '#fff' },
  courseRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  courseName: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  courseFacts: { flexDirection: 'row', gap: 12, marginTop: 8, flexWrap: 'wrap' },
  courseFact: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  courseFactNum: { fontFamily: font.textBold, color: palette.ink },
  gradeBig: { width: 76, height: 76, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  gradeBigText: { fontFamily: font.display, fontSize: 34 },
  subjectHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  gradeChip: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  gradeChipText: { fontFamily: font.textHeavy, fontSize: 17 },
  subjectPct: { fontFamily: font.display, fontSize: 22, color: palette.ink },
  items: { borderTopWidth: 1, borderColor: palette.line, paddingVertical: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 9 },
  itemText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkSoft },
  itemPct: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink, fontVariant: ['tabular-nums'] },
  how: { padding: 16, borderRadius: 16, backgroundColor: '#EEF2FB' },
  howTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.blueInk, marginBottom: 6 },
  howText: { fontFamily: font.text, fontSize: 13.5, lineHeight: 20, color: palette.inkSoft },
  timeBig: { fontFamily: font.display, fontSize: 40, lineHeight: 46, color: palette.ink, marginTop: 2, marginBottom: 14 },
  weekChart: { flexDirection: 'row', gap: 6, height: 170, alignItems: 'flex-end' },
  dayCol: { flex: 1, alignItems: 'center', height: '100%', gap: 4 },
  dayValue: { fontFamily: font.textSemi, fontSize: 10, color: palette.inkMuted, height: 14 },
  dayLabel: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkSoft },
  dayDate: { fontFamily: font.textMedium, fontSize: 11, color: palette.inkMuted },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  timeStat: { width: '50%', padding: 12 },
  timeStatValue: { fontFamily: font.display, fontSize: 22, color: palette.ink, marginBottom: 2 },
});
