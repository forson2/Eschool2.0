import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, tap } from '@/components/auth/Buttons';
import { ProgressRing, tint, toneOf } from '@/components/courses/parts';
import { PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { fromFa, Icon, type IconName } from '@/components/Icon';
import { font, palette, statusBar, type } from '@/constants/theme';
import { cloneState, enroll, isCompleted, isLocked, moduleTitle, passMark, quizLock, save, type Course, type Enrollment } from '@/lib/courses';
import { useSession } from '@/lib/session';
import { useCourse } from '@/lib/use-courses';
import { Tap } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc } from '@/lib/appearance';

/** One course: what it covers, the learner's progress, and its modules in order (later ones open as earlier ones are done). */
export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const { api } = useSession();
  const { course, state, error, reload, setState } = useCourse(String(id));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);

  const showNote = (text: string) => {
    setNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 3200);
  };

  if (!course || !state) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <StatusBar style={statusBar} />
        <BackButton />
        {error ? (
          <View style={styles.center}>
            <Text style={styles.body}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={reload} />
          </View>
        ) : (
          <ActivityIndicator color={palette.blue} style={{ marginTop: 60 }} />
        )}
      </View>
    );
  }

  const enr = state.enrollments.find((e) => e.courseId === course.id);
  const count = course.modules.length;
  const done = isCompleted(enr, count);
  const passed = enr ? Object.values(enr.moduleTests ?? {}).filter((t) => t?.passed).length : 0;

  const open = (idx: number) => router.push({ pathname: '/lesson/[id]/[module]', params: { id: course.id, module: String(idx) } });

  const start = async () => {
    if (enr) return open(done ? 0 : enr.currentModule);
    setBusy(true);
    try {
      const draft = cloneState(state);
      enroll(draft, course);
      await save(api, draft);
      setState(draft);
      tap('success');
      open(0);
    } catch {
      showNote('Couldn’t start the course. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const cta = !enr ? 'Start learning' : done ? 'Review course' : enr.completed.length ? `Continue · Module ${enr.currentModule + 1}` : 'Start module 1';

  return (
    <View style={styles.screen}>
      <StatusBar style={statusBar} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 120 + fabRoom }} showsVerticalScrollIndicator={false}>
        <BackButton />

        <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={styles.head}>
          <View style={[styles.glyph, { backgroundColor: toneOf(course.category).bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Icon name={fromFa(course.icon)} size={30} color={toneOf(course.category).fg} stroke={1.9} />
          </View>
          <Text style={styles.kicker}>{[course.grade, course.category].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {course.subject}
          </Text>
          <Text style={styles.code}>
            {course.name} · {course.code}
          </Text>
          <Text style={styles.body} numberOfLines={more ? undefined : 3}>
            {course.description}
          </Text>
          {course.description.length > 140 ? (
            <Pressable onPress={() => setMore(!more)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.more}>{more ? 'Show less' : 'Read more'}</Text>
            </Pressable>
          ) : null}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).springify().dampingRatio(1)}>
          <View style={styles.stats}>
            <Stat icon="book" value={course.stats.lessons} label="Lessons" tone={toneOf(course.category)} />
            <Stat icon="pen" value={course.stats.exercises} label="Exercises" tone={toneOf(course.category)} />
            <Stat icon="target" value={course.stats.quizzes} label="Quizzes" tone={toneOf(course.category)} />
            {course.stats.duration ? (
              <Stat icon="clock" value={course.stats.duration.replace(/\s*hrs?$/i, ' h')} label="To finish" tone={toneOf(course.category)} />
            ) : null}
          </View>
        </Animated.View>

        {enr ? (
          <Animated.View entering={FadeInDown.delay(100).springify().dampingRatio(1)}>
            <Surface style={styles.progress}>
              <ProgressRing value={done ? 100 : enr.progress} size={76} stroke={6} color={done ? palette.teal : toneOf(course.category).fg} track={tint(done ? palette.teal : toneOf(course.category).fg, 0.14)} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.progressTitle}>{done ? (enr.finished ? 'Course completed' : 'All modules done') : 'Your progress'}</Text>
                <Text style={styles.small}>
                  {enr.completed.length} of {count} modules · {enr.exercisesCompleted} correct answers
                </Text>
                {passed ? (
                  <View style={styles.ep}>
                    <Icon name="bolt" size={14} color={palette.amber} stroke={2.2} />
                    <Text style={styles.epText}>
                      {passed} module {passed === 1 ? 'test' : 'tests'} passed · +{passed * 10} EP
                    </Text>
                  </View>
                ) : null}
              </View>
            </Surface>
          </Animated.View>
        ) : null}

        <View style={{ paddingHorizontal: 20 }}>
          <SectionTitle title="Modules" />
        </View>
        <Surface style={{ marginHorizontal: 20, paddingVertical: 6 }}>
          {course.modules.map((m, i) => (
            <ModuleRow key={i} course={course} enr={enr} idx={i} onOpen={() => open(i)} onLocked={() => showNote(enr ? 'Complete the previous module first.' : 'Start the course to open its modules.')} />
          ))}
        </Surface>

        {course.quiz_questions.length ? <QuizCard course={course} enr={enr} /> : null}
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
        <PrimaryButton title={cta} onPress={start} busy={busy} busyTitle="Starting…" style={done ? { backgroundColor: palette.ink } : undefined} />
      </View>

      {note ? (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(200)} style={[styles.toast, { bottom: insets.bottom + 92 }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
          <Icon name="lock" size={16} color="#fff" stroke={2} />
          <Text style={styles.toastText}>{note}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

function BackButton() {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        if (router.canGoBack()) router.back();
        else router.replace('/courses');
      }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [styles.back, pressed && { backgroundColor: palette.blueSoft }]}
    >
      <Icon name="chevronLeft" size={22} color={palette.ink} stroke={2.2} />
    </Pressable>
  );
}

/** The course quiz: open to everyone (it starts the course), one attempt a day. */
function QuizCard({ course, enr }: { course: Course; enr?: Enrollment }) {
  const n = course.quiz_questions.length;
  const lock = quizLock(enr, course.quiz_questions);
  return (
    <View style={{ paddingHorizontal: 20 }}>
      <SectionTitle title="Course quiz" />
      <Tap scaleTo={0.985}
        onPress={() => {
          tap('light');
          router.push({ pathname: '/quiz/[id]', params: { id: course.id } });
        }}
        accessibilityRole="button"
        accessibilityLabel={`${course.name} quiz, ${n} questions${lock.locked ? `, ${lock.passed ? 'passed' : 'not passed'} today, back tomorrow` : ''}`}
        style={({ pressed }) => [styles.quiz]}
      >
        <View style={[styles.quizIcon, { backgroundColor: tint(toneOf(course.category).fg, 0.12) }]}>
          <Icon name={lock.locked ? (lock.passed ? 'checkCircle' : 'refresh') : 'target'} size={24} color={lock.locked && lock.passed ? palette.teal : toneOf(course.category).fg} stroke={2} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.modTitle}>Test your knowledge</Text>
          <Text style={styles.small}>
            {n} questions · ~{Math.round(n * 0.5)} min · pass with {Math.ceil(n * 0.6)}
          </Text>
          {lock.locked ? (
            <Text style={[styles.upNext, { color: lock.passed ? palette.teal : palette.danger }]}>
              {lock.passed ? 'Passed today' : 'Not passed today'}
              {enr?.quizScoreTotal ? ` · ${enr.quizScore}/${enr.quizScoreTotal}` : ''} · back tomorrow
            </Text>
          ) : lock.updated ? (
            <Text style={[styles.upNext, { color: palette.blue }]}>Updated · take it again</Text>
          ) : null}
        </View>
        <Icon name={lock.locked ? 'lock' : 'chevronRight'} size={18} color={palette.inkFaint} stroke={2} />
      </Tap>
    </View>
  );
}

/** One fact about the course in its own small card: a soft icon, the number, and what it counts. */
function Stat({ icon, value, label, tone }: { icon: IconName; value: number | string; label: string; tone: { fg: string; bg: string } }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <View style={[styles.statIcon, { backgroundColor: tone.bg }]}>
        <Icon name={icon} size={18} color={tone.fg} stroke={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
        <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
      </View>
    </View>
  );
}

/** A step on the course path: done (teal tick), current (ring), open, or locked (shakes when tapped). */
function ModuleRow({ course, enr, idx, onOpen, onLocked }: { course: Course; enr?: Enrollment; idx: number; onOpen: () => void; onLocked: () => void }) {
  const m = course.modules[idx];
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const locked = isLocked(enr, idx);
  const completed = !!enr?.completed.includes(idx);
  const current = !!enr && !completed && enr.currentModule === idx;
  const test = enr?.moduleTests?.[idx];
  const qs = (m.mcQuestions ?? []).length;
  const last = idx === course.modules.length - 1;

  const press = () => {
    if (!locked) {
      tap('light');
      return onOpen();
    }
    tap('error');
    if (!reduce) x.set(withSequence(withTiming(-6, { duration: 50 }), withTiming(6, { duration: 70 }), withTiming(-4, { duration: 60 }), withTiming(0, { duration: 60 })));
    onLocked();
  };

  return (
    <Pressable
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={`Module ${idx + 1}: ${moduleTitle(m.name)}${completed ? ', completed' : locked ? ', locked' : current ? ', up next' : ''}`}
      style={({ pressed }) => [styles.mod, pressed && !locked && { backgroundColor: bgc('#F7F9FC') }]}
    >
      <View style={styles.track}>
        {idx > 0 ? <View style={[styles.line, { top: 0, height: 20 }, completed || current ? { backgroundColor: tint(toneOf(course.category).fg, 0.5) } : null]} /> : null}
        {!last ? <View style={[styles.line, { top: 20, bottom: 0 }, completed ? { backgroundColor: tint(toneOf(course.category).fg, 0.5) } : null]} /> : null}
        <View
          style={[
            styles.node,
            completed && { backgroundColor: palette.teal, borderColor: palette.teal },
            current && { borderColor: toneOf(course.category).fg, borderWidth: 2.5 },
            locked && { backgroundColor: palette.paper },
          ]}
        >
          {completed ? (
            <Icon name="check" size={15} color="#fff" stroke={2.8} />
          ) : locked ? (
            <Icon name="lock" size={13} color={palette.inkFaint} stroke={2} />
          ) : (
            <Text style={[styles.nodeNum, current && { color: toneOf(course.category).fg }]}>{idx + 1}</Text>
          )}
        </View>
      </View>
      <Animated.View style={[{ flex: 1, paddingVertical: 14, gap: 3 }, shake]}>
        <Text style={[styles.modTitle, locked && { color: palette.inkSoft }]} numberOfLines={2}>
          {moduleTitle(m.name)}
        </Text>
        <Text style={styles.small} numberOfLines={1}>
          {[m.duration, qs ? `${qs} questions` : null].filter(Boolean).join('  ·  ')}
          {test ? (
            <Text style={{ color: test.passed ? palette.teal : palette.danger, fontFamily: font.textSemi }}>
              {'  ·  '}
              {test.passed ? `Passed ${test.score}/${test.total}` : `${test.score}/${test.total}, needs ${passMark(test.total)}`}
            </Text>
          ) : null}
        </Text>
        {current ? (
          <Text style={[styles.upNext, { color: toneOf(course.category).fg }]}>Up next</Text>
        ) : null}
      </Animated.View>
      {!locked ? <Icon name="chevronRight" size={17} color={palette.inkFaint} stroke={2} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  center: { alignItems: 'center', gap: 14, padding: 32 },
  back: {
    marginLeft: 20, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
  },
  head: { paddingHorizontal: 20, marginTop: 22 },
  glyph: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkMuted, marginTop: 18 },
  title: { ...type.hero, fontSize: 34, lineHeight: 39, marginTop: 4 },
  code: { ...type.small, marginTop: 6 },
  body: { ...type.body, fontSize: 15.5, lineHeight: 23, marginTop: 14 },
  more: { fontFamily: font.textBold, fontSize: 14, color: palette.blue, marginTop: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginHorizontal: 20, marginTop: 22 },
  stat: {
    width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 12,
    borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
  },
  statIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rule: { width: 1, alignSelf: 'stretch', backgroundColor: palette.line },
  statValue: { fontFamily: font.textHeavy, fontSize: 20, lineHeight: 24, color: palette.ink, letterSpacing: -0.3 },
  statLabel: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 16, marginHorizontal: 20, marginTop: 12, padding: 18 },
  progressTitle: { fontFamily: font.display, fontSize: 21, lineHeight: 25, color: palette.ink },
  small: { ...type.small },
  ep: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  epText: { fontFamily: font.textBold, fontSize: 12.5, color: '#B26B00' },
  mod: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 14 },
  track: { width: 52, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', width: 2, backgroundColor: palette.line, left: 25 },
  node: {
    width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong,
  },
  nodeNum: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkSoft },
  modTitle: { fontFamily: font.textSemi, fontSize: 15.5, lineHeight: 21, color: palette.ink },
  upNext: { fontFamily: font.textBold, fontSize: 12, marginTop: 2, letterSpacing: 0.2 },
  quiz: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: palette.surface, borderRadius: 20,
    borderWidth: 1, borderColor: palette.line,
  },
  quizIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12,
    backgroundColor: 'rgba(247, 245, 240, 0.96)', borderTopWidth: 1, borderTopColor: palette.line,
  },
  toast: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 44,
    borderRadius: 22, backgroundColor: palette.ink, boxShadow: '0px 10px 30px -10px rgba(13, 23, 48, 0.5)',
  },
  toastText: { fontFamily: font.textSemi, fontSize: 14, color: '#fff' },
});
