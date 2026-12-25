import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState } from 'react';

import { ACTIVITIES, activity, shortDate, WHO, type LogEntry, type Muddy, type Who } from '@/lib/activities';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Chip, CourseGlyph, Facts, ProgressRing, Segmented, tint, toneOf } from '@/components/courses/parts';
import { Bar, IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { fromFa, Icon } from '@/components/Icon';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import {
  dailyDone, dailyMatches, gradeChoices, isCompleted, matches, moduleTitle, quizMatches, quizStreak, quizToday,
  type CourseSummary, type Enrollment, type SavedState,
} from '@/lib/courses';
import { useCourseList } from '@/lib/use-courses';
import { Tap, PopIn } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

type Sort = 'newest' | 'oldest' | 'name' | 'progress';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'progress', label: 'My progress' },
];

/**
 * Courses: browse the learner's country's courses (search, grade, sort, as on the website) and the ones
 * they started ("My learning"). Same courses, same order, same progress as the website's courses page.
 */
export default function Courses() {
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const reduce = useReducedMotion();
  const { list, state, error, reload } = useCourseList();
  const [tab, setTab] = useState<'browse' | 'mine' | 'quizzes' | 'activities'>('browse');
  const [q, setQ] = useState('');
  // a search typed on the Dashboard arrives as ?q=
  const { q: sent } = useLocalSearchParams<{ q?: string }>();
  const [seen, setSeen] = useState<string | undefined>(undefined);
  if (sent !== undefined && sent !== seen) {
    setSeen(sent);
    setQ(sent);
    setTab('browse');
  }
  const [level, setLevel] = useState<string | null>(null);   // null: the learner's own grade, as the website starts
  const [sort, setSort] = useState<Sort>('newest');
  const [sortOpen, setSortOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const courses = useMemo(() => list?.courses ?? [], [list]);
  const enrolled = useMemo(() => new Map((state?.enrollments ?? []).map((e) => [e.courseId, e])), [state]);
  const { levels, mine } = useMemo(() => gradeChoices(courses, list?.grade ?? ''), [courses, list?.grade]);
  const chosen = level ?? mine;

  const shown = useMemo(() => {
    const order = (c: CourseSummary) => courses.indexOf(c);
    const out = courses.filter((c) => (tab === 'quizzes' ? quizMatches(c, q) : matches(c, q)) && (!chosen || c.level === chosen));
    if (sort === 'newest') out.sort((a, b) => order(b) - order(a));
    else if (sort === 'oldest') out.sort((a, b) => order(a) - order(b));
    else if (sort === 'name') out.sort((a, b) => a.subject.localeCompare(b.subject));
    else out.sort((a, b) => (enrolled.get(b.id)?.progress ?? -1) - (enrolled.get(a.id)?.progress ?? -1));
    return out;
  }, [courses, q, chosen, sort, enrolled, tab]);

  const myList = useMemo(
    () => (state?.enrollments ?? []).map((e) => ({ e, c: courses.find((c) => c.id === e.courseId) })).filter((x): x is { e: Enrollment; c: CourseSummary } => !!x.c),
    [state, courses],
  );
  // the one to pick up again: started, not finished, most recently worked on is unknown, so the furthest along
  const resume = useMemo(
    () => myList.filter(({ e, c }) => !isCompleted(e, c.modules.length)).sort((a, b) => b.e.progress - a.e.progress)[0],
    [myList],
  );

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const subtitle = !list
    ? ' '
    : chosen && chosen === mine
      ? `Lessons, practice and quizzes for your ${levels.find((l) => l.level === mine)?.label} subjects.`
      : list.grade && levels.length && !mine
        ? `${list.grade} courses are coming soon. For now you can learn with the ${levels.map((l) => l.label).join(', ')} courses.`
        : 'Lessons, practice exercises and quizzes for your subjects.';

  if (list && !list.ready) return <NotReady list={list} />;

  const header = (
    <View>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <View style={{ paddingHorizontal: 20, marginTop: 18 }}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'browse', label: 'Browse' },
            { value: 'mine', label: 'Mine', badge: myList.length || undefined },
            { value: 'quizzes', label: 'Quizzes' },
            { value: 'activities', label: 'Activities' },
          ]}
        />
      </View>
      {tab === 'activities' && state ? <Activities state={state} /> : null}
      {tab === 'browse' || tab === 'quizzes' ? (
        <>
          {tab === 'browse' && resume && !q ? <ResumeCard e={resume.e} c={resume.c} /> : null}
          <View style={styles.search}>
            <Icon name="search" size={19} color={palette.inkMuted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={tab === 'quizzes' ? 'Search quizzes by subject or grade' : 'Search subject, grade or course'}
              placeholderTextColor={palette.inkFaint}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.searchInput}
              accessibilityLabel="Search courses"
            />
            {q ? (
              <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
                <Icon name="xCircle" size={19} color={palette.inkFaint} />
              </Pressable>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {/* the learner's own grade first, then All grades, then the others */}
            {mine ? <Chip label={`${levels.find((l) => l.level === mine)?.label} · yours`} selected={chosen === mine} onPress={() => setLevel(mine)} /> : null}
            <Chip label="All grades" selected={!chosen} onPress={() => setLevel('')} />
            {levels.filter((l) => l.level !== mine).map((l) => (
              <Chip key={l.level} label={l.label} selected={chosen === l.level} onPress={() => setLevel(l.level)} />
            ))}
          </ScrollView>
          {tab === 'quizzes' && state && dailyMatches(q, chosen) ? <DailyCard state={state} /> : null}
          <View style={styles.listHead}>
            <Text style={type.overline}>
              {shown.length} {tab === 'quizzes' ? (shown.length === 1 ? 'course quiz' : 'course quizzes') : shown.length === 1 ? 'course' : 'courses'}
            </Text>
            <Pressable onPress={() => setSortOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Sort: ${SORTS.find((s) => s.value === sort)?.label}`} style={styles.sortBtn}>
              <Icon name="list" size={16} color={palette.inkSoft} />
              <Text style={styles.sortText}>{SORTS.find((s) => s.value === sort)?.label}</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Courses" />
      {error && !list ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <PillButton label="Try again" tone="soft" onPress={reload} />
        </View>
      ) : !list || !state ? (
        <ActivityIndicator color={palette.blue} style={{ marginTop: 48 }} />
      ) : (
        <FlatList
          data={tab === 'browse' || tab === 'quizzes' ? shown : []}
          keyExtractor={(c) => c.id}
          ListHeaderComponent={header}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.blue} />}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 + fabRoom }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          initialNumToRender={8}
          renderItem={({ item, index }) => (
            <Animated.View entering={reduce ? FadeIn.duration(150) : FadeInDown.delay(Math.min(index, 6) * 40).springify().dampingRatio(1)}>
              {tab === 'quizzes' ? <QuizRow c={item} e={enrolled.get(item.id)} /> : <CourseRow c={item} e={enrolled.get(item.id)} />}
            </Animated.View>
          )}
          ListEmptyComponent={
            tab === 'activities' ? undefined : tab !== 'mine' ? (
              <Surface style={styles.empty}>
                <IconBadge name="search" size={48} />
                <Text style={styles.emptyTitle}>{tab === 'quizzes' ? 'No quizzes match' : 'No courses match'}</Text>
                <Text style={styles.emptyText}>Try a different word or grade.</Text>
              </Surface>
            ) : (
              <MyLearning items={myList} onBrowse={() => setTab('browse')} />
            )
          }
        />
      )}

      <Modal visible={sortOpen} transparent animationType="fade" onRequestClose={() => setSortOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setSortOpen(false)} accessibilityLabel="Close">
          <PopIn from="bottom" style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} onStartShouldSetResponder={() => true}>
            <Text style={[type.overline, { marginBottom: 6 }]}>Sort courses</Text>
            {SORTS.map((s) => (
              <Pressable
                key={s.value}
                onPress={() => {
                  tap('light');
                  setSort(s.value);
                  setSortOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: s.value === sort }}
                style={({ pressed }) => [styles.sortRow, pressed && { backgroundColor: palette.blueSoft }]}
              >
                <Text style={[styles.sortRowText, s.value === sort && { color: palette.blue }]}>{s.label}</Text>
                {s.value === sort ? <Icon name="check" size={20} color={palette.blue} stroke={2.4} /> : null}
              </Pressable>
            ))}
          </PopIn>
        </Pressable>
      </Modal>
    </View>
  );
}


/** One course in the list: subject icon, grade and subject, name, size, and progress once started. */
function CourseRow({ c, e }: { c: CourseSummary; e?: Enrollment }) {
  const done = isCompleted(e, c.modules.length);
  const tone = toneOf(c.category);
  return (
    <Pressable
      onPress={() => {
        tap('light');
        router.push({ pathname: '/course/[id]', params: { id: c.id } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`${c.name}. ${c.stats.lessons} lessons.${e ? ` ${done ? 'Completed' : `${e.progress}% done`}.` : ''}`}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={[styles.glyph, { backgroundColor: tone.bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name={fromFa(c.icon)} size={22} color={tone.fg} stroke={1.9} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={styles.rowKicker} numberOfLines={1}>
            {[c.grade, c.category].filter(Boolean).join(' · ')}
          </Text>
          {/* nearly every course is marked new, so only Completed and Popular are shown */}
          {done ? (
            <View style={[styles.pill, { backgroundColor: bgc('#E7F6EC') }]}><Text style={[styles.pillText, { color: fgc('#166534') }]}>Completed</Text></View>
          ) : c.popular ? (
            <View style={[styles.pill, { backgroundColor: bgc('#FEF3C7') }]}><Text style={[styles.pillText, { color: fgc('#8A5300') }]}>Popular</Text></View>
          ) : null}
        </View>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {c.subject}
        </Text>
        {e && !done ? (
          <View style={styles.rowProgress}>
            <View style={{ flex: 1 }}>
              <Bar value={e.progress} color={palette.blue} track={palette.blueSoft} height={5} />
            </View>
            <Text style={styles.rowPct}>{e.progress}%</Text>
          </View>
        ) : (
          <Facts items={[`${c.stats.lessons} lessons`, `${c.stats.exercises} exercises`, c.stats.duration]} />
        )}
      </View>
      <Icon name="chevronRight" size={18} color={palette.inkFaint} stroke={2} />
    </Pressable>
  );
}

/** Short games and challenges built from the learner's courses (the website's Activities tab). */
function Activities({ state }: { state: SavedState }) {
  const [filter, setFilter] = useState<'all' | Who>('all');
  const read = <T,>(name: string, fallback: T): T => {
    try {
      const v = JSON.parse(state.items[`activity.${name}.${state.email}`] ?? 'null');
      return v == null ? fallback : (v as T);
    } catch {
      return fallback;
    }
  };
  const log = read<LogEntry[]>('log', []);
  const [week] = useState(() => Date.now() - 7 * 864e5);
  const thisWeek = (Array.isArray(log) ? log : []).filter((x) => new Date(x.at).getTime() > week).length;
  const muddy = read<Muddy[]>('muddy', []).filter((x) => !x.done).length;
  const shown = ACTIVITIES.filter((a) => filter === 'all' || a.who === filter || a.who === 'both');
  return (
    <View style={{ paddingHorizontal: 20, marginTop: 18 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Surface style={styles.actStat}>
          <Text style={styles.actStatNum}>{thisWeek}</Text>
          <Text style={styles.actStatLabel}>done this week</Text>
        </Surface>
        <Surface style={styles.actStat}>
          <Text style={styles.actStatNum}>{muddy}</Text>
          <Text style={styles.actStatLabel}>muddy points to sort out</Text>
        </Surface>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
        {(['all', 'solo', 'friends'] as const).map((f) => (
          <Chip key={f} label={f === 'all' ? 'All' : WHO[f]} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </View>
      <View style={{ gap: 12, marginTop: 14 }}>
        {shown.map((a) => (
          <Tap scaleTo={0.985}
            key={a.id}
            onPress={() => {
              tap('light');
              router.push({ pathname: '/activity/[id]', params: { id: a.id } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`${a.title}. ${WHO[a.who]}, about ${a.time}. ${a.desc}`}
            style={({ pressed }) => [styles.act]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={[styles.actIcon, { backgroundColor: a.color }]}>
                <Icon name={a.icon} size={24} color="#fff" stroke={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{a.title}</Text>
                <Facts items={[WHO[a.who], a.time]} />
              </View>
              <View style={[styles.actGo, { backgroundColor: tint(a.color, 0.12) }]}>
                <Icon name="play" size={20} color={a.color} stroke={2} />
              </View>
            </View>
            <Text style={styles.actDesc}>{a.desc}</Text>
          </Tap>
        ))}
      </View>
      <Text style={[type.overline, { marginTop: 26, marginBottom: 10 }]}>Your recent results</Text>
      {Array.isArray(log) && log.length ? (
        <Surface style={{ paddingHorizontal: 14 }}>
          {log.slice(0, 6).map((x, i) => {
            const a = activity(x.a);
            return (
              <View key={i} style={[styles.logRow, i > 0 && { borderTopWidth: 1, borderTopColor: palette.line }]}>
                <View style={[styles.logIcon, { backgroundColor: tint(a?.color ?? '#64748b', 0.14) }]}>
                  <Icon name={a?.icon ?? 'star'} size={16} color={a?.color ?? '#64748b'} stroke={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logTitle}>{a?.title ?? x.a}</Text>
                  <Text style={styles.actStatLabel} numberOfLines={2}>
                    {x.t}
                  </Text>
                </View>
                <Text style={styles.actStatLabel}>{shortDate(x.at)}</Text>
              </View>
            );
          })}
        </Surface>
      ) : (
        <Text style={styles.actStatLabel}>Your results will show here after your first activity.</Text>
      )}
    </View>
  );
}

/** The Daily Quiz Test: the one quiz that keeps the quiz streak going. */
function DailyCard({ state }: { state: SavedState }) {
  const done = dailyDone(state, null);
  const streak = quizStreak(state);
  return (
    <Tap scaleTo={0.985}
      onPress={() => {
        tap('select');
        router.push({ pathname: '/quiz/[id]', params: { id: 'daily' } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`Daily Quiz Test. ${streak.current}-day streak. ${done ? 'Done today' : '5 questions'}`}
      style={({ pressed }) => [styles.daily]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={styles.dailyIcon}>
          <Icon name="flame" size={28} color="#fff" stroke={2} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.dailyOver}>MADE FOR YOU · EVERY DAY</Text>
          <Text style={styles.dailyTitle}>Daily Quiz Test</Text>
          <Text style={styles.dailySub}>
            {streak.current ? `${streak.current}-day streak · best ${streak.best}` : streak.best ? `Start a new streak today · best ${streak.best}` : 'Start your streak today'}
          </Text>
        </View>
      </View>
      <Text style={styles.dailyText}>Finish it to keep your quiz streak alive. It’s the only quiz that counts toward your streak.</Text>
      <View style={[styles.dailyBtn, done && { backgroundColor: bgc('rgba(255,255,255,0.18)') }]}>
        {done ? <Icon name="checkCircle" size={18} color="#fff" stroke={2.2} /> : null}
        <Text style={[styles.dailyBtnText, done && { color: fgc('#fff') }]}>
          {done ? `Done today · ${done.passed ? 'passed' : 'not passed'} ${done.score}/${done.total}` : 'Start Daily Quiz · 5 questions'}
        </Text>
      </View>
    </Tap>
  );
}

/** One course's quiz: one attempt a day. */
function QuizRow({ c, e }: { c: CourseSummary; e?: Enrollment }) {
  const today = quizToday(e);
  const off = !c.quiz_count;
  return (
    <Pressable
      disabled={off}
      onPress={() => {
        tap('light');
        router.push({ pathname: '/quiz/[id]', params: { id: c.id } });
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={`${c.name} quiz, ${c.quiz_count} questions${today.locked ? `, ${today.passed ? 'passed' : 'not passed'} today` : ''}`}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed, off && { opacity: 0.5 }]}
    >
      <CourseGlyph icon={c.icon} color={c.color} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[type.overline, { color: c.color }]} numberOfLines={1}>
            {[c.grade, 'QUIZ'].filter(Boolean).join(' · ').toUpperCase()}
          </Text>
          {today.locked ? <Tag label={today.passed ? 'Passed today' : 'Not passed today'} color={today.passed ? palette.teal : palette.danger} /> : null}
        </View>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {c.subject} quiz
        </Text>
        <Facts items={[`${c.quiz_count} questions`, `~${Math.round(c.quiz_count * 0.5)} min`, today.locked && 'Back tomorrow']} />
      </View>
      <Icon name={today.locked ? 'lock' : 'chevronRight'} size={18} color={palette.inkFaint} stroke={2} />
    </Pressable>
  );
}

function Tag({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ paddingHorizontal: 7, height: 19, borderRadius: 6, backgroundColor: tint(color, 0.13), justifyContent: 'center' }}>
      <Text style={{ fontFamily: font.textBold, fontSize: 10.5, color, letterSpacing: 0.3 }}>{label}</Text>
    </View>
  );
}

/** "Pick up where you left off": the course furthest along that isn't finished. */
function ResumeCard({ e, c }: { e: Enrollment; c: CourseSummary }) {
  const next = c.modules[e.currentModule];
  return (
    <Tap scaleTo={0.985}
      onPress={() => {
        tap('select');
        router.push({ pathname: '/lesson/[id]/[module]', params: { id: c.id, module: String(e.currentModule) } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`Continue ${c.subject}, module ${e.currentModule + 1}: ${next ? moduleTitle(next.name) : ''}`}
      style={({ pressed }) => [styles.resume, { backgroundColor: palette.blue }]}
    >
      <View style={[styles.resumeGlow, { backgroundColor: tint(c.color, 0.55) }]} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <ProgressRing value={e.progress} size={58} stroke={5} color="#fff" track="rgba(255,255,255,0.16)" textColor="#fff" />
        <View style={{ flex: 1 }}>
          <Text style={styles.resumeOver}>Pick up where you left off</Text>
          <Text style={styles.resumeTitle} numberOfLines={1}>
            {c.subject}
          </Text>
          <Text style={styles.resumeSub} numberOfLines={1}>
            Module {e.currentModule + 1} of {c.modules.length}
            {next ? ` · ${moduleTitle(next.name)}` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.resumeBtn}>
        <Text style={styles.resumeBtnText}>Continue</Text>
        <Icon name="arrowRight" size={18} color={palette.ink} stroke={2.2} />
      </View>
    </Tap>
  );
}

/** The courses the learner started, with their modules, exercises and quizzes (the website's My learning). */
function MyLearning({ items, onBrowse }: { items: { e: Enrollment; c: CourseSummary }[]; onBrowse: () => void }) {
  if (!items.length) {
    return (
      <Surface style={styles.empty}>
        <IconBadge name="book" size={52} />
        <Text style={styles.emptyTitle}>Nothing here yet</Text>
        <Text style={styles.emptyText}>Start a course and it shows up here, with your progress. It’s the same list as on the website.</Text>
        <View style={{ marginTop: 14 }}>
          <PillButton label="Browse courses" onPress={onBrowse} />
        </View>
      </Surface>
    );
  }
  return (
    <View style={{ paddingHorizontal: 20, gap: 12, marginTop: 18 }}>
      {items.map(({ e, c }) => {
        const done = isCompleted(e, c.modules.length);
        return (
          <Tap scaleTo={0.985}
            key={c.id}
            onPress={() => {
              tap('light');
              router.push({ pathname: '/course/[id]', params: { id: c.id } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`${c.name}, ${done ? 'completed' : `${e.progress}% done`}`}
            style={({ pressed }) => [styles.mine]}
          >
            <ProgressRing value={done ? 100 : e.progress} size={60} color={done ? palette.teal : c.color} track={tint(done ? palette.teal : c.color, 0.14)} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {c.name}
              </Text>
              <Facts items={[`${e.completed.length}/${c.modules.length} modules`, `${e.exercisesCompleted}/${c.stats.exercises} exercises`]} />
              <Text style={[styles.mineAction, { color: done ? palette.teal : palette.blue }]}>{done ? 'Completed · Review' : 'Continue'}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={palette.inkFaint} stroke={2} />
          </Tap>
        );
      })}
    </View>
  );
}

/** The website's three "no courses" cases: no country yet, none for this country, coming soon. */
function NotReady({ list }: { list: { country: string; country_name: string; coming: boolean } }) {
  const [icon, title, text] = !list.country
    ? (['flag', 'Choose your country', 'Your courses depend on the country you study in. Pick your country in Settings and your courses will show up here.'] as const)
    : !list.coming
      ? (['globe', 'No courses for your country yet', `Eschool doesn’t have courses for ${list.country !== 'OT' ? list.country_name : 'your country'} yet. We’re adding new countries, so check back soon.`] as const)
      : (['clock', `Courses for ${list.country_name} are coming soon`, `We’re building lessons, exercises and quizzes that follow the school curriculum in ${list.country_name}. They’ll show up here as soon as they’re ready.`] as const);
  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Courses" />
      <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
        <Surface style={[styles.empty, { marginTop: 24 }]}>
          <IconBadge name={icon} size={60} />
          <Text style={[styles.emptyTitle, { fontSize: 22, lineHeight: 28 }]}>{title}</Text>
          <Text style={styles.emptyText}>{text}</Text>
          <Text style={[styles.emptyText, { marginTop: 10, color: palette.inkFaint }]}>Wrong country? You can change it any time in Settings.</Text>
          <View style={{ marginTop: 16 }}>
            <PillButton label={list.country ? 'Change my country' : 'Choose my country'} onPress={() => router.push('/settings/profile')} />
          </View>
        </Surface>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  subtitle: { ...type.body, fontSize: 15, lineHeight: 22, paddingHorizontal: 20, marginTop: -4 },
  center: { alignItems: 'center', gap: 14, padding: 32 },
  errorText: { ...type.body, textAlign: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, marginTop: 18, height: 50,
    paddingHorizontal: 16, borderRadius: radii.field, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
  },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 16, color: palette.ink, height: '100%', outlineStyle: 'none' } as object,
  chips: { gap: 8, paddingHorizontal: 20, paddingVertical: 14 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 6 },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  sortText: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 20, marginTop: 10, paddingVertical: 14, paddingHorizontal: 14,
    backgroundColor: palette.surface, borderRadius: 18, borderWidth: 1, borderColor: palette.line,
  },
  rowPressed: { backgroundColor: '#F7F9FC' },
  glyph: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  rowKicker: { flexShrink: 1, fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  pillText: { fontFamily: font.textBold, fontSize: 11 },
  rowTitle: { fontFamily: font.textBold, fontSize: 16.5, lineHeight: 21, color: palette.ink },
  rowProgress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  rowPct: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkSoft, minWidth: 34, textAlign: 'right' },
  resume: { marginHorizontal: 20, marginTop: 18, borderRadius: 24, padding: 18, overflow: 'hidden', gap: 16 },
  resumeGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, right: -70, top: -90, opacity: 0.55 },
  resumeOver: { fontFamily: font.textSemi, fontSize: 13, color: 'rgba(255,255,255,0.75)' },
  resumeTitle: { fontFamily: font.display, fontSize: 24, lineHeight: 29, letterSpacing: -0.3, color: '#fff', marginTop: 3 },
  resumeSub: { fontFamily: font.textMedium, fontSize: 13.5, color: 'rgba(255,255,255,0.78)', marginTop: 2 },
  resumeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 14, backgroundColor: '#fff' },
  resumeBtnText: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  mine: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: palette.surface, borderRadius: 20,
    borderWidth: 1, borderColor: palette.line,
  },
  mineAction: { fontFamily: font.textBold, fontSize: 13, marginTop: 2 },
  empty: { marginHorizontal: 20, marginTop: 18, alignItems: 'center', padding: 28, gap: 6 },
  emptyTitle: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink, marginTop: 10, textAlign: 'center' },
  emptyText: { ...type.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center' },
  actStat: { flex: 1, padding: 14, gap: 2 },
  actStatNum: { fontFamily: font.display, fontSize: 28, lineHeight: 32, color: palette.ink },
  actStatLabel: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  act: { padding: 16, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, gap: 10 },
  actIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  actGo: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  actDesc: { fontFamily: font.text, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  logIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  logTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  daily: { marginHorizontal: 20, marginTop: 4, marginBottom: 14, borderRadius: 24, padding: 18, gap: 14, backgroundColor: '#B45309', overflow: 'hidden' },
  dailyIcon: { width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  dailyOver: { fontFamily: font.textBold, fontSize: 11, letterSpacing: 1.3, color: 'rgba(255,255,255,0.72)' },
  dailyTitle: { fontFamily: font.display, fontSize: 24, lineHeight: 29, color: '#fff', marginTop: 2 },
  dailySub: { fontFamily: font.textSemi, fontSize: 13.5, color: 'rgba(255,255,255,0.85)', marginTop: 1 },
  dailyText: { fontFamily: font.text, fontSize: 14.5, lineHeight: 21, color: 'rgba(255,255,255,0.9)' },
  dailyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 14, backgroundColor: '#fff' },
  dailyBtnText: { fontFamily: font.textBold, fontSize: 15, color: '#7C3A06' },
  scrim: { flex: 1, backgroundColor: 'rgba(13, 23, 48, 0.36)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: palette.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, padding: 20, gap: 2 },
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 52, paddingHorizontal: 12, borderRadius: 12 },
  sortRowText: { fontFamily: font.textSemi, fontSize: 16, color: palette.ink },
});
