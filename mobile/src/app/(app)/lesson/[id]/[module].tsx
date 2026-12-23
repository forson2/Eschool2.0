import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn, FadeInDown, FadeOut, ZoomIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ProgressRing, tint } from '@/components/courses/parts';
import { Icon } from '@/components/Icon';
import { LessonBody, type LessonMessage } from '@/components/lesson/LessonBody';
import { LESSON_BG } from '@/components/lesson/lessonHtml';
import { font, motion, palette } from '@/constants/theme';
import {
  cloneState, enroll, finishCourse, isLocked, moduleTitle, optionOrder, passMark, save, submitModule,
  type Course, type SavedState, type TestResult,
} from '@/lib/courses';
import { useSession } from '@/lib/session';
import { useCourse } from '@/lib/use-courses';

type NavState = { routes: { name: string; params?: object }[]; index: number };

/** Back to the course page: back to it when it's behind this lesson, otherwise it opens in this lesson's place. */
function leaveTo(nav: { getState: () => NavState | undefined }, courseId: string) {
  const st = nav.getState();
  const behind = st?.routes.slice(0, st.index).some((r) => r.name === 'course/[id]' && (r.params as { id?: string } | undefined)?.id === courseId);
  if (behind) router.dismissTo({ pathname: '/course/[id]', params: { id: courseId } });
  else router.replace({ pathname: '/course/[id]', params: { id: courseId } });
}

const INK = '#E8EDF2';
const INK_SOFT = 'rgba(232, 237, 242, 0.66)';
const CARD = 'rgba(255, 255, 255, 0.05)';
const LINE = 'rgba(255, 255, 255, 0.10)';
const GOOD = '#34D399';
const BAD = '#F87171';

/**
 * One module: its lesson, then its test. The rules are the website's course viewer's: a full set of answers
 * finishes the module whatever the score and opens the next one; 60% or more passes the test (+10 EP once);
 * a failed test can be retaken; the last module has "Finish course".
 */
export default function LessonScreen() {
  const params = useLocalSearchParams<{ id: string; module: string }>();
  const insets = useSafeAreaInsets();
  const { course, state, error, reload, setState } = useCourse(String(params.id));
  const idx = Math.max(0, Number(params.module) || 0);
  const nav = useNavigation();
  const leave = (courseId: string) => leaveTo(nav as unknown as { getState: () => NavState | undefined }, courseId);

  if (!course || !state) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <StatusBar style="light" />
        <TopBar title="" sub="" onClose={() => leave(String(params.id))} />
        {error ? (
          <View style={styles.center}>
            <Text style={styles.text}>{error}</Text>
            <DarkButton label="Try again" onPress={reload} />
          </View>
        ) : (
          <ActivityIndicator color="#fff" style={{ marginTop: 80 }} />
        )}
      </View>
    );
  }
  return <Lesson key={`${course.id}-${idx}`} course={course} state={state} setState={setState} idx={Math.min(idx, course.modules.length - 1)} leave={() => leave(course.id)} />;
}

function Lesson({ course, state, setState, idx, leave }: { course: Course; state: SavedState; setState: (s: SavedState) => void; idx: number; leave: () => void }) {
  const insets = useSafeAreaInsets();
  const { api } = useSession();
  const reduce = useReducedMotion();
  const m = course.modules[idx];
  const qs = useMemo(() => m.mcQuestions ?? [], [m]);
  const enr = state.enrollments.find((e) => e.courseId === course.id);
  const count = course.modules.length;
  const last = idx === count - 1;
  const locked = !!enr && isLocked(enr, idx);

  const [tab, setTab] = useState<'lesson' | 'test'>('lesson');
  const [retaking, setRetaking] = useState(false);
  const saved = enr?.answers?.[idx];
  const [picked, setPicked] = useState<number[]>(() => (saved ? saved.slice() : []));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'warn' | 'ok' | 'bad' } | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const read = useSharedValue(0);
  const [top, setTop] = useState(0);   // bumped to show the test from the top again

  const completed = !!enr?.completed.includes(idx) && !retaking;
  const current = !!enr && enr.currentModule === idx;
  const test = enr?.moduleTests?.[idx];
  const need = passMark(qs.length);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), note.tone === 'warn' ? 3500 : 6000);
    return () => clearTimeout(t);
  }, [note]);

  const bar = useAnimatedStyle(() => ({ width: `${Math.round(read.get() * 100)}%` }));
  const onMessage = (msg: LessonMessage) => {
    if (msg.type === 'progress') read.set(reduce ? msg.value : withSpring(msg.value, motion.spring));
    else if (msg.type === 'test') {
      tap('select');
      setTab('test');
    }
  };

  /** Makes a change on a copy, saves it, and only then shows it (nothing changes if saving fails). */
  const persist = async (change: (draft: SavedState) => void): Promise<boolean> => {
    setBusy(true);
    const draft = cloneState(state);
    try {
      change(draft);
      await save(api, draft);
      setState(draft);
      return true;
    } catch {
      setNote({ text: 'Couldn’t save. Check your connection and try again.', tone: 'bad' });
      tap('error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const start = () => persist((d) => void enroll(d, course));

  const submit = async () => {
    const left = qs.filter((_, i) => !(picked[i] >= 0)).length;
    if (left) {
      tap('error');
      setNote({ text: `Answer all the questions first (${left} left).`, tone: 'warn' });
      return;
    }
    // like the website, a module without questions goes through the same submit (0 of 0)
    const box: { r?: TestResult } = {};
    const ok = await persist((d) => {
      box.r = submitModule(d, course, idx, picked);
    });
    if (!ok) return;
    setRetaking(false);
    const res = box.r;
    if (res && res.total) {
      setResult(res);
      tap(res.passed ? 'success' : 'error');
      const ep = res.firstPass ? ' +10 EP earned!' : '';
      setNote(
        res.allCorrect
          ? { text: `Excellent! All ${res.total} answers are correct.${ep}`, tone: 'ok' }
          : res.passed
            ? { text: `You got ${res.correct}/${res.total} and passed the module test.${ep}`, tone: 'ok' }
            : { text: `You got ${res.correct}/${res.total}. You need ${passMark(res.total)}/${res.total} to pass and earn +10 EP. You can go on and retake this test any time.`, tone: 'warn' },
      );
    }
    setTop((n) => n + 1);
  };

  const retake = () => {
    tap('light');
    setRetaking(true);
    setPicked([]);
    setResult(null);
    setTop((n) => n + 1);
  };

  const next = () => router.replace({ pathname: '/lesson/[id]/[module]', params: { id: course.id, module: String(idx + 1) } });

  const finish = async () => {
    const box = { first: false };
    if (await persist((d) => (box.first = finishCourse(d, course, idx)))) {
      if (box.first) {
        tap('success');
        setCelebrate(true);
      }
    }
  };

  // ------------------------------------------------------------------ footer: the viewer's buttons
  let action: { label: string; onPress: () => void; disabled?: boolean; tone?: 'primary' | 'success' | 'quiet' } | null = null;
  let hint: string | null = null;
  if (!enr) action = { label: 'Start this course', onPress: start };
  else if (tab === 'lesson') action = { label: qs.length ? (completed ? 'See your test' : `Take the test · ${qs.length} questions`) : 'Finish this module', onPress: () => setTab('test') };
  else if (retaking) action = { label: 'Submit test', onPress: submit };
  else if (completed) {
    if (last) action = enr.finished ? { label: 'Course completed', onPress: () => {}, disabled: true, tone: 'quiet' } : { label: 'Finish course', onPress: finish, tone: 'success' };
    else action = { label: 'Next module', onPress: next };
  } else {
    action = { label: qs.length ? 'Submit answers' : 'Complete & continue', onPress: submit, disabled: !current };
    if (!current) hint = 'Complete this module’s exercises first.';
  }

  const subtitle = `Module ${idx + 1} of ${count}`;

  if (locked) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <StatusBar style="light" />
        <TopBar title={moduleTitle(m.name)} sub={subtitle} onClose={leave} />
        <View style={styles.center}>
          <View style={styles.lockBadge}>
            <Icon name="lock" size={30} color={INK} stroke={1.8} />
          </View>
          <Text style={styles.h2}>This module is locked</Text>
          <Text style={[styles.text, { textAlign: 'center' }]}>Complete the previous module first.</Text>
          <DarkButton label={`Go to module ${enr.currentModule + 1}`} onPress={() => router.replace({ pathname: '/lesson/[id]/[module]', params: { id: course.id, module: String(enr.currentModule) } })} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={{ paddingTop: insets.top + 8 }}>
        <TopBar title={moduleTitle(m.name)} sub={`${subtitle}${m.duration ? ` · ${m.duration}` : ''}`} onClose={leave} />
        <View style={styles.tabs} accessibilityRole="tablist">
          <Tab label="Lesson" on={tab === 'lesson'} onPress={() => setTab('lesson')} />
          <Tab label={qs.length ? `Test · ${qs.length}` : 'Finish'} on={tab === 'test'} onPress={() => setTab('test')} done={completed && (!qs.length || !!test?.passed)} />
        </View>
        <View style={styles.readTrack}>
          <Animated.View style={[styles.readFill, { backgroundColor: course.color }, tab === 'lesson' ? bar : { width: `${((enr?.completed.length ?? 0) / count) * 100}%` }]} />
        </View>
      </View>

      <View style={{ flex: 1 }}>
        <View style={[StyleSheet.absoluteFill, tab !== 'lesson' && styles.hidden]} pointerEvents={tab === 'lesson' ? 'auto' : 'none'}>
          <LessonBody html={m.description || course.long_description} accent={course.color} cta={qs.length ? 'Take the module test' : 'Finish this module'} onMessage={onMessage} />
        </View>
        {tab === 'test' ? (
          <ScrollView key={top} style={StyleSheet.absoluteFill} contentContainerStyle={{ padding: 18, paddingBottom: 140 + insets.bottom }}>
            <Animated.View entering={reduce ? FadeIn.duration(120) : FadeInDown.springify().dampingRatio(1)}>
              <TestIntro qs={qs.length} need={need} test={test} completed={completed} retaking={retaking} enrolled={!!enr} result={result} color={course.color} onRetake={retake} />
              {qs.map((q, qi) => (
                <QuestionCard
                  key={qi}
                  n={qi + 1}
                  q={q}
                  order={optionOrder(q.options.length, course.id, idx, qi)}
                  picked={picked[qi]}
                  review={completed}
                  saved={completed ? (enr?.answers?.[idx]?.[qi] ?? -1) : undefined}
                  onPick={(o) => {
                    if (completed || !enr) return;
                    tap('select');
                    setPicked((p) => {
                      const nx = p.slice();
                      nx[qi] = o;
                      return nx;
                    });
                  }}
                  accent={course.color}
                />
              ))}
              {!qs.length ? <Text style={styles.text}>This module has no questions. Finish it to open the next one.</Text> : null}
            </Animated.View>
          </ScrollView>
        ) : null}
      </View>

      {action ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
          <DarkButton label={action.label} onPress={action.onPress} disabled={action.disabled || busy} busy={busy} tone={action.tone} accent={course.color} />
        </View>
      ) : null}

      {note ? (
        <Animated.View
          entering={FadeInDown.springify().dampingRatio(1)}
          exiting={FadeOut.duration(180)}
          style={[styles.note, { bottom: insets.bottom + 92 }, note.tone === 'ok' && { backgroundColor: '#0E3B30' }, note.tone === 'bad' && { backgroundColor: '#4A1717' }]}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          <Icon name={note.tone === 'ok' ? 'checkCircle' : 'alert'} size={18} color={note.tone === 'ok' ? GOOD : note.tone === 'bad' ? BAD : '#FBBF24'} stroke={2} />
          <Text style={styles.noteText}>{note.text}</Text>
        </Animated.View>
      ) : null}

      {celebrate ? <Celebration course={course} onDone={leave} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------- parts

function TopBar({ title, sub, onClose }: { title: string; sub: string; onClose: () => void }) {
  return (
    <View style={styles.top}>
      <Pressable
        onPress={() => {
          tap('light');
          onClose();
        }}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Close lesson"
        style={({ pressed }) => [styles.close, pressed && { backgroundColor: 'rgba(255,255,255,0.16)' }]}
      >
        <Icon name="x" size={20} color={INK} stroke={2.2} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.topSub} numberOfLines={1}>
          {sub.toUpperCase()}
        </Text>
        <Text style={styles.topTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      </View>
    </View>
  );
}

function Tab({ label, on, onPress, done }: { label: string; on: boolean; onPress: () => void; done?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        if (!on) tap('select');
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[styles.tab, on && styles.tabOn]}
    >
      {done ? <Icon name="checkCircle" size={15} color={on ? palette.ink : GOOD} stroke={2.2} /> : null}
      <Text style={[styles.tabText, on && { color: palette.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** The note above the questions: what passing earns, or how the last attempt went (the viewer's module-test note). */
function TestIntro({ qs, need, test, completed, retaking, enrolled, result, color, onRetake }: {
  qs: number; need: number; test?: { score: number; total: number; passed: boolean }; completed: boolean; retaking: boolean;
  enrolled: boolean; result: TestResult | null; color: string; onRetake: () => void;
}) {
  if (!qs) return null;
  const scored = completed && test;
  return (
    <View style={styles.intro}>
      {scored ? (
        <Animated.View entering={result ? ZoomIn.springify().dampingRatio(1) : undefined}>
          <ProgressRing value={(test.score / test.total) * 100} size={64} stroke={5} color={test.passed ? GOOD : BAD} track="rgba(255,255,255,0.12)" label={`${test.score}/${test.total}`} textColor="#fff" />
        </Animated.View>
      ) : (
        <View style={[styles.introIcon, { backgroundColor: tint(color, 0.22) }]}>
          <Icon name={retaking ? 'refresh' : 'bolt'} size={24} color="#fff" stroke={2} />
        </View>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        {scored ? (
          <>
            <Text style={styles.introTitle}>{test.passed ? 'Module test passed' : 'Module test not passed'}</Text>
            <Text style={styles.introText}>
              {test.passed ? 'You earned +10 EP for this module.' : `You need ${need}/${test.total} to earn +10 EP. You can still go on and retake it any time.`}
            </Text>
            {!test.passed ? (
              <Pressable onPress={onRetake} accessibilityRole="button" style={({ pressed }) => [styles.retake, pressed && { opacity: 0.7 }]}>
                <Icon name="refresh" size={15} color="#fff" stroke={2.2} />
                <Text style={styles.retakeText}>Retake test</Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.introTitle}>{retaking ? 'Retaking the test' : 'Module test'}</Text>
            <Text style={styles.introText}>
              {!enrolled
                ? 'Start the course to answer the questions.'
                : `Answer all ${qs} questions to finish this module. Get at least ${need} right to earn +10 EP.`}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

function QuestionCard({ n, q, order, picked, review, saved, onPick, accent }: {
  n: number; q: { question: string; options: string[]; correct: number; explanation?: string }; order: number[];
  picked?: number; review: boolean; saved?: number; onPick: (o: number) => void; accent: string;
}) {
  const mine = review ? saved : picked;
  return (
    <View style={styles.q}>
      <Text style={styles.qNum}>QUESTION {n}</Text>
      <Text style={styles.qText}>{q.question}</Text>
      <View style={{ gap: 8, marginTop: 14 }} accessibilityRole="radiogroup">
        {order.map((o) => {
          const sel = mine === o;
          const right = review && o === q.correct;
          const wrong = review && sel && o !== q.correct;
          return (
            <Pressable
              key={o}
              onPress={() => onPick(o)}
              disabled={review}
              accessibilityRole="radio"
              accessibilityState={{ checked: sel, disabled: review }}
              accessibilityLabel={`${q.options[o]}${right ? ', correct answer' : wrong ? ', your answer, wrong' : ''}`}
              style={({ pressed }) => [
                styles.opt,
                sel && !review && { borderColor: accent, backgroundColor: tint(accent, 0.16) },
                right && { borderColor: GOOD, backgroundColor: 'rgba(52, 211, 153, 0.12)' },
                wrong && { borderColor: BAD, backgroundColor: 'rgba(248, 113, 113, 0.12)' },
                pressed && !review && { transform: [{ scale: 0.985 }] },
              ]}
            >
              <View style={[styles.radio, sel && !review && { borderColor: accent }, right && { borderColor: GOOD, backgroundColor: GOOD }, wrong && { borderColor: BAD, backgroundColor: BAD }]}>
                {right ? <Icon name="check" size={12} color={LESSON_BG} stroke={3} /> : wrong ? <Icon name="x" size={12} color={LESSON_BG} stroke={3} /> : sel ? <View style={[styles.dot, { backgroundColor: accent }]} /> : null}
              </View>
              <Text style={styles.optText}>{q.options[o]}</Text>
            </Pressable>
          );
        })}
      </View>
      {review ? (
        <Text style={[styles.verdict, { color: !(saved !== undefined && saved >= 0) ? INK_SOFT : saved === q.correct ? GOOD : BAD }]}>
          {!(saved !== undefined && saved >= 0)
            ? `Correct answer: ${q.options[q.correct]}`
            : saved === q.correct
              ? 'Correct!'
              : `Incorrect. The correct answer was: ${q.options[q.correct]}`}
        </Text>
      ) : null}
      {review && q.explanation ? <Text style={styles.explain}>{q.explanation}</Text> : null}
    </View>
  );
}

function DarkButton({ label, onPress, disabled, busy, tone = 'primary', accent = palette.blue }: {
  label: string; onPress: () => void; disabled?: boolean; busy?: boolean; tone?: 'primary' | 'success' | 'quiet'; accent?: string;
}) {
  const bg = tone === 'success' ? '#10B981' : tone === 'quiet' ? 'rgba(255,255,255,0.08)' : accent;
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg }, disabled && !busy && { opacity: 0.45 }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      {busy ? <ActivityIndicator color="#fff" size="small" /> : null}
      <Text style={styles.btnText}>{label}</Text>
      {!busy && tone === 'primary' ? <Icon name="arrowRight" size={18} color="#fff" stroke={2.2} /> : null}
    </Pressable>
  );
}

/** Finishing a course: a calm, full-screen moment (the website showed a congratulations note). */
function Celebration({ course, onDone }: { course: Course; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Animated.View entering={FadeIn.duration(220)} style={[StyleSheet.absoluteFill, styles.cele, { paddingBottom: insets.bottom + 24 }]}>
      <Animated.View entering={ZoomIn.delay(80).springify().dampingRatio(0.8)} style={styles.trophy}>
        <Icon name="trophy" size={44} color="#fff" stroke={1.8} />
      </Animated.View>
      <Animated.Text entering={FadeInDown.delay(160).springify().dampingRatio(1)} style={styles.celeTitle}>
        Course complete
      </Animated.Text>
      <Animated.Text entering={FadeInDown.delay(220).springify().dampingRatio(1)} style={styles.celeText}>
        Congratulations! You completed {course.name}. Keep up the great work.
      </Animated.Text>
      <Animated.View entering={FadeInDown.delay(280).springify().dampingRatio(1)} style={{ alignSelf: 'stretch', marginTop: 'auto' }}>
        <DarkButton label="Back to the course" onPress={onDone} tone="success" />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LESSON_BG },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32 },
  hidden: { opacity: 0 },
  text: { fontFamily: font.text, fontSize: 15.5, lineHeight: 23, color: INK_SOFT },
  h2: { fontFamily: font.display, fontSize: 26, lineHeight: 31, color: INK, textAlign: 'center' },
  lockBadge: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: CARD, borderWidth: 1, borderColor: LINE },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 48 },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  topSub: { fontFamily: font.textBold, fontSize: 11, letterSpacing: 1.2, color: INK_SOFT },
  topTitle: { fontFamily: font.display, fontSize: 19, lineHeight: 24, color: INK, marginTop: 1 },
  tabs: { flexDirection: 'row', gap: 6, marginHorizontal: 16, marginTop: 12, padding: 4, borderRadius: 14, backgroundColor: CARD },
  tab: { flex: 1, height: 38, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tabOn: { backgroundColor: '#fff' },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: INK_SOFT },
  readTrack: { height: 3, backgroundColor: 'rgba(255,255,255,0.08)', marginTop: 12 },
  readFill: { height: 3 },
  intro: { flexDirection: 'row', gap: 14, alignItems: 'center', padding: 16, borderRadius: 20, backgroundColor: CARD, borderWidth: 1, borderColor: LINE, marginBottom: 14 },
  introIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  introTitle: { fontFamily: font.display, fontSize: 19, lineHeight: 24, color: INK },
  introText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: INK_SOFT },
  retake: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 12, height: 32, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)' },
  retakeText: { fontFamily: font.textBold, fontSize: 13, color: '#fff' },
  q: { padding: 18, borderRadius: 20, backgroundColor: CARD, borderWidth: 1, borderColor: LINE, marginBottom: 12 },
  qNum: { fontFamily: font.textBold, fontSize: 11, letterSpacing: 1.2, color: INK_SOFT },
  qText: { fontFamily: font.textSemi, fontSize: 17, lineHeight: 24, color: INK, marginTop: 6 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1.5, borderColor: LINE, backgroundColor: 'rgba(255,255,255,0.02)' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  optText: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, lineHeight: 21, color: INK },
  verdict: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, marginTop: 12 },
  explain: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: INK_SOFT, marginTop: 6 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, backgroundColor: 'rgba(11, 22, 38, 0.96)', borderTopWidth: 1, borderTopColor: LINE, gap: 8 },
  hint: { fontFamily: font.textSemi, fontSize: 13, color: '#FBBF24', textAlign: 'center' },
  btn: { height: 54, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  note: {
    position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16,
    backgroundColor: '#3A2E0B', boxShadow: '0px 12px 32px -12px rgba(0,0,0,0.6)',
  },
  noteText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: '#fff' },
  cele: { backgroundColor: LESSON_BG, alignItems: 'center', justifyContent: 'center', padding: 28, paddingTop: 120 },
  trophy: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#10B981', boxShadow: '0px 0px 60px rgba(16, 185, 129, 0.45)' },
  celeTitle: { fontFamily: font.display, fontSize: 34, lineHeight: 40, color: INK, marginTop: 28, textAlign: 'center' },
  celeText: { fontFamily: font.text, fontSize: 16, lineHeight: 24, color: INK_SOFT, marginTop: 10, textAlign: 'center' },
});
