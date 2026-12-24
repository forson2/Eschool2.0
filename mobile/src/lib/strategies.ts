/**
 * The Learning Strategies Hub, as the old page (templates/Learner/strategies.html) has it: the 10 strategy guides
 * (mobile/src/data/strategies.json, copied from the page), the evidence scale, the "Which strategies suit you?"
 * quiz, the surprise tasks, the focus timer's rules, and the For me plan from /api/strategies/me.
 */
import type { EschoolApi } from '@eschool/shared';

import type { IconName } from '@/components/Icon';
import { getCourse, type Course, type Question } from '@/lib/courses';
import STRATEGIES_JSON from '@/data/strategies.json';

export type Strategy = {
  id: number; title: string; category: 'reading' | 'memorization' | 'mastery'; icon: string; difficulty: 'easy' | 'medium' | 'advanced';
  timeRequired: '5-10 min' | '15-30 min' | '1+ hour'; evidence: 'strong' | 'moderate' | 'limited';
  description: string; longDescription: string; research: string; example: string; steps: string[]; tips: string[];
};
export const STRATEGIES = STRATEGIES_JSON as Strategy[];
export const byId = (id: number) => STRATEGIES.find((s) => s.id === id);

export const EVIDENCE = {
  strong: { label: 'Strong evidence', rank: 3, color: '#1F8A6A', bg: '#E3F6EE' },
  moderate: { label: 'Moderate evidence', rank: 2, color: '#2F6FC2', bg: '#E6F3FF' },
  limited: { label: 'Limited evidence', rank: 1, color: '#9A6A10', bg: '#FFF6DA' },
} as const;
export const TIME_RANK = { '5-10 min': 1, '15-30 min': 2, '1+ hour': 3 } as const;
export const TIME_LABEL = { '5-10 min': '5–10 min', '15-30 min': '15–30 min', '1+ hour': '1 hour+' } as const;
export const CAT_LABEL: Record<string, string> = { reading: 'Reading', memorization: 'Memorization', mastery: 'Mastery', general: 'General' };

/** The app's icon for each strategy (the old page used Font Awesome names). */
export const ICON: Record<number, IconName> = {
  1: 'bulb', 2: 'clock', 3: 'book', 4: 'layers', 5: 'calendar', 6: 'users', 7: 'bolt', 8: 'sparkle', 9: 'refresh', 10: 'search',
};
export const CAT_TINT: Record<string, { bg: string; fg: string }> = {
  reading: { bg: '#E6F3FF', fg: '#2F6FC2' },
  memorization: { bg: '#EFEDFB', fg: '#6A55C8' },
  mastery: { bg: '#E3F6EE', fg: '#1F8A6A' },
};

export const EVIDENCE_HELP =
  'Strong: helped in many studies, with different learners and subjects. Moderate: helped in a good number of studies, or only for some kinds of material. ' +
  'Limited: little direct research or mixed results. That doesn’t mean useless: Pomodoro, for example, is a good way to start work and avoid distraction. ' +
  'The ratings follow Dunlosky et al. (2013), a review whose studies were mostly with older students. The time shown is for one study session.';

export const HELPS_LESS = [
  { b: 'Highlighting', t: 'feels productive, but on its own it adds little. Turn highlights into questions instead.' },
  { b: 'Re-reading', t: 'makes a page feel familiar, not remembered. Close the book and recall instead.' },
  { b: 'Cramming', t: 'the night before fades fast. The same hours spread over days last much longer.' },
];

// ---------------------------------------------------------------- "Which strategies suit you?" (5 questions)
export const FIT: [string, [string, Record<number, number>][]][] = [
  ['What’s hardest for you?', [['Remembering facts for tests', { 1: 2, 5: 2, 4: 1 }], ['Understanding hard topics', { 6: 2, 10: 2, 8: 1 }],
    ['Starting and staying focused', { 2: 3 }], ['Getting through long chapters', { 3: 2, 7: 2 }]]],
  ['How do you usually study?', [['Re-read my notes', { 1: 2, 5: 1 }], ['Highlight and copy notes', { 1: 1, 10: 1, 8: 1 }],
    ['Practise questions', { 9: 2, 5: 1 }], ['I don’t have a routine', { 2: 2, 5: 1 }]]],
  ['When do you start revising for a test?', [['The night before', { 5: 3, 2: 1 }], ['A few days before', { 5: 2, 1: 1 }],
    ['A week or more before', { 9: 2, 4: 1 }], ['I don’t really revise', { 1: 2, 2: 1 }]]],
  ['Which sounds most like you?', [['I like drawing and pictures', { 8: 2, 4: 2 }], ['I like explaining to friends', { 6: 3 }],
    ['I like asking “why?”', { 10: 3 }], ['I like quizzes and games', { 1: 2, 9: 1 }]]],
  ['How long can you usually study in one go?', [['5–10 minutes', { 7: 2, 10: 1, 2: 1 }], ['15–30 minutes', { 1: 1, 2: 1, 6: 1 }],
    ['About an hour', { 3: 1, 9: 1, 4: 1 }], ['It depends on the day', { 2: 2 }]]],
];
export function fitTop(points: Record<number, number>) {
  return Object.keys(points)
    .map(Number)
    .sort((a, b) => points[b] - points[a] || EVIDENCE[byId(b)!.evidence].rank - EVIDENCE[byId(a)!.evidence].rank)
    .slice(0, 3);
}

// ---------------------------------------------------------------- the For me plan
export type Review = { course: string; cname: string; module: number; stage: number; passed_day: string; due_day: string; days_since: number; due: boolean };
export type Spin = { sid: number | null; course?: string | null; module?: number | null; minutes?: number; spins_left: number; done: boolean };
export type Me = {
  today: string; reviews: Review[]; reviews_due: number; next_review: string | null; modules_passed: number;
  focus: { week: { day: string; minutes: number }[]; week_minutes: number; today_blocks: number; ep_blocks_left: number };
  using: { sid: number; added_at: string; days7: number; today: boolean }[];
  pick: { sid: number; course?: string; reason: string } | null;
  courses: { id: string; name: string }[]; review_days: number[]; passed: Record<string, number[]>; spin: Spin;
};
export const STAGE = ['1st', '2nd', '3rd', '4th', '5th'];
/** "Grade 10 Mathematics (KE)" → "Mathematics" */
export const SHORT = (n?: string) => String(n || '').replace(/^Grade \d+\s*/, '').replace(/\s*\(.*\)$/, '');
export const courseName = (me: Me | null, id?: string | null) => SHORT(me?.courses.find((c) => c.id === id)?.name || id || '');

/** Tasks done away from the screen: "I did it" counts them. */
export const SELF_REPORT: Record<number, true> = { 3: true, 4: true, 7: true, 8: true, 10: true };

export function spinTask(me: Me, sp: Spin, moduleName: (c: string, i: number) => string) {
  const m = sp.module != null && sp.course ? moduleName(sp.course, sp.module) : '';
  const c = sp.course ? courseName(me, sp.course) : '';
  const mod = m ? `“${m}”${c ? ` (${c}, a module you passed)` : ''}` : '';
  return (
    {
      1: m ? `Answer a practice quiz on ${mod} from memory. No notes!` : 'Close your notes and write down everything you remember from your last lesson.',
      2: `Do one 25-minute focus block${c ? ` on ${c}` : ''}, with your phone away.`,
      3: `Use SQ3R on the next lesson${c ? ` in ${c}` : ''}: survey, question, read, recite, review.`,
      4: `Use a memory palace to remember 5 key facts from ${mod || 'your last lesson'}.`,
      5: `Do your review of ${mod || 'a module you passed'}.`,
      6: `Explain ${mod || 'something you learned this week'} simply, as if teaching a younger learner.`,
      7: `Skim the next lesson${c ? ` in ${c}` : ''} in 5 minutes before you read it properly.`,
      8: `Draw a mind map of ${mod || 'your last lesson'} on paper.`,
      9: 'Answer a mixed quiz with questions from different subjects you passed.',
      10: `Ask “why?” about 3 facts from ${mod || 'your last lesson'}, and answer each one.`,
    } as Record<number, string>
  )[sp.sid ?? 0] ?? '';
}

/** The main button for each strategy, as on the old page. */
export function actionFor(me: Me | null, sid: number, course?: string | null) {
  const c = course ? courseName(me, course) : '';
  return ({ 1: c ? `Try it with ${c}` : 'Practise now', 2: 'Start timer', 5: me?.reviews_due ? 'Review now' : 'See my reviews', 6: 'Explain a topic', 9: 'Mixed practice' } as Record<number, string>)[sid] ?? 'I used it today';
}

// ---------------------------------------------------------------- course questions (for reviews and practice)
const courseCache = new Map<string, Promise<Course | null>>();
export function loadCourse(api: EschoolApi, id: string) {
  if (!courseCache.has(id)) courseCache.set(id, getCourse(api, id).catch(() => null));
  return courseCache.get(id)!;
}
export const moduleNameOf = (course: Course | null | undefined, idx: number) => {
  const m = course?.modules?.[idx];
  return m?.name ? String(m.name).replace(/^\d+\.\s*/, '') : `Module ${idx + 1}`;
};
export const questionsOf = (course: Course | null | undefined, idx: number) =>
  (course?.modules?.[idx]?.mcQuestions ?? []).filter((q) => q && q.question && Array.isArray(q.options) && typeof q.correct === 'number');

export type QuizQuestion = Question & { from?: string };
export function shuffle<T>(a: T[]) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

// ---------------------------------------------------------------- the focus timer (keeps running while you move around the app)
export type Timer = { running: boolean; mode: 'focus' | 'break'; block: number; endsAt: number; left: number; subject: string; len: number; brk: number };
let timerState: Timer = { running: false, mode: 'focus', block: 1, endsAt: 0, left: 0, subject: '', len: 25, brk: 5 };
const timerListeners = new Set<(t: Timer) => void>();
export const getTimer = () => timerState;
export function setTimer(t: Timer) {
  timerState = t;
  timerListeners.forEach((fn) => fn(t));
}
export function onTimer(fn: (t: Timer) => void) {
  timerListeners.add(fn);
  return () => {
    timerListeners.delete(fn);
  };
}
/** Seconds in the current phase: the focus length, a break, or the long break after 4 blocks. */
export const modeLen = (t: Timer) => 60 * (t.mode === 'focus' ? t.len : t.block > 4 ? 15 : t.brk);
export const fmtClock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
