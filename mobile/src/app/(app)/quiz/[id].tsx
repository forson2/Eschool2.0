import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, tap } from '@/components/auth/Buttons';
import { CourseGlyph, ProgressRing, tint } from '@/components/courses/parts';
import { PillButton } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { font, palette, statusBar, type } from '@/constants/theme';
import {
  cloneState, dailyDone, finishCourseQuiz, finishDaily, quizLock, quizStreak, save, shuffled, startCourseQuiz,
  type DailyQuiz, type Question, type SavedState,
} from '@/lib/courses';
import { useSession } from '@/lib/session';
import { useCourse, useDailyQuiz } from '@/lib/use-courses';
import { popIn } from '@/components/motion';
import { fgc } from '@/lib/appearance';

const AMBER = '#F59E0B';

/** /quiz/daily is the Daily Quiz Test; /quiz/<course id> is that course's quiz. */
export default function QuizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return String(id) === 'daily' ? <DailyLoader /> : <CourseLoader id={String(id)} />;
}

function CourseLoader({ id }: { id: string }) {
  const { course, state, error, reload } = useCourse(id);
  if (!course || !state) return <Loading error={error} onRetry={reload} />;
  const qs = course.quiz_questions;
  const enr = state.enrollments.find((e) => e.courseId === course.id);
  const lock = quizLock(enr, qs);
  if (!qs.length) return <Message icon="xCircle" title="This quiz is not available yet." text="It will show up here when it’s ready." />;
  if (lock.locked) {
    return (
      <Message
        icon="lock"
        title="Finished today · back tomorrow"
        text={`You ${lock.passed ? 'passed' : 'didn’t pass'} ${course.name} Quiz today${enr?.quizScoreTotal ? ` (${enr.quizScore}/${enr.quizScoreTotal})` : ''}. Come back tomorrow to retake it.`}
      />
    );
  }
  return (
    <Quiz
      key={course.id}
      title={`${course.subject} quiz`}
      sub={`${course.grade ? `${course.grade} · ` : ''}${qs.length} questions`}
      questions={qs}
      color={course.color}
      glyph={{ icon: course.icon, color: course.color }}
      initial={state}
      onStart={(d) => startCourseQuiz(d, course, qs)}
      onFinish={(d, _q, _a, score) => {
        startCourseQuiz(d, course, qs);   // in case the start wasn't saved yet (it changes nothing otherwise)
        finishCourseQuiz(d, course, qs, score);
        return null;
      }}
      passMark={Math.ceil(qs.length * 0.6)}
    />
  );
}

function DailyLoader() {
  const { quiz, state, error, reload } = useDailyQuiz();
  const { api } = useSession();
  if (!quiz || !state) return <Loading error={error} onRetry={reload} />;
  const done = dailyDone(state, quiz);
  const streak = quizStreak(state);
  if (done) {
    return (
      <Message
        icon="flame"
        tone={AMBER}
        title="Done today · streak counted"
        text={`You already finished today’s Daily Quiz (${done.score}/${done.total}, ${done.passed ? 'passed' : 'not passed'}). Come back tomorrow to keep your streak going. Your streak: ${streak.current} day${streak.current === 1 ? '' : 's'}.`}
      />
    );
  }
  if (!quiz.questions.length) return <Message icon="clock" title="The Daily Quiz is not available yet." text="Pick your country in Settings to get your courses and your Daily Quiz." />;
  const title = quiz.planned && quiz.title && quiz.title !== 'Daily Quiz' ? quiz.title : 'Daily Quiz Test';
  return (
    <Quiz
      key={quiz.day}
      title={title}
      sub={`Today · ${quiz.questions.length} questions · keeps your streak`}
      questions={quiz.questions}
      color={AMBER}
      daily={quiz}
      initial={state}
      onFinish={async (d, qs, answered, score) => {
        let server: { score: number; total: number; passed: boolean } | null = null;
        if (quiz.planned) {
          // Eschool marks a planned quiz itself; its score is the one that counts
          try {
            const r = await api.old<{ success: boolean; score: number; total: number; passed: boolean }>('/api/daily-quiz/submit', {
              method: 'POST', body: { answers: qs.map((q, i) => (answered[i] !== undefined ? q.options[answered[i]] : '')) },
            });
            if (r?.success) server = r;
          } catch {
            // the result worked out here stays
          }
        }
        // the server's questions are in their own order; the attempt's order is used to mark here
        finishDaily(d, qs, answered, score, quiz.pass_pct, quiz.planned, server);
        return quizStreak(d).current;
      }}
      passMark={quiz.planned ? Math.ceil((quiz.questions.length * (quiz.pass_pct || 60)) / 100) : Math.ceil(quiz.questions.length * 0.6)}
    />
  );
}

// ---------------------------------------------------------------------------------------------- the quiz

type Props = {
  title: string; sub: string; questions: Question[]; color: string; glyph?: { icon: string; color: string }; daily?: DailyQuiz;
  /** the saved data when the quiz opened; the quiz keeps its own copy from then on, so finishing it doesn't
   * turn the screen into "done today" before the results are shown */
  initial: SavedState; passMark: number;
  onStart?: (draft: SavedState) => boolean;
  /** saves the finished attempt into the draft; gives the quiz streak for the Daily Quiz */
  onFinish: (draft: SavedState, questions: Question[], answered: number[], score: number) => number | null | Promise<number | null>;
};

function Quiz({ title, sub, questions, color, glyph, daily, initial, passMark, onStart, onFinish }: Props) {
  const [state, setState] = useState(initial);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { api } = useSession();
  const [qs] = useState(() => questions.map(shuffled));   // a new order on every attempt, as on the website
  const [cur, setCur] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [answered, setAnswered] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [phase, setPhase] = useState<'question' | 'saving' | 'results'>('question');
  const [streak, setStreak] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);

  // starting a course quiz clears yesterday's result and starts the course if needed (saved straight away)
  useEffect(() => {
    if (!onStart) return;
    const draft = cloneState(state);
    if (onStart(draft)) save(api, draft).then(() => setState(draft)).catch(() => {});
    // once, when the quiz opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2600);
    return () => clearTimeout(t);
  }, [note]);

  const q = qs[cur];
  const isAnswered = answered[cur] !== undefined;
  const last = cur === qs.length - 1;

  const finalize = async (all: number[], finalScore: number) => {
    setPhase('saving');
    const draft = cloneState(state);
    try {
      const s = await onFinish(draft, qs, all, finalScore);
      await save(api, draft);
      setState(draft);
      setStreak(s);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
    setPhase('question');
  };

  const submit = () => {
    if (choice === null) {
      tap('error');
      setNote('Choose an answer first.');
      return;
    }
    const right = choice === q.correct;
    tap(right ? 'success' : 'error');
    const all = answered.slice();
    all[cur] = choice;
    const s = score + (right ? 1 : 0);
    setAnswered(all);
    setScore(s);
    // the attempt is saved the moment the last question is answered, so closing now doesn't lose it
    if (last) void finalize(all, s);
  };

  const next = () => {
    tap('light');
    if (last) setPhase('results');
    else {
      setCur(cur + 1);
      setChoice(null);
    }
  };

  if (phase === 'results') {
    const passed = score >= passMark;
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <StatusBar style={statusBar} />
        <View style={styles.results}>
          <Animated.View entering={reduce ? FadeIn : popIn()}>
            <ProgressRing value={(score / qs.length) * 100} size={150} stroke={10} color={passed ? palette.teal : palette.danger} track={palette.line} label={`${score}/${qs.length}`} />
          </Animated.View>
          <Animated.Text entering={FadeInDown.delay(120).springify().dampingRatio(1)} style={styles.resTitle}>
            {passed ? 'Congratulations! You passed!' : 'Quiz finished.'}
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(180).springify().dampingRatio(1)} style={styles.resText}>
            {passed ? `You needed ${passMark} correct to pass. Nice work.` : `You needed ${passMark} correct to pass.`} You can take this quiz again tomorrow.
          </Animated.Text>
          {daily && streak !== null ? (
            <Animated.View entering={FadeInDown.delay(240).springify().dampingRatio(1)} style={styles.streak}>
              <Icon name="flame" size={22} color={AMBER} stroke={2} />
              <Text style={styles.streakText}>
                Quiz streak: {streak} day{streak === 1 ? '' : 's'}
              </Text>
            </Animated.View>
          ) : null}
          {daily?.planned && daily.career ? (
            <Text style={[styles.resText, { marginTop: 12 }]}>
              {daily.career.emoji ? `${daily.career.emoji} ` : ''}
              <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{daily.career.name}</Text>
              {daily.career.note ? `: ${daily.career.note}` : ''}
            </Text>
          ) : null}
          {saveError ? <Text style={[styles.resText, { color: palette.danger, marginTop: 12 }]}>Your result couldn’t be saved. Check your connection.</Text> : null}
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          <PrimaryButton title="Close" onPress={() => router.back()} style={passed ? { backgroundColor: palette.teal } : { backgroundColor: palette.ink }} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <StatusBar style={statusBar} />
      <View style={styles.top}>
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close quiz"
          style={({ pressed }) => [styles.close, pressed && { backgroundColor: palette.blueSoft }]}
        >
          <Icon name="x" size={20} color={palette.ink} stroke={2.2} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[type.overline, { color }]} numberOfLines={1}>
            {sub}
          </Text>
          <Text style={styles.topTitle} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {glyph ? <CourseGlyph icon={glyph.icon} color={glyph.color} size={40} /> : <View style={[styles.flame, { backgroundColor: tint(AMBER, 0.15) }]}><Icon name="flame" size={22} color={AMBER} stroke={2} /></View>}
      </View>

      <View style={styles.segs} accessible accessibilityLabel={`Question ${cur + 1} of ${qs.length}`}>
        {qs.map((_, i) => (
          <View
            key={i}
            style={[
              styles.seg,
              i < cur || (i === cur && isAnswered)
                ? { backgroundColor: answered[i] === qs[i].correct ? palette.teal : palette.danger }
                : i === cur ? { backgroundColor: color } : null,
            ]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 140 + insets.bottom }}>
        <Animated.View key={cur} entering={reduce ? FadeIn.duration(150) : FadeInRight.springify().dampingRatio(1)}>
          <Text style={styles.count}>
            QUESTION {cur + 1} OF {qs.length}
          </Text>
          <Text style={styles.question}>{q.question}</Text>
          <View style={{ gap: 10, marginTop: 20 }} accessibilityRole="radiogroup">
            {q.options.map((opt, i) => {
              const sel = (isAnswered ? answered[cur] : choice) === i;
              const right = isAnswered && i === q.correct;
              const wrong = isAnswered && sel && i !== q.correct;
              return (
                <Pressable
                  key={i}
                  disabled={isAnswered}
                  onPress={() => {
                    tap('select');
                    setChoice(i);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: sel, disabled: isAnswered }}
                  accessibilityLabel={`${opt}${right ? ', correct answer' : wrong ? ', your answer, wrong' : ''}`}
                  style={({ pressed }) => [
                    styles.opt,
                    sel && !isAnswered && { borderColor: color, backgroundColor: tint(color, 0.08) },
                    right && { borderColor: palette.teal, backgroundColor: palette.tealSoft },
                    wrong && { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
                    pressed && !isAnswered && { transform: [{ scale: 0.985 }] },
                  ]}
                >
                  <View style={[styles.letter, sel && !isAnswered && { backgroundColor: color, borderColor: color }, right && { backgroundColor: palette.teal, borderColor: palette.teal }, wrong && { backgroundColor: palette.danger, borderColor: palette.danger }]}>
                    {right ? (
                      <Icon name="check" size={14} color="#fff" stroke={3} />
                    ) : wrong ? (
                      <Icon name="x" size={14} color="#fff" stroke={3} />
                    ) : (
                      <Text style={[styles.letterText, sel && { color: fgc('#fff') }]}>{String.fromCharCode(65 + i)}</Text>
                    )}
                  </View>
                  <Text style={styles.optText}>{opt}</Text>
                </Pressable>
              );
            })}
          </View>
          {isAnswered ? (
            <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={[styles.feedback, { backgroundColor: answered[cur] === q.correct ? palette.tealSoft : palette.dangerSoft }]}>
              <Text style={[styles.fbTitle, { color: answered[cur] === q.correct ? '#0B7A6E' : palette.danger }]}>
                {answered[cur] === q.correct ? 'Correct!' : `Not quite. The answer is: ${q.options[q.correct]}`}
              </Text>
              {q.explanation ? <Text style={styles.fbText}>{q.explanation}</Text> : null}
            </Animated.View>
          ) : null}
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <PrimaryButton
          title={!isAnswered ? 'Submit answer' : last ? 'See results' : 'Next question'}
          onPress={!isAnswered ? submit : next}
          busy={phase === 'saving'}
          busyTitle="Saving…"
          style={{ backgroundColor: daily ? palette.ink : color }}
        />
      </View>

      {note ? (
        <Animated.View entering={FadeIn.duration(150)} style={[styles.toast, { bottom: insets.bottom + 92 }]} accessibilityRole="alert">
          <Text style={styles.toastText}>{note}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------- simple states

function Loading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <StatusBar style={statusBar} />
      <CloseOnly />
      {error ? (
        <View style={styles.center}>
          <Text style={styles.resText}>{error}</Text>
          <PillButton label="Try again" tone="soft" onPress={onRetry} />
        </View>
      ) : (
        <ActivityIndicator color={palette.blue} style={{ marginTop: 80 }} />
      )}
    </View>
  );
}

function Message({ icon, title, text, tone = palette.inkSoft }: { icon: 'lock' | 'flame' | 'xCircle' | 'clock'; title: string; text: string; tone?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
      <StatusBar style={statusBar} />
      <CloseOnly />
      <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={styles.center}>
        <View style={[styles.msgIcon, { backgroundColor: tint(tone.startsWith('#') ? tone : '#3A4560', 0.12) }]}>
          <Icon name={icon} size={32} color={tone} stroke={1.9} />
        </View>
        <Text style={styles.resTitle}>{title}</Text>
        <Text style={styles.resText}>{text}</Text>
      </Animated.View>
      <View style={{ paddingHorizontal: 20 }}>
        <PrimaryButton title="Close" onPress={() => router.back()} style={{ backgroundColor: palette.ink }} />
      </View>
    </View>
  );
}

function CloseOnly() {
  return (
    <View style={styles.top}>
      <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
        <Icon name="x" size={20} color={palette.ink} stroke={2.2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, minHeight: 48 },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  topTitle: { fontFamily: font.display, fontSize: 19, lineHeight: 24, color: palette.ink, marginTop: 1 },
  flame: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  segs: { flexDirection: 'row', gap: 4, paddingHorizontal: 20, marginTop: 16 },
  seg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: palette.line },
  count: { ...type.overline },
  question: { fontFamily: font.display, fontSize: 25, lineHeight: 32, letterSpacing: -0.3, color: palette.ink, marginTop: 8 },
  opt: {
    flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 58, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16,
    borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface,
  },
  letter: { width: 30, height: 30, borderRadius: 10, borderWidth: 1.5, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  letterText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  optText: { flex: 1, fontFamily: font.textMedium, fontSize: 16, lineHeight: 22, color: palette.ink },
  feedback: { marginTop: 16, padding: 16, borderRadius: 16, gap: 6 },
  fbTitle: { fontFamily: font.textBold, fontSize: 15, lineHeight: 21 },
  fbText: { fontFamily: font.text, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, backgroundColor: 'rgba(247, 245, 240, 0.96)', borderTopWidth: 1, borderTopColor: palette.line },
  toast: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 16, height: 42, borderRadius: 21, justifyContent: 'center', backgroundColor: palette.ink },
  toastText: { fontFamily: font.textSemi, fontSize: 14, color: '#fff' },
  results: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  resTitle: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: palette.ink, textAlign: 'center', marginTop: 24 },
  resText: { fontFamily: font.text, fontSize: 15.5, lineHeight: 23, color: palette.inkSoft, textAlign: 'center', marginTop: 8 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20, paddingHorizontal: 16, height: 44, borderRadius: 22, backgroundColor: '#FEF3D9' },
  streakText: { fontFamily: font.textBold, fontSize: 15, color: '#8A5300' },
  msgIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
});
