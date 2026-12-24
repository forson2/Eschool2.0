import type { EschoolApi } from '@eschool/shared';

import type { IconName } from '@/components/Icon';

/**
 * The parent area. The old parent pages were drawn on the server from live data, so the app asks those pages for
 * the values they were drawn with (`api.page`) and draws its own screens from the same facts; everything they then
 * did with their scripts goes to the same old endpoints (/api/parent/...).
 */

export type CourseLine = { name: string; grade?: string; score?: number; progress: number; passed?: number; total?: number; idle?: boolean; last?: string };
export type Day = { day: string; ep: number; label: string; today?: boolean };
export type Prog = {
  avg_score: number; courses: CourseLine[]; days: Day[]; ep_7: number; ep_prev7: number; max_day: number; subjects: number;
  strongest?: CourseLine | null; weakest?: CourseLine | null; behind?: CourseLine | null;
};
export type Activity = {
  at: string; day: string; child_id: number; child_first: string; child_name: string; kind: string; text: string; sub?: string; ep?: number; time_ago: string;
};
export type DashChild = {
  id: number; first_name: string; full_name: string; initials: string; photo_url: string | null; grade: string; relationship: string; linked_since: string;
  last_active: string; updated_ago: string; can_see_grades: boolean; has_data: boolean; has_grade: boolean;
  rank: number | null; ep_month: number; ep_week: number; ep_total: number; level: number; level_progress: number;
  letter: string; score_pct: number | null; total_score: number | null; total_possible: number; average: number;
  quiz_streak: number; module_streak: number; modules_completed: number; quizzes_passed: number; courses_completed: number; assessments: number;
  avg_progress: number; prog: Prog | null; activity: Activity[]; week: { day: string; label: string; active: boolean }[];
};
export type CalendarEvent = { date: string; time?: string; kind: string; title: string; child?: string };
export type Dashboard = {
  parent: { first_name: string; full_name: string; avatar_url: string | null };
  stats: { children_count: number; teachers_count: number; pending_count: number; ranked_total: number; best_rank: number | null };
  performance: { avg_progress: number; has_data: boolean; overall_letter: string; overall_average: number };
  children: DashChild[];
  leaderboard: DashChild[];
  activities: Activity[];
  alerts: { child: string; icon: string; level: 'info' | 'warn' | 'bad' | 'good' | string; text: string }[];
  calendar_events: CalendarEvent[];
  today_key: string;
};

export type Goal = {
  id: number; child_id: number; title: string; status: 'active' | 'achieved' | 'rewarded' | 'missed' | 'cancelled' | string;
  pct: number; progress_text: string; days_left: number; reward?: string | null; bonus_points?: number; bonus_minutes?: number;
};
export type GoalsData = { children: { id: number; first_name: string; name: string; avatar_url?: string | null }[]; goals: Goal[] };

export const loadDashboard = (api: EschoolApi) => api.page<Dashboard>('/parent-dashboard');
export const loadGoals = (api: EschoolApi) => api.old<GoalsData>('/api/parent/goals');

/** The old dashboard's kinds of activity, with their icons. */
export const KIND: Record<string, { icon: IconName; label: string; bg: string; fg: string }> = {
  module: { icon: 'checkCircle', label: 'Module', bg: '#E3F6EE', fg: '#1F8A6A' },
  quiz: { icon: 'check', label: 'Quiz', bg: '#EAF0FF', fg: '#2F5BD8' },
  course: { icon: 'award', label: 'Course', bg: '#FFF6DA', fg: '#B7791F' },
  streak: { icon: 'flame', label: 'Streak', bg: '#FFEEE4', fg: '#C8602D' },
  done: { icon: 'checkCircle', label: 'Completed', bg: '#E3F6EE', fg: '#1F8A6A' },
  live: { icon: 'video', label: 'Live class', bg: '#EAF0FF', fg: '#2F5BD8' },
};
export const kindOf = (k: string) => KIND[k] ?? KIND.module;

const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "Today", "Yesterday" or the date, from the server's day (Nairobi), as the old feed labels its groups. */
export function dayLabel(day: string, today: string): string {
  if (!day) return 'Earlier';
  if (day === today) return 'Today';
  const y = new Date(`${today}T12:00:00`);
  y.setDate(y.getDate() - 1);
  if (day === keyOf(y)) return 'Yesterday';
  return new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
}

/** What a goal card says under its title, word for word from the old dashboard. */
export function goalLine(g: Goal): string {
  if (g.status === 'achieved') return `Reached · reward: ${g.reward || (g.bonus_points ? `+${g.bonus_points} points` : `+${g.bonus_minutes} min`)}`;
  const when = g.days_left <= 0 ? 'Ends today' : g.days_left === 1 ? 'Ends tomorrow' : `${g.days_left} days left`;
  return `${when} · ${g.progress_text}`;
}

export const pct = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
export const thousands = (n: number) => Number(n || 0).toLocaleString('en-US');

/** A short report of one child, as text: what the old report window's Download gave. */
export function reportText(c: DashChild): string {
  const lines = [
    `Eschool report: ${c.full_name}`,
    [c.grade, c.linked_since ? `Linked ${c.linked_since}` : ''].filter(Boolean).join(' · '),
    '',
    `Overall grade: ${c.letter}${c.has_grade ? ` (${c.score_pct}%)` : ''}`,
    `Total score: ${c.has_grade ? `${c.total_score} / ${c.total_possible}` : '-'}`,
    `Course progress: ${c.avg_progress}%`,
    `Monthly rank: ${c.rank ? `#${c.rank}` : '-'}`,
    `Modules passed: ${c.modules_completed} · Quizzes passed: ${c.quizzes_passed} · Courses finished: ${c.courses_completed}`,
    `Quiz streak: ${c.quiz_streak} · Module streak: ${c.module_streak}`,
    `EP: ${thousands(c.ep_total)} total, ${c.ep_month} this month (level ${c.level})`,
  ];
  if (c.prog?.courses.length) {
    lines.push('', 'Courses');
    for (const co of c.prog.courses) lines.push(`- ${co.name}: ${co.progress}%${co.grade ? ` · ${co.grade} (${co.score}%)` : ''}`);
  }
  return lines.join('\n');
}
