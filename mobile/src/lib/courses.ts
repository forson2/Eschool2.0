/**
 * Courses: the old courses page's rules (templates/Learner/courses.html), so the app and the website agree.
 *
 * Progress lives where the website keeps it, in the person's saved browser data (/api/storage):
 *   myCoursesData_<email>     the courses started, modules done, test results, answers
 *   moduleStreakData_<email>  days in a row finishing a module
 *   quizStreakData_<email>    days in a row finishing a quiz (read here for the EP streak bonus)
 *   recentActivity_<email>    the dashboard's "Recent activity" (started / completed a course)
 * After every change the app sends what was finished to /api/ep/sync, like the page did; the server
 * decides the EP (+10 for a module whose test was passed, +200 for a course, streak bonuses).
 */
import type { EschoolApi } from '@eschool/shared';

import { nairobiDateKey } from '@/lib/learner';

// ---------------------------------------------------------------- course data (GET /api/v1/courses)

export type ModuleSummary = { name: string; type: string; duration: string; questions: number };
export type CourseStats = { lessons: number; exercises: number; quizzes: number; duration?: string; learners?: number; projects?: number };
export type CourseSummary = {
  id: string; name: string; code: string; level: string; grade: string; subject: string; words: string;
  category: string; icon: string; icon_style: string; color: string; description: string;
  popular: boolean; new: boolean; rating: number | null; stats: CourseStats; has_quiz: boolean; quiz_count: number;
  modules: ModuleSummary[];
};
export type CourseList = { country: string; country_name: string; ready: boolean; coming: boolean; grade: string; courses: CourseSummary[] };

export type Question = { question: string; options: string[]; correct: number; explanation?: string };
export type Module = { name: string; type?: string; duration?: string; exercises?: string | number; description?: string; mcQuestions?: Question[] };
export type Course = Omit<CourseSummary, 'modules'> & { long_description: string; modules: Module[]; quiz_questions: Question[] };

export const getCourses = (api: EschoolApi) => api.old<CourseList>('/api/v1/courses');
export const getCourse = (api: EschoolApi, id: string) => api.old<Course>(`/api/v1/courses/${encodeURIComponent(id)}`);

// ---------------------------------------------------------------- saved progress

export type ModuleTest = { score: number; total: number; passed: boolean; date: string; attempts: number };
export type Enrollment = {
  courseId: string;
  progress: number;
  completed: number[];
  currentModule: number;
  exercisesCompleted: number;
  quizzesPassed: number;
  quizCompleted: boolean;
  quizFinished: boolean;
  quizPassed: boolean;
  quizScore: number | null;
  quizScoreTotal: number | null;
  quizFinishedDate: string | null;
  finished: boolean;
  moduleTests?: Record<string, ModuleTest>;
  answers?: Record<string, number[]>;
  [other: string]: unknown;   // anything else the website saved is kept as it is
};

export type Items = Record<string, string | null>;
type Countable = { id: string; modules: unknown[] };

function read<T>(items: Items, key: string, fallback: T): T {
  try {
    const v = JSON.parse(items[key] ?? 'null');
    return v == null ? fallback : (v as T);
  } catch {
    return fallback;
  }
}

export const keys = (email: string) => ({
  courses: `myCoursesData_${email}`,
  moduleStreak: `moduleStreakData_${email}`,
  quizStreak: `quizStreakData_${email}`,
  activity: `recentActivity_${email}`,
  quizHistory: `quizHistory_${email}`,
  dailyHistory: `dailyQuizHistory_${email}`,
  daily: `dailyQuizData_${email}`,
});

/** clampModuleIndex() */
export function clampModule(moduleCount: number, idx: unknown): number {
  if (!moduleCount) return 0;
  if (typeof idx !== 'number' || Number.isNaN(idx)) return 0;
  return Math.min(Math.max(idx, 0), moduleCount - 1);
}

/** loadMyCoursesFromStorage(): saved enrollments, cleaned the same way (stray module numbers dropped, progress recounted). */
export function loadEnrollments(items: Items, email: string, catalog: Countable[]): Enrollment[] {
  const list = read<unknown>(items, keys(email).courses, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
    .map((enr) => {
      const course = catalog.find((c) => c.id === enr.courseId);
      const total = course ? course.modules.length : 0;
      const completed = ((Array.isArray(enr.completed) ? enr.completed : []) as unknown[]).filter(
        (i): i is number => !!course && typeof i === 'number' && i >= 0 && i < total,
      );
      return {
        ...enr,
        courseId: String(enr.courseId),
        completed,
        currentModule: clampModule(total, (enr.currentModule as number) || 0),
        progress: total ? Math.round((completed.length / total) * 100) : Number(enr.progress) || 0,
        exercisesCompleted: Number(enr.exercisesCompleted) || 0,
        quizzesPassed: Number(enr.quizzesPassed) || 0,
        quizCompleted: Boolean(enr.quizCompleted),
        quizFinished: enr.quizFinished !== undefined ? Boolean(enr.quizFinished) : Boolean(enr.quizCompleted),
        quizPassed: enr.quizPassed !== undefined ? Boolean(enr.quizPassed) : Boolean(enr.quizCompleted),
        quizScore: typeof enr.quizScore === 'number' ? enr.quizScore : null,
        quizScoreTotal: typeof enr.quizScoreTotal === 'number' ? enr.quizScoreTotal : null,
        quizFinishedDate: enr.quizFinishedDate !== undefined ? (enr.quizFinishedDate as string | null) : null,
        finished: Boolean(enr.finished),
      } as Enrollment;
    });
}

/** createEnrollment() */
export function newEnrollment(courseId: string): Enrollment {
  return {
    courseId, progress: 0, completed: [], currentModule: 0, exercisesCompleted: 0, quizzesPassed: 0,
    quizCompleted: false, quizFinished: false, quizPassed: false, quizScore: null, quizScoreTotal: null,
    quizFinishedDate: null, finished: false,
  };
}

/** isCourseCompleted() */
export const isCompleted = (enr: Enrollment | undefined, moduleCount: number) => !!enr && moduleCount > 0 && enr.completed.length === moduleCount;

/** A module is open if it's the current one, done, or not past the learner's current module (renderModuleList). */
export const isLocked = (enr: Enrollment | undefined, idx: number) => !enr || (!enr.completed.includes(idx) && enr.currentModule < idx);

/** The module title without a plain leading "1. " (the step number shows it); section numbers like "1.1.1" stay. */
export const moduleTitle = (name: string) => String(name).replace(/^\s*\d+[.)]\s+/, '');

// ---------------------------------------------------------------- module tests

export const MODULE_PASS_RATE = 0.6;
export const passMark = (total: number) => Math.ceil(total * MODULE_PASS_RATE);

/** recordModuleTest(): keeps the best result; true the first time the test is passed. */
function recordTest(enr: Enrollment, idx: number, score: number, total: number): boolean {
  enr.moduleTests = enr.moduleTests && typeof enr.moduleTests === 'object' ? enr.moduleTests : {};
  const prev = enr.moduleTests[idx];
  const passed = total > 0 && score >= passMark(total);
  const firstPass = passed && !(prev && prev.passed);
  if (!prev || score > prev.score || firstPass) {
    enr.moduleTests[idx] = { score, total, passed: passed || !!(prev && prev.passed), date: nairobiDateKey(), attempts: ((prev && prev.attempts) || 0) + 1 };
  } else {
    prev.attempts = (prev.attempts || 1) + 1;
  }
  return firstPass;
}

export type TestResult = { correct: number; total: number; passed: boolean; firstPass: boolean; allCorrect: boolean };

/**
 * submitMCAnswers(): every question answered (option numbers as in the course data). The module counts as
 * done whatever the score and the next one opens; only correct answers are added to the exercise count.
 */
export function submitModule(state: SavedState, course: Course, idx: number, answers: number[]): TestResult {
  const enr = state.enrollments.find((e) => e.courseId === course.id)!;
  const qs = course.modules[idx].mcQuestions ?? [];
  const correct = qs.reduce((n, q, i) => n + (answers[i] === q.correct ? 1 : 0), 0);
  enr.answers = { ...(enr.answers ?? {}), [idx]: answers.slice() };
  const firstPass = recordTest(enr, idx, correct, qs.length);
  if (!enr.completed.includes(idx)) {
    enr.completed.push(idx);
    enr.exercisesCompleted += correct;
    recordModuleStreak(state);
  }
  if (idx < course.modules.length - 1) enr.currentModule = idx + 1;
  enr.progress = Math.round((enr.completed.length / course.modules.length) * 100);
  return { correct, total: qs.length, passed: correct >= passMark(qs.length), firstPass, allCorrect: correct === qs.length };
}

/** completeExercise(): a module without a test is done when the learner moves on. */
export function completeModule(state: SavedState, course: Course, idx: number) {
  const enr = state.enrollments.find((e) => e.courseId === course.id)!;
  if (!enr.completed.includes(idx)) {
    enr.completed.push(idx);
    enr.exercisesCompleted += (course.modules[idx].mcQuestions ?? []).length;
    recordModuleStreak(state);
  }
  if (idx < course.modules.length - 1) enr.currentModule = idx + 1;
  enr.progress = Math.round((enr.completed.length / course.modules.length) * 100);
}

/** finishCourse(): once only, on the last module. */
export function finishCourse(state: SavedState, course: Course, idx: number): boolean {
  const enr = state.enrollments.find((e) => e.courseId === course.id);
  if (!enr || enr.finished) return false;
  enr.finished = true;
  if (!enr.completed.includes(idx)) {
    enr.completed.push(idx);
    enr.exercisesCompleted += (course.modules[idx].mcQuestions ?? []).length;
    recordModuleStreak(state);
  }
  enr.progress = 100;
  logActivity(state, 'complete', course.name);
  return true;
}

// ---------------------------------------------------------------- answer order

function hashString(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function seededRandom(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** seededOrder(): the order a module test's answers are shown in, the same as on the website. */
export function optionOrder(n: number, courseId: string, moduleIdx: number, questionIdx: number): number[] {
  const rand = seededRandom(hashString(`${courseId}|${moduleIdx}|${questionIdx}`));
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- streaks, activity, EP

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

type Streak = { currentStreak?: number; bestStreak?: number; lastModuleDate?: string | null; lastCompletedDate?: string | null };

/** reconcileModuleStreak() */
export function moduleStreakNow(state: SavedState): Streak {
  const d = { currentStreak: 0, bestStreak: 0, lastModuleDate: null, ...state.moduleStreak };
  if (d.lastModuleDate && daysBetween(d.lastModuleDate, nairobiDateKey()) > 1 && (d.currentStreak || 0) !== 0) {
    d.bestStreak = Math.max(d.bestStreak || 0, d.currentStreak || 0);
    d.currentStreak = 0;
    state.moduleStreak = d;
    state.changed.add('moduleStreak');
  }
  return d;
}

/** recordModuleCompletionForStreak() */
function recordModuleStreak(state: SavedState) {
  const d = moduleStreakNow(state);
  d.currentStreak = (d.currentStreak || 0) + 1;
  d.bestStreak = Math.max(d.bestStreak || 0, d.currentStreak);
  d.lastModuleDate = nairobiDateKey();
  state.moduleStreak = d;
  state.changed.add('moduleStreak');
}

/** reconcileQuizStreak() (only read here: quizzes come in the next part) */
export function quizStreakNow(state: SavedState): number {
  const d = state.quizStreak;
  if (!d?.lastCompletedDate) return d?.currentStreak || 0;
  return daysBetween(d.lastCompletedDate, nairobiDateKey()) > 1 ? 0 : d.currentStreak || 0;
}

/** logActivity(): newest first, 20 kept. */
export function logActivity(state: SavedState, type: string, courseName: string, extra = '') {
  state.activity = [{ type, courseName, extra, timestamp: Date.now() }, ...state.activity].slice(0, 20);
  state.changed.add('activity');
}

/** buildEPPayload() */
export function epPayload(state: SavedState, items: Items) {
  const k = keys(state.email);
  const courses = state.enrollments.filter((e) => e && e.courseId).map((e) => ({
    id: e.courseId,
    completed: (e.completed || []).filter((i) => Number.isInteger(i) && i >= 0),
    finished: !!e.finished || (e.progress || 0) >= 100,
    tests: Object.fromEntries(Object.entries(e.moduleTests ?? {})
      .filter(([, t]) => t && Number.isInteger(t.score) && Number.isInteger(t.total))
      .map(([i, t]) => [i, { score: t.score, total: t.total }])),
  }));
  const quizDays: Record<string, number> = {};
  for (const h of read<Record<string, unknown>[]>(items, k.quizHistory, [])) {
    if (h && h.passed && h.courseId && Number(h.timestamp)) {
      const key = `${h.courseId}|${nairobiDateKey(new Date(Number(h.timestamp)))}`;
      const pct = typeof h.percentage === 'number' ? Math.round(h.percentage)
        : Number(h.total) > 0 ? Math.round((Number(h.score) / Number(h.total)) * 100) : null;
      quizDays[key] = Math.max(quizDays[key] ?? -1, pct ?? -1);
    }
  }
  const quizzes = Object.keys(quizDays).map((key) => {
    const [course, day] = key.split('|');
    return quizDays[key] >= 0 ? { course, day, pct: quizDays[key] } : { course, day };
  });
  const dailyDays: Record<string, number> = {};
  for (const h of [...read<Record<string, unknown>[]>(items, k.dailyHistory, []), read<Record<string, unknown> | null>(items, k.daily, null)]) {
    if (h && h.passed && h.date) {
      const pct = Number(h.total) > 0 ? Math.min(100, Math.round((Number(h.score) / Number(h.total)) * 100)) : null;
      dailyDays[String(h.date)] = Math.max(dailyDays[String(h.date)] ?? -1, pct ?? -1);
    }
  }
  const daily = Object.keys(dailyDays).map((day) => (dailyDays[day] >= 0 ? { day, pct: dailyDays[day] } : day));
  return { courses, quizzes, daily, streaks: { module: moduleStreakNow(state).currentStreak || 0, quiz: quizStreakNow(state) } };
}

// ---------------------------------------------------------------- course quizzes (one attempt a day)

/** computeQuizVersion(): the quiz's questions as text, so a lock from before the questions changed opens again. */
export function quizVersion(questions: Question[]): string | null {
  if (!questions.length) return null;
  return questions.map((q) => q.question + '::' + q.options.join('|') + '::' + q.correct).join('##');
}

export type QuizLock = { locked: boolean; passed: boolean; updated: boolean };

/** createQuizCard(): taken today (pass or fail) locks the quiz until the day ends in Nairobi, unless its questions changed. */
export function quizLock(enr: Enrollment | undefined, questions: Question[]): QuizLock {
  const stale = !!enr?.quizFinished && enr.quizVersion !== undefined && enr.quizVersion !== quizVersion(questions);
  const expired = !!enr?.quizFinished && enr.quizFinishedDate !== undefined && enr.quizFinishedDate !== nairobiDateKey();
  return { locked: !!enr?.quizFinished && !stale && !expired, passed: !!enr?.quizPassed, updated: stale };
}

/** The quiz card's state from the saved data alone (the quiz screen also checks whether the questions changed). */
export function quizToday(enr: Enrollment | undefined): { locked: boolean; passed: boolean } {
  return { locked: !!enr?.quizFinished && (enr.quizFinishedDate === undefined || enr.quizFinishedDate === nairobiDateKey()), passed: !!enr?.quizPassed };
}

/** filterQuizzes(): the Daily Quiz Test card shows for all grades or Grade 10, when every word typed is one of its words. */
export function dailyMatches(term: string, level: string): boolean {
  const words = 'daily quiz test today grade 10 grade10 all subjects mathematics english kiswahili csl';
  return (!level || level === 'grade-10') && term.toLowerCase().split(/\s+/).filter(Boolean).every((w) => words.includes(w));
}

/** courseMatches() without the description (the quiz search). */
export const quizMatches = (c: CourseSummary, term: string) => matches({ ...c, description: '' }, term);

/** startQuiz(): a new day or changed questions clear the old result; the course is started if it wasn't. True if anything changed. */
export function startCourseQuiz(state: SavedState, course: { id: string; name: string }, questions: Question[]): boolean {
  let enr = state.enrollments.find((e) => e.courseId === course.id);
  let changed = false;
  if (enr?.quizFinished && !quizLock(enr, questions).locked) {
    Object.assign(enr, { quizFinished: false, quizPassed: false, quizScore: null, quizScoreTotal: null, quizCompleted: false });
    changed = true;
  }
  if (!enr) {
    enr = enroll(state, course);
    changed = true;
  }
  if (changed) state.changed.add('courses');
  return changed;
}

/** finalizeQuizAttempt() for a course quiz: saved the moment the last question is answered. */
export function finishCourseQuiz(state: SavedState, course: { id: string; name: string }, questions: Question[], score: number) {
  const enr = state.enrollments.find((e) => e.courseId === course.id);
  if (!enr || enr.quizFinished) return;
  const total = questions.length;
  const passed = score >= Math.ceil(total * 0.6);
  Object.assign(enr, {
    quizFinished: true, quizPassed: passed, quizScore: score, quizScoreTotal: total, quizVersion: quizVersion(questions),
    quizFinishedDate: nairobiDateKey(), quizCompleted: passed,
  });
  if (passed) enr.quizzesPassed += 1;
  state.changed.add('courses');
  state.quizHistory = [...state.quizHistory, { courseId: course.id, score, total, percentage: total > 0 ? Math.round((score / total) * 100) : null, passed, timestamp: Date.now() }].slice(-1000);
  state.changed.add('quizHistory');
  logActivity(state, passed ? 'quiz-passed' : 'quiz-failed', course.name, `${score}/${total}`);
}

/** shuffledQuestion(): answers in a new order on every attempt (course quiz and Daily Quiz). */
export function shuffled(q: Question): Question {
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, options: order.map((k) => q.options[k]), correct: order.indexOf(q.correct) };
}

// ---------------------------------------------------------------- the Daily Quiz Test

export type DailyQuiz = {
  day: string; planned: boolean; title: string; why: string; pass_pct: number; questions: Question[];
  strategy?: { name: string; tip: string } | null; career?: { emoji?: string; name: string; note?: string } | null;
  result?: { score: number; total: number; pct?: number; passed: boolean } | null;
};
export const getDailyQuiz = (api: EschoolApi) => api.old<DailyQuiz>('/api/v1/courses/daily-quiz');

/** Today's Daily Quiz result, if it was taken today (on this phone, the website, or marked by Eschool). */
export function dailyDone(state: SavedState, quiz: DailyQuiz | null): DailyResult | null {
  if (quiz?.result) return { date: quiz.day, score: quiz.result.score, total: quiz.result.total, passed: !!quiz.result.passed };
  return state.daily && state.daily.date === nairobiDateKey() ? state.daily : null;
}

/** The quiz streak as it stands today (0 once a whole day passed without a Daily Quiz). */
export function quizStreak(state: SavedState): { current: number; best: number } {
  return { current: quizStreakNow(state), best: state.quizStreak?.bestStreak || 0 };
}

/** recordQuizCompletionForStreak(): the first Daily Quiz of a day extends the streak (a gap starts it again at 1). */
function recordQuizStreak(state: SavedState) {
  const today = nairobiDateKey();
  const d: Streak = { currentStreak: 0, bestStreak: 0, lastCompletedDate: null, ...state.quizStreak };
  if (d.lastCompletedDate && daysBetween(d.lastCompletedDate, today) > 1 && d.currentStreak !== 0) d.currentStreak = 0;
  if (d.lastCompletedDate === today) {
    state.quizStreak = d;
    return;
  }
  const gap = d.lastCompletedDate ? daysBetween(d.lastCompletedDate, today) : null;
  d.currentStreak = gap === 1 ? (d.currentStreak || 0) + 1 : 1;
  if (d.currentStreak > (d.bestStreak || 0)) d.bestStreak = d.currentStreak;
  d.lastCompletedDate = today;
  state.quizStreak = d;
  state.changed.add('quizStreak');
}

/**
 * finalizeDailyQuizAttempt(): wrong answers are asked again later, what was asked isn't repeated for a week,
 * the streak counts, and today's result is kept. `server` is Eschool's own marking of a planned quiz.
 */
export function finishDaily(state: SavedState, questions: Question[], answered: number[], score: number, passPct: number, planned: boolean,
  server: { score: number; total: number; passed: boolean } | null): DailyResult {
  const today = nairobiDateKey();
  let missed = state.dqMissed.slice();
  questions.forEach((q, i) => {
    missed = missed.filter((m) => m.q !== q.question);
    if (answered[i] !== q.correct) missed.unshift({ q: q.question, d: today });
  });
  state.dqMissed = missed.slice(0, 40);
  const seen = { ...state.dqSeen, [today]: questions.map((q) => q.question) };
  for (const d of Object.keys(seen)) if (daysBetween(d, today) > 8) delete seen[d];
  state.dqSeen = seen;
  state.changed.add('dqMissed');
  state.changed.add('dqSeen');
  recordQuizStreak(state);
  const passed = planned ? (score * 100) / questions.length >= (passPct || 60) : score >= Math.ceil(questions.length * 0.6);
  const entry: DailyResult = server ? { date: today, score: server.score, total: server.total, passed: !!server.passed } : { date: today, score, total: questions.length, passed };
  state.daily = entry;
  state.dailyHistory = [...state.dailyHistory.filter((h) => h && h.date !== today), entry].slice(-1000);
  state.changed.add('daily');
  state.changed.add('dailyHistory');
  logActivity(state, passed ? 'quiz-passed' : 'quiz-failed', 'Daily Quiz Test', `${score}/${questions.length}`);
  return entry;
}

// ---------------------------------------------------------------- loading and saving

export type QuizAttempt = { courseId: string; score: number; total: number; percentage: number | null; passed: boolean; timestamp: number };
export type DailyResult = { date: string; score: number; total: number; passed: boolean };
type Part = 'courses' | 'moduleStreak' | 'activity' | 'quizStreak' | 'quizHistory' | 'daily' | 'dailyHistory' | 'dqMissed' | 'dqSeen';

export type SavedState = {
  email: string;
  userId: number;
  enrollments: Enrollment[];
  moduleStreak: Streak;
  quizStreak: Streak | null;
  activity: { type: string; courseName: string; extra: string; timestamp: number }[];
  quizHistory: QuizAttempt[];
  daily: DailyResult | null;
  dailyHistory: DailyResult[];
  dqMissed: { q: string; d: string }[];
  dqSeen: Record<string, string[]>;
  items: Items;
  /** which items to write back */
  changed: Set<Part>;
};

export function stateFrom(items: Items, email: string, userId: number, catalog: Countable[]): SavedState {
  const k = keys(email);
  return {
    email, userId, items,
    enrollments: loadEnrollments(items, email, catalog),
    moduleStreak: read<Streak>(items, k.moduleStreak, { currentStreak: 0, bestStreak: 0, lastModuleDate: null }),
    quizStreak: read<Streak | null>(items, k.quizStreak, null),
    activity: list<SavedState['activity'][number]>(items, k.activity),
    quizHistory: list<QuizAttempt>(items, k.quizHistory),
    daily: read<DailyResult | null>(items, k.daily, null),
    dailyHistory: list<DailyResult>(items, k.dailyHistory),
    dqMissed: list<{ q: string; d: string }>(items, `dqMissed_${email}`),
    dqSeen: (() => { const v = read<unknown>(items, `dqSeen_${email}`, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, string[]> : {}; })(),
    changed: new Set(),
  };
}

function list<T>(items: Items, key: string): T[] {
  const v = read<unknown>(items, key, []);
  return Array.isArray(v) ? (v as T[]) : [];
}

/** A copy to change: the screen's own copy stays as it was until the change is saved. */
export function cloneState(s: SavedState): SavedState {
  return {
    ...s,
    enrollments: JSON.parse(JSON.stringify(s.enrollments)),
    moduleStreak: { ...s.moduleStreak },
    activity: s.activity.slice(),
    quizStreak: s.quizStreak ? { ...s.quizStreak } : null,
    quizHistory: s.quizHistory.slice(),
    daily: s.daily ? { ...s.daily } : null,
    dailyHistory: s.dailyHistory.slice(),
    dqMissed: s.dqMissed.slice(),
    dqSeen: { ...s.dqSeen },
    items: { ...s.items },
    changed: new Set(s.changed),
  };
}

/** Starts a course (or does nothing if it's started already). */
export function enroll(state: SavedState, course: { id: string; name: string }): Enrollment {
  let enr = state.enrollments.find((e) => e.courseId === course.id);
  if (!enr) {
    enr = newEnrollment(course.id);
    state.enrollments.push(enr);
    logActivity(state, 'start', course.name);
  }
  state.changed.add('courses');
  return enr;
}

/**
 * Writes the changes back where the website reads them, then tells the server what was finished (EP).
 * Returns once both are done; an EP sync the server asks to repeat ("throttled") is sent again by itself.
 */
export async function save(api: EschoolApi, state: SavedState): Promise<void> {
  const k = keys(state.email);
  const out: Items = { [k.courses]: JSON.stringify(state.enrollments) };
  if (state.changed.has('moduleStreak')) out[k.moduleStreak] = JSON.stringify(state.moduleStreak);
  if (state.changed.has('activity')) out[k.activity] = JSON.stringify(state.activity);
  if (state.changed.has('quizStreak')) out[k.quizStreak] = JSON.stringify(state.quizStreak);
  if (state.changed.has('quizHistory')) out[k.quizHistory] = JSON.stringify(state.quizHistory);
  if (state.changed.has('daily')) out[k.daily] = JSON.stringify(state.daily);
  if (state.changed.has('dailyHistory')) out[k.dailyHistory] = JSON.stringify(state.dailyHistory);
  if (state.changed.has('dqMissed')) out[`dqMissed_${state.email}`] = JSON.stringify(state.dqMissed);
  if (state.changed.has('dqSeen')) out[`dqSeen_${state.email}`] = JSON.stringify(state.dqSeen);
  await api.old('/api/storage', { method: 'POST', body: { user: state.userId, items: out } });
  Object.assign(state.items, out);
  state.changed.clear();
  void syncEp(api, epPayload(state, state.items));
}

async function syncEp(api: EschoolApi, payload: unknown, tries = 0): Promise<void> {
  try {
    const d = await api.old<{ throttled?: boolean; retry_in?: number }>('/api/ep/sync', { method: 'POST', body: payload });
    if (d?.throttled && tries < 3) setTimeout(() => void syncEp(api, payload, tries + 1), Math.max(1, Number(d.retry_in) || 4) * 1000);
  } catch {
    // offline: the next save (or the website) sends it again
  }
}

// ---------------------------------------------------------------- browsing

/** courseMatches(): every word typed must appear in the name, code, subject, grade or description. */
export function matches(c: CourseSummary, term: string): boolean {
  if (!term.trim()) return true;
  const hay = [c.name, c.code, c.subject, c.words, c.grade, c.grade.replace(' ', ''), 'quiz', c.description].join(' ').toLowerCase();
  return term.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/** The grades that have courses, lowest first; and the learner's own if it's one of them (setupGradeFilters). */
export function gradeChoices(courses: CourseSummary[], learnerGrade: string): { levels: { level: string; label: string }[]; mine: string } {
  const levels = [...new Set(courses.map((c) => c.level).filter(Boolean))]
    .sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0))
    .map((level) => ({ level, label: courses.find((c) => c.level === level)?.grade || level }));
  const n = (learnerGrade.match(/grade\s*(\d+)/i) || [])[1];
  const mine = n && levels.some((l) => l.level === `grade-${n}`) ? `grade-${n}` : '';
  return { levels, mine };
}
