/**
 * Live classes, as the old Live Classes page (templates/Learner/live.html) works them out: the list from
 * /api/live-classes, which tab a class is in (live only once the teacher presses Go live), times in East Africa
 * Time, countdowns, reminders, and the subject names and icons.
 */
import type { IconName } from '@/components/Icon';

export type LiveClass = {
  id: number; teacher_id: number; teacher: string; title: string; subject: string; grade: string; description: string;
  topics: string[]; start: string; durationMin: number; platform: string; state: 'scheduled' | 'live' | 'ended';
  reminded: boolean; locked: '' | 'plan' | 'invite' | 'my_learners' | 'removed'; locked_message: string;
};
export type LiveList = { live_classes: LiveClass[]; subjects: Record<string, string>; server_time: string };
export type Status = 'live' | 'upcoming' | 'ended';
export type Tab = 'live' | 'upcoming' | 'reminders' | 'recent';

export const TZ = 'Africa/Nairobi';

const SUBJECTS: Record<string, { label: string; icon: IconName }> = {
  math: { label: 'Mathematics', icon: 'calculator' },
  english: { label: 'English', icon: 'book' },
  kiswahili: { label: 'Kiswahili', icon: 'language' },
  csl: { label: 'Community Service Learning', icon: 'hands' },
};
const niceName = (k: string) => {
  const s = String(k || '').replace(/[-_]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Other';
};
export function subjectOf(k: string, names?: Record<string, string>) {
  const known = SUBJECTS[k];
  return { label: known?.label ?? names?.[k] ?? niceName(k), icon: known?.icon ?? ('users' as IconName) };
}

export const startOf = (c: LiveClass) => new Date(c.start);
export const endOf = (c: LiveClass) => new Date(startOf(c).getTime() + (c.durationMin || 60) * 60000);
export function statusOf(c: LiveClass, now: number): Status {
  if (c.state === 'live') return 'live';
  if (c.state === 'ended' || now >= endOf(c).getTime()) return 'ended';
  return 'upcoming';
}

const fmtKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
export const dayKey = (d: Date) => fmtKey.format(d);
const dayDiff = (a: string, b: string) => {
  const x = a.split('-').map(Number);
  const y = b.split('-').map(Number);
  return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000);
};
export function dayLabel(d: Date, now: number) {
  const diff = dayDiff(dayKey(new Date(now)), dayKey(d));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return fmtDay.format(d);
}
export const timeOf = (d: Date) => fmtTime.format(d);
export const timeRange = (c: LiveClass) => `${fmtTime.format(startOf(c))} – ${fmtTime.format(endOf(c))} EAT`;
export function durationText(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h + (h === 1 ? ' hour' : ' hours') + (r ? ` ${r} min` : '');
}
export function countdown(ms: number) {
  const mins = Math.max(0, Math.ceil(ms / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** The status line on a card, as the old page wrote it. */
export function statusText(c: LiveClass, now: number): { text: string; tone: 'live' | 'soon' | 'later' | 'ended' } {
  const st = statusOf(c, now);
  if (st === 'live') return { text: endOf(c).getTime() > now ? `LIVE · ${countdown(endOf(c).getTime() - now)} left` : 'LIVE · running over', tone: 'live' };
  if (st === 'ended') return { text: 'Ended', tone: 'ended' };
  const ms = startOf(c).getTime() - now;
  if (ms <= 0) return { text: 'Starting soon', tone: 'soon' };
  if (ms <= 3600000) return { text: `Starts in ${countdown(ms)}`, tone: 'soon' };
  return { text: `In ${countdown(ms)}`, tone: 'later' };
}

export type Sorted = { live: LiveClass[]; upcoming: LiveClass[]; ended: LiveClass[]; reminded: LiveClass[] };
export function sortClasses(list: LiveClass[], now: number): Sorted {
  const live: LiveClass[] = [];
  const upcoming: LiveClass[] = [];
  const ended: LiveClass[] = [];
  for (const c of list) {
    const s = statusOf(c, now);
    if (s === 'live') live.push(c);
    else if (s === 'upcoming') upcoming.push(c);
    else if (endOf(c).getTime() >= now - 86400000) ended.push(c); // "Recently ended" = the last 24 hours
  }
  const by = (a: LiveClass, b: LiveClass) => startOf(a).getTime() - startOf(b).getTime();
  live.sort(by);
  upcoming.sort(by);
  ended.sort((a, b) => -by(a, b));
  return { live, upcoming, ended, reminded: [...live, ...upcoming].filter((c) => c.reminded) };
}

export type DayFilter = '' | 'today' | 'tomorrow' | 'week';
export function applyFilters(list: LiveClass[], o: { search: string; subject: string; day: DayFilter }, now: number, names?: Record<string, string>) {
  const q = o.search.trim().toLowerCase();
  const today = dayKey(new Date(now));
  return list.filter((c) => {
    if (o.subject && c.subject !== o.subject) return false;
    if (o.day) {
      const diff = dayDiff(today, dayKey(startOf(c)));
      if (o.day === 'today' && diff !== 0) return false;
      if (o.day === 'tomorrow' && diff !== 1) return false;
      if (o.day === 'week' && (diff < 0 || diff > 7)) return false;
    }
    if (q) {
      const hay = [c.title, c.teacher, c.description, subjectOf(c.subject, names).label, c.grade, ...(c.topics || [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export const LOCK_TITLE: Record<string, string> = {
  plan: 'Live classes are in Basic and Pro',
  removed: 'You were removed from this class',
  invite: 'This class is only for invited learners',
  my_learners: 'This class is only for invited learners',
};
