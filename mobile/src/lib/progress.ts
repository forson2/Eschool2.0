/**
 * The Progress numbers, worked out exactly as the website's Progress page does (templates/Learner/progres.html),
 * from the same saved progress, so the app and the website always agree:
 *   - overall progress, quiz days passed, the quiz and module streaks
 *   - grades: each course = 30% module tests + 70% course quizzes (or whichever exists), the Daily Quiz Test
 *     as its own subject, letter grades from A to F
 *   - study time (studyTimeData_<email>), counted the same way the website counts it, while you use the app
 */
import type { EschoolApi } from '@eschool/shared';

import { epPayload, moduleStreakNow, quizStreakNow, type CourseSummary, type Enrollment, type SavedState } from '@/lib/courses';
import { nairobiDateKey } from '@/lib/learner';

export const PASS_MARK = 60;
const MODULE_PASS_RATE = 0.6;
const MODULE_TEST_WEIGHT = 0.3;
const COURSE_QUIZ_WEIGHT = 0.7;

const daysBetween = (a: string, b: string) => {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
};

/** "Grade 10 Community Service Learning (CSL)" -> "CSL", "Grade 10 Mathematics" -> "Mathematics" */
export function shortCourseName(name: string) {
  const abbr = String(name).match(/\(([^)]+)\)\s*$/);
  if (abbr) return abbr[1];
  return String(name).replace(/^Grade\s+\d+\s+/i, '').trim() || name;
}

export function gradeFromPercent(pct: number) {
  if (pct >= 90) return 'A';
  if (pct >= 85) return 'A-';
  if (pct >= 80) return 'B+';
  if (pct >= 75) return 'B';
  if (pct >= 70) return 'B-';
  if (pct >= 65) return 'C+';
  if (pct >= 60) return 'C';
  if (pct >= 55) return 'C-';
  if (pct >= 50) return 'D+';
  if (pct >= 40) return 'D';
  return 'F';
}

// ---------------------------------------------------------------- quiz results

type Attempt = { courseId: string; timestamp: number; percentage: number | null; passed: boolean };
export type DayResult = { dateKey: string; percentage: number; passed: boolean; attempts: number };

function parseQuizPercentage(text: unknown): number | null {
  const s = String(text ?? '');
  let m = s.match(/(\d+(?:\.\d+)?)\s*(?:\/|out of)\s*(\d+(?:\.\d+)?)/i);
  if (m && Number(m[2]) > 0) return Math.min(100, Math.round((Number(m[1]) / Number(m[2])) * 100));
  m = s.match(/(\d+(?:\.\d+)?)\s*%/);
  if (m) return Math.min(100, Math.round(Number(m[1])));
  return null;
}

/** loadQuizAttempts(): the quiz history, plus older quiz entries from Recent Activity. */
function quizAttempts(state: SavedState, catalog: CourseSummary[]): Attempt[] {
  const byId = new Set(catalog.map((c) => c.id));
  const nameToId: Record<string, string> = {};
  catalog.forEach((c) => (nameToId[c.name] = c.id));
  const savedPct: Record<string, number> = {};
  state.enrollments.forEach((e) => {
    if (typeof e.quizScore === 'number' && (e.quizScoreTotal ?? 0) > 0) savedPct[e.courseId] = Math.round((e.quizScore / (e.quizScoreTotal as number)) * 100);
  });
  const out: Attempt[] = [];
  for (const h of state.quizHistory as unknown as Record<string, unknown>[]) {
    if (!h || !byId.has(String(h.courseId))) continue;
    const ts = Number(h.timestamp);
    if (!ts) continue;
    const pct = typeof h.percentage === 'number' ? h.percentage : Number(h.total) > 0 ? Math.round((Number(h.score) / Number(h.total)) * 100) : null;
    out.push({ courseId: String(h.courseId), timestamp: ts, percentage: pct, passed: !!h.passed });
  }
  const start = out.length ? Math.min(...out.map((a) => a.timestamp)) : Infinity;
  for (const a of state.activity as unknown as Record<string, unknown>[]) {
    if (!a) continue;
    const type = String(a.type || a.action || '').toLowerCase();
    if (!type.includes('quiz')) continue;
    const pass = type.includes('pass');
    const fail = type.includes('fail');
    const done = /complet|done|finish/.test(type);
    if (!pass && !fail && !done) continue;
    const courseId = nameToId[String(a.courseName)];
    const ts = Number(a.timestamp);
    if (!courseId || !ts || ts >= start) continue;
    let pct = parseQuizPercentage(a.extra);
    if (pct === null && savedPct[courseId] !== undefined) pct = savedPct[courseId];
    out.push({ courseId, timestamp: ts, percentage: pct, passed: pass || (!fail && pct !== null && pct >= PASS_MARK) });
  }
  return out.sort((x, y) => x.timestamp - y.timestamp);
}

/** getDailyQuizResults(): one result per course per day (the best try that day). */
export function quizDays(state: SavedState, catalog: CourseSummary[]): Record<string, DayResult[]> {
  const by: Record<string, Record<string, DayResult>> = {};
  for (const a of quizAttempts(state, catalog)) {
    const day = nairobiDateKey(new Date(a.timestamp));
    const pct = typeof a.percentage === 'number' ? a.percentage : a.passed ? 100 : 0;
    const days = (by[a.courseId] ??= {});
    const prev = days[day];
    if (!prev) days[day] = { dateKey: day, percentage: pct, passed: a.passed, attempts: 1 };
    else {
      prev.attempts += 1;
      prev.percentage = Math.max(prev.percentage, pct);
      prev.passed = prev.passed || a.passed;
    }
  }
  const out: Record<string, DayResult[]> = {};
  for (const id of Object.keys(by)) out[id] = Object.values(by[id]).sort((x, y) => x.dateKey.localeCompare(y.dateKey));
  return out;
}

/** getDailyQuizTestResults(): every day of the Daily Quiz Test. */
export function dailyTestDays(state: SavedState): (DayResult & { score: number; total: number })[] {
  const by: Record<string, DayResult & { score: number; total: number }> = {};
  const add = (h: unknown) => {
    const r = h as { date?: string; score?: number; total?: number; passed?: boolean } | null;
    if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) return;
    const total = Number(r.total), score = Number(r.score);
    const pct = total > 0 ? Math.min(100, Math.round((score / total) * 100)) : r.passed ? 100 : 0;
    by[r.date as string] ??= { dateKey: r.date as string, percentage: pct, passed: !!r.passed, score, total, attempts: 1 };
  };
  state.dailyHistory.forEach(add);
  add(state.daily);
  return Object.values(by).sort((x, y) => x.dateKey.localeCompare(y.dateKey));
}

// ---------------------------------------------------------------- grades

export type GradeItem = { kind: 'quiz' | 'module' | 'daily'; label?: string; dateKey: string | null; percentage: number; passed: boolean; attempts: number; score?: number; total?: number };
export type Subject = {
  name: string; courseId?: string; color?: string; icon?: string; isDailyTest: boolean;
  items: GradeItem[]; average: number; grade: string | null; detail: string; nTests: number; nQuizzes: number;
};
export type Grades = {
  subjects: Subject[]; totalScore: number; totalPossible: number; gradedCount: number;
  overallPercent: number; overallGrade: string;
};

const avgPct = (l: { percentage: number }[]) => (l.length ? Math.round(l.reduce((t, d) => t + d.percentage, 0) / l.length) : 0);

/** generateScoreGrades() */
export function grades(state: SavedState, catalog: CourseSummary[]): Grades {
  const subjects: Subject[] = [];
  const daily = quizDays(state, catalog);
  for (const enr of state.enrollments) {
    const course = catalog.find((c) => c.id === enr.courseId);
    if (!course) continue;
    let quizzes: GradeItem[] = (daily[course.id] || []).map((d) => ({ kind: 'quiz', ...d }));
    if (!quizzes.length && enr.quizFinished && typeof enr.quizScore === 'number' && (enr.quizScoreTotal ?? 0) > 0) {
      quizzes = [{ kind: 'quiz', dateKey: nairobiDateKey(), percentage: Math.round((enr.quizScore / (enr.quizScoreTotal as number)) * 100), passed: !!enr.quizPassed, attempts: 1 }];
    }
    const tests: (GradeItem & { index: number })[] = [];
    for (const k of Object.keys(enr.moduleTests || {})) {
      const t = enr.moduleTests![k];
      const idx = Number(k);
      if (!t || !(t.total > 0) || typeof t.score !== 'number') continue;
      const mod = course.modules[idx];
      tests.push({
        kind: 'module', index: idx, label: mod ? mod.name : `Module ${idx + 1}`, score: t.score, total: t.total,
        percentage: Math.round((t.score / t.total) * 100), passed: t.score >= Math.ceil(t.total * MODULE_PASS_RATE),
        dateKey: t.date || null, attempts: t.attempts || 1,
      });
    }
    tests.sort((a, b) => a.index - b.index);
    if (!quizzes.length && !tests.length) continue;
    const quizSorted = quizzes.slice().sort((a, b) => (b.dateKey ?? '').localeCompare(a.dateKey ?? ''));
    const testAvg = avgPct(tests), quizAvg = avgPct(quizSorted);
    const average = tests.length && quizSorted.length ? Math.round(testAvg * MODULE_TEST_WEIGHT + quizAvg * COURSE_QUIZ_WEIGHT) : tests.length ? testAvg : quizAvg;
    const parts: string[] = [];
    if (tests.length) parts.push(`${tests.length} module test${tests.length === 1 ? '' : 's'} avg ${testAvg}%`);
    if (quizSorted.length) parts.push(`${quizSorted.length} quiz day${quizSorted.length === 1 ? '' : 's'} avg ${quizAvg}%`);
    if (tests.length && quizSorted.length) parts.push('30/70 mix');
    const items = [...quizSorted, ...tests];
    subjects.push({
      name: course.name, courseId: course.id, color: course.color, icon: course.icon, isDailyTest: false, items, average,
      grade: items.length ? gradeFromPercent(average) : null, detail: parts.join(' · '), nTests: tests.length, nQuizzes: quizSorted.length,
    });
  }
  const test = dailyTestDays(state).map((d) => ({ ...d, kind: 'daily' as const, attempts: 1 }));
  if (test.length) {
    const items = test.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    const average = avgPct(items);
    subjects.push({
      name: 'Daily Quiz Test', isDailyTest: true, items, average, grade: gradeFromPercent(average),
      detail: `${items.length} quiz day${items.length === 1 ? '' : 's'}, ${items.filter((d) => d.passed).length} passed`, nTests: 0, nQuizzes: items.length,
    });
  }
  const graded = subjects.filter((s) => s.grade !== null);
  const overallPercent = graded.length ? Math.round(graded.reduce((t, s) => t + s.average, 0) / graded.length) : 0;
  return {
    subjects,
    totalScore: subjects.reduce((t, s) => t + s.average, 0),
    totalPossible: subjects.length * 100,
    gradedCount: graded.length,
    overallPercent,
    overallGrade: graded.length ? gradeFromPercent(overallPercent) : 'N/A',
  };
}

// ---------------------------------------------------------------- the top numbers

export type StreakInfo = { current: number; best: number; line: string; lost: boolean };

export function overview(state: SavedState, catalog: CourseSummary[]) {
  const enrolled = state.enrollments.filter((e) => catalog.some((c) => c.id === e.courseId));
  const modules = enrolled.reduce((t, e) => t + (e.completed?.length ?? 0), 0);
  const progress = enrolled.length ? Math.round(enrolled.reduce((t, e) => t + (e.progress || 0), 0) / enrolled.length) : 0;
  const days = quizDays(state, catalog);
  const passed = enrolled.reduce((t, e) => t + (days[e.courseId] || []).filter((d) => d.passed).length, 0) + dailyTestDays(state).filter((d) => d.passed).length;
  const today = nairobiDateKey();

  const q = state.quizStreak ?? { currentStreak: 0, bestStreak: 0, lastCompletedDate: null };
  const qCur = quizStreakNow(state);
  const qBest = Math.max(q.bestStreak || 0, qCur);
  const quiz: StreakInfo = {
    current: qCur, best: qBest, lost: qCur === 0,
    line: !q.lastCompletedDate ? 'Pass a quiz to start' : qCur === 0 ? `Streak lost · Best: ${qBest}` : q.lastCompletedDate === today ? `Done today · Best: ${qBest}` : `Take a quiz today · Best: ${qBest}`,
  };
  const m = moduleStreakNow({ ...state, changed: new Set() });
  const mCur = m.currentStreak || 0;
  const mBest = Math.max(m.bestStreak || 0, mCur);
  const module: StreakInfo = {
    current: mCur, best: mBest, lost: mCur === 0,
    line: !m.lastModuleDate ? 'Complete a module to start' : mCur === 0 ? `Streak lost · Best: ${mBest}` : m.lastModuleDate === today ? `Done today · Best: ${mBest}` : `Do a module today · Best: ${mBest}`,
  };
  return {
    enrolled, modules, progress, quizDaysPassed: passed, quiz, module,
    status: {
      completed: enrolled.filter((e) => e.progress >= 100).length,
      inProgress: enrolled.filter((e) => e.progress > 0 && e.progress < 100).length,
      notStarted: enrolled.filter((e) => !(e.progress > 0)).length,
    },
  };
}

export const courseOf = (catalog: CourseSummary[], e: Enrollment) => catalog.find((c) => c.id === e.courseId);

// ---------------------------------------------------------------- study time

export type StudyTime = { totalSeconds: number; dailySessions: Record<string, number>; totalSessions: number; firstVisit: number; isTracking?: boolean; sessionStart?: number | null; lastActivity?: number };
export const studyKey = (email: string) => `studyTimeData_${email}`;

export function readStudy(items: Record<string, string | null>, email: string): StudyTime {
  try {
    const d = JSON.parse(items[studyKey(email)] || 'null');
    if (d && typeof d === 'object') {
      return {
        ...d,
        totalSeconds: Number(d.totalSeconds) || 0,
        dailySessions: d.dailySessions && typeof d.dailySessions === 'object' ? d.dailySessions : {},
        totalSessions: Number(d.totalSessions) || 0,
        firstVisit: d.firstVisit || Date.now(),
      };
    }
  } catch {
    // unreadable: start fresh (never wipe what's on the server: we only add to it)
  }
  return { totalSeconds: 0, dailySessions: {}, totalSessions: 0, firstVisit: Date.now() };
}

/** formatTime(): 45s, 12m, 1h 5m */
export function formatTime(seconds: number) {
  const s = Math.max(0, seconds || 0);
  if (s < 60) return `${Math.floor(s)}s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const shiftKey = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
/** 0 on Monday ... 6 on Sunday, in Nairobi */
export function mondayOffset(today = nairobiDateKey()) {
  const [y, m, d] = today.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** The Study time tab: this week Monday to Sunday, the daily average so far, active days and the best day ever. */
export function studyWeek(data: StudyTime) {
  const today = nairobiDateKey();
  const off = mondayOffset(today);
  const monday = shiftKey(today, -off);
  const days = WEEKDAYS.map((label, i) => {
    const key = shiftKey(monday, i);
    return { key, label, date: Number(key.slice(8)), seconds: data.dailySessions[key] || 0, today: key === today, future: i > off };
  });
  const soFar = days.slice(0, off + 1);
  const week = soFar.reduce((t, d) => t + d.seconds, 0);
  let best: { key: string; seconds: number } | null = null;
  for (const [key, s] of Object.entries(data.dailySessions)) if (s > (best?.seconds ?? 0)) best = { key, seconds: s };
  return {
    days, week, average: week / (off + 1), activeDays: soFar.filter((d) => d.seconds > 60).length,
    max: Math.max(0, ...days.map((d) => d.seconds)),
    best: best ? { ...best, label: new Date(best.key + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }) } : null,
  };
}

/** Adds time spent in the app to the same record the website keeps (written back through the saved storage). */
export async function addStudyTime(api: EschoolApi, userId: number, email: string, seconds: number, endsSession = false) {
  if (seconds <= 5 || !email) return;
  const s = await api.old<{ items: Record<string, string | null> }>('/api/storage');
  const d = readStudy(s.items || {}, email);
  const today = nairobiDateKey();
  d.totalSeconds += seconds;
  d.dailySessions[today] = (d.dailySessions[today] || 0) + seconds;
  if (endsSession) d.totalSessions = (d.totalSessions || 0) + 1;   // one per session, like the website
  d.lastActivity = Date.now();
  await api.old('/api/storage', { method: 'POST', body: { user: userId, items: { [studyKey(email)]: JSON.stringify(d) } } });
}

// ---------------------------------------------------------------- EP

export type EpSummary = {
  total: number; level: number; best_week: number;
  week: { start: string; end: string; ep: number; goal: number | null; percent: number | null; seconds_left: number; items: { kind: string; ep: number; day: string; label?: string; course_name?: string }[] };
  history: { start: string; ep: number }[];
  month: { name: string; ep: number };
};
export const EP_GOAL_PRESETS = [50, 100, 200, 300, 500];

/** buildEPPayload() with the grades, as the website's Progress page sends it (the profile and Career page use them). */
export function progressPayload(state: SavedState, catalog: CourseSummary[]) {
  const g = grades(state, catalog);
  return {
    ...epPayload({ ...state, changed: new Set() }, state.items),
    grades: {
      grade: g.overallGrade, percent: g.overallPercent, total: g.totalScore, subjects: g.subjects.length, graded: g.gradedCount,
      courses: g.subjects.filter((s) => s.courseId).map((s) => ({ id: s.courseId, avg: s.average, tests: s.nTests, quizzes: s.nQuizzes })),
    },
  };
}

/** formatSecondsLeft() */
export function timeLeft(sec: number) {
  let mins = Math.max(0, Math.floor(sec / 60));
  const d = Math.floor(mins / 1440);
  mins -= d * 1440;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (d > 0) return `${d} day${d === 1 ? '' : 's'} ${h} hr${h === 1 ? '' : 's'}`;
  if (h > 0) return `${h} hr${h === 1 ? '' : 's'} ${m} min`;
  return `${m} min`;
}

export { daysBetween };
