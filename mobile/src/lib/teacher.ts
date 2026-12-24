import type { EschoolApi } from '@eschool/shared';

/**
 * The teacher's data, from the same endpoints the old teacher pages used: /api/teacher/dashboard for the dashboard,
 * /api/tutoring/teacher (every family, with lessons and payments) and /api/tutor-profile for Lesson requests.
 * Times are East Africa Time, as on the old pages.
 */

export type Person = { id: number; name: string; first_name?: string; avatar_url?: string | null };
export type Session = {
  id: number; starts_at: string; minutes: number; status: string; topic?: string; link?: string; child_attended?: number | null;
  teacher_notes?: string; homework?: string; parent_rating?: number | null; parent_comment?: string; parent_report?: string;
};
export type Payment = { id: number; amount: number; sessions: number; status: string; created_at: string; decided_at?: string | null };
export type Eng = {
  id: number; status: string; subject: string; mode: string; mode_label: string; sessions_per_week: number; preferred_times?: string;
  start_date?: string; goals?: string; message?: string; rate?: number | null; session_minutes: number; created_at: string;
  responded_at?: string | null; ended_at?: string | null; self_paid?: boolean; teacher_note?: string;
  child: Person & { first_name: string }; parent: Person;
  sessions_paid: number; sessions_used: number; sessions_booked: number; sessions_left: number;
  attended?: number | null; avg_session_rating?: number | null; sessions?: Session[]; payments?: Payment[];
};
export type Profile = {
  exists?: boolean; headline?: string; bio?: string; subjects?: string; levels?: string; qualifications?: string; experience_years?: number | null;
  rate?: number | null; session_minutes?: number; mode?: string; location?: string; availability?: string; accepting?: number;
};
export type Ev = {
  type: 'event' | 'live' | 'lesson'; id: number; title: string; start: string; minutes: number; status?: string; link?: string;
  subject?: string; student?: string; topic?: string; tutoring_id?: number; color?: string;
};
export type ToRecord = { id: number; subject: string; student: string; start: string; outcome_label?: string };
export type Todo = { id: number; text: string; due: string | null; done: boolean };
export type Dashboard = {
  today: string;
  kpis: {
    earned: { month: number; last: number; this: number; total: number };
    lessons: { month: number; last: number; this: number };
    learners: { value: number; requests: number; awaiting_payment: number };
    to_book: { value: number; booked: number };
    rating: { value: number; count: number; new7: number };
    unread: { value: number; people: number };
    pending: { value: number; count: number };
    live_upcoming: number;
  };
  chart: { days: string[]; earnings: number[]; lessons: number[]; requests: number[] };
  months: { month: string; amount: number }[];
  todays: Ev[];
  schedule: Ev[];
  upcoming?: Ev[];
  attention: { kind: string; icon: string; title: string; text: string; href?: string; start?: string }[];
  todos: Todo[];
  score: { score: number | null; score_parts?: Record<string, number>; score_reasons?: string[]; experience_label?: string } | null;
  tutoring: { pending: Eng[]; engagements: Eng[]; to_record: ToRecord[]; profile?: Profile };
  feed: { text: string; at: string; icon?: string; color?: string }[];
  ratings: {
    avg: number; count: number; dist: number[]; new7: number;
    latest: { name: string; stars: number; comment?: string; at: string }[];
  };
};

export const loadDashboard = (api: EschoolApi) => api.old<Dashboard>('/api/teacher/dashboard');
export const loadTeaching = (api: EschoolApi) =>
  Promise.all([
    api.old<{ engagements: Eng[] }>('/api/tutoring/teacher'),
    api.old<{ profile?: Profile }>('/api/tutor-profile').catch(() => ({ profile: {} as Profile })),
  ]).then(([t, p]) => ({ eng: t.engagements ?? [], profile: p.profile ?? {} }));

export const LENGTHS = [30, 45, 60, 90, 120];
export const LESSON_MIN = 50;
export const LESSON_MAX = 100000;
const TZ = 'Africa/Nairobi';

export const money = (n: number | null | undefined) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;
export const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
export const initials = (n: string) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** A date from the old API (with or without a zone; no zone means UTC). */
export function dt(iso?: string | null): Date | null {
  if (!iso) return null;
  const s = String(iso).replace(' ', 'T');
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) || s.length <= 10 ? s : s + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}
export const fmt = (iso: string | null | undefined, o: Intl.DateTimeFormatOptions) => {
  const d = dt(iso);
  return d ? d.toLocaleString('en-GB', { timeZone: TZ, ...o }) : '';
};
/** 24 Dec 2026 */
export const day = (iso?: string | null) => fmt(iso, { day: 'numeric', month: 'short', year: 'numeric' });
/** Thu, 24 Dec, 17:00 */
export const full = (iso?: string | null) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const hm = (iso?: string | null) => fmt(iso, { hour: '2-digit', minute: '2-digit', hour12: false });
/** The day (YYYY-MM-DD) a time falls on in East Africa. */
export const dayKey = (iso?: string | null) => {
  const d = dt(iso);
  return d ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) : '';
};
export function ago(iso?: string | null): string {
  const d = dt(iso);
  if (!d) return '';
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  const n = Math.round(m / 1440);
  return n === 1 ? 'yesterday' : n < 30 ? `${n} days ago` : day(iso);
}
export function until(iso: string): string {
  const m = Math.round(((dt(iso)?.getTime() ?? 0) - Date.now()) / 60000);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  if (m < 1440) return `in ${Math.round(m / 60)} h`;
  const d = Math.round(m / 1440);
  return d === 1 ? 'tomorrow' : `in ${d} days`;
}

/** The old dashboard's comparison with last month ("▲ 20% vs last month"). */
export function trend(now: number, before: number): { text: string; tone?: 'up' | 'down' } {
  if (!before && !now) return { text: 'No change from last month' };
  if (!before) return { text: '▲ new vs last month', tone: 'up' };
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return { text: 'Same as last month' };
  return { text: `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}% vs last month`, tone: p > 0 ? 'up' : 'down' };
}

export const scoreWord = (s: number) => (s >= 8.5 ? 'Excellent' : s >= 7 ? 'Very good' : s >= 5.5 ? 'Good' : s >= 4 ? 'Getting there' : 'Just starting');

/** Every event of the week, without the ones listed twice (schedule and upcoming), in time order. */
export function allEvents(d: Dashboard): Ev[] {
  const seen = new Set<string>();
  const out: Ev[] = [];
  for (const x of [...(d.schedule || []), ...(d.upcoming || [])]) {
    const k = x.type + x.id;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  }
  return out.sort((a, b) => (dt(a.start)?.getTime() ?? 0) - (dt(b.start)?.getTime() ?? 0));
}
export const isOn = (x: { status?: string }) => !['completed', 'missed'].includes(x.status ?? '');
/** The old colours: live red, lesson green, own events indigo, done grey, missed amber. */
export function evColor(x: Ev): string {
  if (x.status === 'completed') return '#94a3b8';
  if (x.status === 'missed' || x.status === 'review') return '#f59e0b';
  return x.type === 'live' ? '#ef4444' : x.type === 'lesson' ? '#10b981' : '#6366f1';
}
export const evTitle = (x: Ev) => (x.type === 'lesson' ? `${x.subject}${x.student ? ` · ${x.student}` : ''}` : x.title);

/** A lesson that has passed but has no report yet. */
export const needsReport = (s: Session, now: number) => {
  const d = dt(s.starts_at);
  return s.status === 'scheduled' && !!d && d.getTime() + (s.minutes || 60) * 60000 < now;
};
export const listOf = (v?: string) => {
  try {
    const x = JSON.parse(v || '[]');
    return Array.isArray(x) ? (x as string[]) : [];
  } catch {
    return [];
  }
};
/** Tomorrow in East Africa (YYYY-MM-DD), for the first day a lesson can be booked. */
export const tomorrow = () => dayKey(new Date(Date.now() + 864e5).toISOString());
