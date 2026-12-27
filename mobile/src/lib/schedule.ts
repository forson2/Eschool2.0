/**
 * The schedule, as the website keeps it in the account: your events (once or repeating), lessons and live
 * classes, goal study time, marked days and study plans. Same endpoints and rules as the website's Schedule page.
 */
import type { EschoolApi } from '@eschool/shared';

import { nairobiDateKey } from '@/lib/learner';

export type Item = {
  type: 'event' | 'lesson' | 'live' | 'goal' | 'shared';
  id: number; title: string; kind?: string; kind_label: string; color: string;
  start: string; minutes: number; day: string; time?: string;
  location?: string; link?: string; notes?: string; subject?: string; teacher?: string;
  repeat?: 'none' | 'daily' | 'weekdays' | 'weekly'; repeat_until?: string; first_day?: string;
  status?: string; plan_id?: number | null; priority?: string; grade?: string; shared_with?: number[];
};
export type Mark = { id: number | string; day: string; label: string; color: string; yearly?: boolean; goal?: boolean };
export type Plan = { id: number; name: string; color: string };
export type Schedule = {
  today: string; from: string; to: string; items: Item[]; marks: Mark[]; plans?: Plan[];
  plan_colors?: string[]; kinds: Record<string, { label: string; color: string }>; mark_colors: string[];
  /** a teacher's: the subjects to pick from, and the learners they teach privately (an event can be shared with them) */
  subjects?: string[]; learners?: { id: number; name: string }[];
};

export type Goal = {
  id: number; type: string; type_label: string; icon: string; unit: string; target: number; course: string | null; course_name: string | null;
  title: string; start_day: string; due_day: string; days_left: number; days_total: number; status: 'active' | 'achieved' | 'missed' | 'cancelled';
  value: number; value_text: string; pct: number; progress_text: string; plan_id?: number | null;
};
export type GoalType = { key: string; label: string; unit: string; min: number; max: number; default: number; icon: string; course: 'none' | 'optional' | 'required'; help: string };
export type Goals = { goals: Goal[]; types: GoalType[]; courses: { key: string; name: string; modules: number }[]; today: string; max_days: number };

export const REPEATS: [Item['repeat'], string][] = [['none', 'Once'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week']];

/** "2026-12-23" with n days added. */
export function addDays(key: string, n: number) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** Monday of the week of `key`. */
export function mondayOf(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return addDays(key, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7));
}
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayNum = (key: string) => Number(key.slice(8));
export function longDay(key: string, today = nairobiDateKey()) {
  if (key === today) return 'Today';
  if (key === addDays(today, 1)) return 'Tomorrow';
  if (key === addDays(today, -1)) return 'Yesterday';
  return new Date(key + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
}
/** 16:00 for 45 min -> "16:00 – 16:45" */
export function timeRange(it: Item) {
  const t = it.time || new Date(new Date(it.start).getTime() + 3 * 3600_000).toISOString().slice(11, 16);
  const [h, m] = t.split(':').map(Number);
  const end = h * 60 + m + (it.minutes || 60);
  return `${t} – ${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}
export const lengthText = (min: number) => (min < 60 ? `${min} min` : min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`);

/** The design kit's event colours (the server still sends its own; these replace them on screen). */
export const KIND_COLORS: Record<string, string> = {
  live: '#B3261E', lesson: '#0F766E', class: '#3B55D4', practical: '#0E6F86', exam: '#B4306B', deadline: '#8A5200',
  marking: '#6D3FC4', meeting: '#2B6E99', office: '#475569', personal: '#475569', study: '#3F6B1F',
};

export function loadSchedule(api: EschoolApi, from: string, to: string) {
  return api.old<Schedule>(`/api/teacher/schedule?from=${from}&to=${to}`).then((s) => {
    if (!s) return s;
    const kinds: Schedule['kinds'] = {};
    for (const [k, v] of Object.entries(s.kinds || {})) kinds[k] = { ...v, color: KIND_COLORS[k] ?? v.color };
    const items = (s.items || []).map((it) => (it.kind && KIND_COLORS[it.kind] ? { ...it, color: KIND_COLORS[it.kind] } : it));
    return { ...s, kinds, items };
  });
}

export type EventForm = {
  title: string; kind: string; day: string; start_time: string; minutes: number; repeat: Item['repeat']; repeat_until: string; location: string; notes: string; plan_id: number | null;
  /** a teacher's event also has these (the old teacher Schedule page) */
  subject: string; grade: string; link: string; share_with: number[];
};
export const blankEvent = (day: string, teacher = false): EventForm => ({
  title: '', kind: teacher ? 'class' : 'study', day, start_time: '16:00', minutes: 60, repeat: 'none', repeat_until: addDays(day, 28), location: '', notes: '', plan_id: null,
  subject: '', grade: '', link: '', share_with: [],
});
export const formFrom = (it: Item): EventForm => ({
  title: it.title, kind: it.kind || 'study', day: it.first_day || it.day, start_time: it.time || '16:00', minutes: it.minutes || 60,
  repeat: it.repeat || 'none', repeat_until: it.repeat_until || addDays(it.first_day || it.day, 28), location: it.location || '', notes: it.notes || '', plan_id: it.plan_id ?? null,
  subject: it.subject || '', grade: it.grade || '', link: it.link || '', share_with: it.shared_with ?? [],
});
/** What an event form sends: a learner's event has no subject, grade, link or sharing. */
export const eventBody = (v: EventForm, teacher: boolean) => {
  const { subject, grade, link, share_with, ...base } = v;
  const body = { ...base, repeat_until: v.repeat === 'none' ? '' : v.repeat_until };
  return teacher ? { ...body, plan_id: null, subject, grade, link: link.trim(), share_with } : body;
};
