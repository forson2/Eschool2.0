/**
 * Career growth: the same data and rules as the website's Career page (templates/Learner/careerD.html and the
 * old /api/career/* endpoints). The explore list and interest-test questions are the website's own, copied from
 * the page into src/data/careers.json.
 */
import type { EschoolApi } from '@eschool/shared';

import data from '@/data/careers.json';
import type { CourseSummary, SavedState } from '@/lib/courses';
import { grades } from '@/lib/progress';

export type CareerPublic = {
  key: string; name: string; emoji: string; area: string; icon: string; color: string; area_label: string;
  training: string; years: string; fact: string; subjects: { id: string; name: string; target: number; icon: string }[];
};
export type Subject = {
  id: string; name: string; target: number; course: boolean; need_letter: string; score: number | null; letter: string | null;
  results: number; done_pct: number; started: boolean; status: 'no_course' | 'not_started' | 'few' | 'graded';
};
export type Mission = {
  id: string; icon: string; title: string; subject: string; subject_name: string; text: string; options: string[]; ep: number;
  state: 'open' | 'locked' | 'right' | 'wrong'; answer?: number; right?: number; why?: string;
};
export type Level = { level: number; rim: string; title: string; short: string; earned: boolean; earned_at: string | null; ready: boolean; reqs: { label: string; have: number; need: number; ok: boolean; unit?: string }[] };
export type CareerState = {
  careers: CareerPublic[]; dream_text: string; grade: string; career: CareerPublic | null;
  week: string; week_ends: string;
  featured: { career: CareerPublic; next: CareerPublic; info: Record<string, unknown> | null; note: string; learners: number; shared: string[]; mine_of: number };
  career_ep: number; test_done: boolean; ep: { career_mission: number; career_badge: number };
  career_change_after: string | null;
  // only with a career
  subjects?: Subject[]; boost?: (Subject & { why: string; goal_set: boolean }) | null;
  checklist?: { key: string; text: string; done: boolean; go?: string; count?: number; of?: number }[]; steps_done?: number;
  readiness?: number; missions_total?: number; missions?: Mission[]; week_done?: number; badge_now?: boolean;
  compare?: { learners: number; ranked: number; rank: number; ahead_pct: number | null; avg: number; top: number; dist: number[]; my_bucket: number; to_next: number;
    popularity_rank: number | null; careers_picked: number; all_learners: number; popular: { key: string; name: string; icon: string; count: number; me: boolean; rank?: number }[] };
  badge?: { key: string; name: string; icon: string; color: string; perfect_weeks: number; levels: Level[]; level: number; new: string[] };
  other_badges?: { key: string; name: string; icon: string; color: string; level: number; title: string }[];
  same?: { count: number; rank: number; of: number };
  path?: { title: string; sub: string }[];
};

export type ExploreCareer = {
  id: number; title: string; category: string; icon: string; description: string; salary: string; growth: string; demand: string;
  skills: string[]; education: string[]; topCompanies: string[];
  about: ({ t: 'h' | 'p' | 'li'; text: string } | { t: 'chips'; items: string[] })[];
};
export type TestQuestion = { id: number; text: string; options: { text: string; careerType: string }[] };

export const EXPLORE = data.careers as ExploreCareer[];
export const QUESTIONS = data.testQuestions as TestQuestion[];
export const FIELDS: Record<string, { label: string; icon: string }> = {
  technology: { label: 'Technology & IT', icon: 'fa-laptop-code' },
  healthcare: { label: 'Healthcare', icon: 'fa-heart-pulse' },
  business: { label: 'Business & Finance', icon: 'fa-briefcase' },
  engineering: { label: 'Engineering', icon: 'fa-gears' },
  creative: { label: 'Creative & Design', icon: 'fa-palette' },
  education: { label: 'Education', icon: 'fa-chalkboard-user' },
};

/** The grades the website's Progress page sends with the career page (per course: average, results, % done). */
export function careerGrades(state: SavedState, catalog: CourseSummary[]) {
  const g = grades(state, catalog);
  const out: Record<string, { avg: number; tests: number; quizzes: number; progress: number }> = {};
  for (const s of g.subjects) {
    if (!s.courseId) continue;
    const enr = state.enrollments.find((e) => e.courseId === s.courseId);
    out[s.courseId] = { avg: s.average, tests: s.nTests, quizzes: s.nQuizzes, progress: Math.max(0, Math.min(100, Math.round(enr?.progress ?? 0))) };
  }
  return out;
}

export function loadCareer(api: EschoolApi, state: SavedState | null, catalog: CourseSummary[]) {
  if (state && catalog.length) return api.old<CareerState>('/api/career/me', { method: 'POST', body: { grades: careerGrades(state, catalog) } });
  return api.old<CareerState>('/api/career/me');
}

/** scoresFrom() + resultFromScores() from the website's interest test. */
export function testResult(answers: (number | null)[]) {
  const scores: Record<string, number> = {};
  answers.forEach((a, i) => {
    if (a == null || !QUESTIONS[i]) return;
    const t = QUESTIONS[i].options[a].careerType;
    scores[t] = (scores[t] || 0) + 1;
  });
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const withCareers = ranked.filter(([cat]) => EXPLORE.some((c) => c.category === cat));
  const field = withCareers.length ? withCareers[0][0] : null;
  const matches = field ? EXPLORE.filter((c) => c.category === field).sort((a, b) => parseFloat(b.growth) - parseFloat(a.growth)) : [];
  return { scores, ranked, topField: ranked[0][0], field, matches };
}
export type SavedTest = { scores: Record<string, number>; topField: string; field: string | null; careerId: number | null; date: string };

export const savedKey = (email: string) => `savedCareers_${email}`;
export const resultKey = (email: string) => `careerTestResult_${email}`;
