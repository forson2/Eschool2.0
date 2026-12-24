import { ApiError } from '@eschool/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useSession } from '@/lib/session';

/**
 * The admin area: the old admin pages' data (the same addresses, /api/admin/...), and small helpers shared by the
 * admin screens. Every change an admin makes is written to the old admin log by the server, as before.
 */

export type Role = 'student' | 'teacher' | 'parent' | 'admin';
export const ROLE_WORD: Record<string, string> = { student: 'Learner', teacher: 'Teacher', parent: 'Parent', admin: 'Admin' };
/** Help & Support ticket kinds, as the old pages named them. */
export const CAT_WORD: Record<string, string> = {
  academic: 'Learning', technical: 'Technical', billing: 'Billing', payments: 'Payments', account: 'Account', safety: 'Safety', other: 'Other',
  courses: 'Courses', general: 'General', feedback: 'Feedback', content: 'Content', teaching: 'Teaching', family: 'Family',
};
export const ROLE_PLURAL: Record<string, string> = { student: 'Learners', teacher: 'Teachers', parent: 'Parents', admin: 'Admins' };

export type Badges = {
  support: number; support_new: number; support_urgent: number; payments: number; plan_payments: number; teaching_payments: number;
  messages: number; notifications: number; live: number; reviews: number;
};

export type Action = { key: string; level: 'red' | 'amber' | 'blue' | string; n: number; text: string; zero: string; href: string; since?: string | null; extra?: number };
export type Overview = {
  days: number; now: string;
  action: Action[];
  people: {
    learners: number; teachers: number; parents: number; admins: number; pro: number; parents_linked: number;
    active_today: number; active_week: number; active_before: number;
    new: Partial<Record<Role, number>>; new_before: Partial<Record<Role, number>>;
    admin_list: { name: string; last: string }[];
  } | null;
  signups: { days: string[]; series: Record<'student' | 'teacher' | 'parent', number[]> } | null;
  payments: {
    currency: string; confirmed: number; confirmed_before: number; confirmed_n: number; pending: number; pending_n: number;
    tutoring: number; tutoring_n: number; ending_7d: number; by_plan: Record<string, number>;
  } | null;
  live: { held: number; live_now: number; upcoming: number; avg_viewers: number; rating: number | null; sessions: number; tutoring_active: number } | null;
  resources: { count: number; new: number; views: number; new_viewers: number; storage: number; attention: number; missing: number; top: { title: string } | null } | null;
  engagement: { ep: number; quizzes: number; badges: number; messages: number; streaks: number } | null;
  support: {
    open: number; urgent: number; unanswered: number; resolved: number; reply_hours: number | null; oldest_unanswered: string | null;
    links: number; links_waiting: number; paused: number; suspended: number; deactivated: number;
  } | null;
  courses: { learners_with_courses: number; modules_done: number; not_started: number; total_modules: number; list: { id: string; name: string; started: number; avg: number; modules: number; country: string }[] } | null;
  careers: { chosen: number; unpicked: number; changed: number; top: { key: string; name: string; count: number }[] } | null;
  strategies: { users: number; reviews: number; spins: number; focus_minutes: number; list: { id: number; name: string; used: number; likes: number }[] } | null;
  countries: { count: number; ready: string[]; coming: string[]; list: { code: string; name: string; learners: number; teachers: number; parents: number; courses: string; n_courses: number }[] } | null;
  activity: { joined_today: number; log: { who: string; what: string; at: string; detail?: string }[] } | null;
  system: { db: number | null; uploads: number; signins_ok: number; signins_failed: number; payments_ready: boolean } | null;
};

export type PersonRow = {
  id: number; name: string; firstname: string; lastname: string; email: string; role: Role; country: string; avatar_url: string | null;
  status: 'active' | 'suspended' | 'deactivated' | string; plan: string; plan_active: boolean; plan_days_left: number | null;
  joined: string; last_active: string | null; device: string; flags: string[]; reported: boolean; inactive: boolean; active7: boolean;
  suspended_until: string | null; pays_for: number; google: boolean; phone: string;
};
export type PeopleList = {
  people: PersonRow[]; total: number; page: number; pages: number; me: number;
  counts: Record<string, number>; countries: { code: string; name: string }[];
};
export type Person = {
  id: number; name: string; firstname: string; lastname: string; email: string; role: Role; country: string; avatar_url: string | null;
  status: string; plan: string; plan_expires_at: string | null; google: boolean;
  suspension: { reason: string; until: string | null; by?: string } | null;
  stats: Record<string, number | null>;
  details: Record<string, string | number | null>;
  links: { id: number; name: string; role: string; relationship?: string }[];
  tickets: { id: number; subject: string; status: string; priority: string; created_at: string }[];
  log: { action: string; detail: string; at: string; admin?: string }[];
};

export type Ticket = {
  id: number; user_id: number; name: string; email: string; role: Role; subject: string; preview: string; category: string;
  priority: 'urgent' | 'high' | 'normal' | 'low' | string; status: string; created_at: string; last_at: string; replies: number;
  needs: boolean; new: boolean; waiting_on_person: boolean; waiting_since: string | null; seen_reply: boolean; updated_by_person: boolean;
};
export type TicketEvent = { at: string; kind: string; text: string; type: 'msg' | 'note' | 'event' | string; who: 'person' | 'admin' | string; by?: string };
export type TicketFull = Ticket & { events: TicketEvent[]; others: Ticket[] };

export type Announcement = {
  id: number; audience: string; audience_label: string; kind: string; title: string; message: string; link: string | null; link_label: string | null;
  recipients: number; seen: number; by: string; created_at: string; withdrawn_at: string | null; target_name: string | null;
};

export type LogItem = { id: number; action: string; admin: string; admin_id: number; at: string; detail: string; target_id: number | null; type: string };

const SUBJECT: Record<string, string> = { math: 'Mathematics', english: 'English', kiswahili: 'Kiswahili', science: 'Science', csl: 'CSL' };
/** A live class's subject key as its name ("math" → "Mathematics"). */
export const subjectName = (s: string) => SUBJECT[s] ?? (s ? s[0].toUpperCase() + s.slice(1) : '');

/** "KES 1,500". */
export const kes = (n: number | null | undefined, cur = 'KES') => `${cur} ${Math.round(Number(n || 0)).toLocaleString('en-KE')}`;
export const num = (n: number | null | undefined) => Number(n || 0).toLocaleString('en-KE');
export const plural = (n: number, w: string, ws = `${w}s`) => `${num(n)} ${n === 1 ? w : ws}`;
export function bytes(n: number | null | undefined): string {
  const b = Number(n || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(0)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

/** The old dates come as ISO ("...Z") or SQLite style ("2026-12-24 14:35:38", UTC). */
export function when(v?: string | null): Date | null {
  if (!v) return null;
  const s = /T/.test(v) ? v : `${v.replace(' ', 'T')}Z`;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function ago(v?: string | null, now = Date.now()): string {
  const d = when(v);
  if (!d) return '';
  const s = Math.max(0, (now - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`;
  return day(v);
}
export const day = (v?: string | null) =>
  when(v)?.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' }) ?? '';
export const dayTime = (v?: string | null) =>
  when(v)?.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' }) ?? '';
export const initials = (n: string) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
/** "+12%" against the period before (null when there is nothing to compare). */
export function change(now: number, before: number): { text: string; up: boolean } | null {
  if (!before && !now) return null;
  if (!before) return { text: 'new', up: true };
  const p = Math.round(((now - before) / before) * 100);
  return { text: `${p > 0 ? '+' : ''}${p}%`, up: p >= 0 };
}
export const errText = (e: unknown, what: string) => (e instanceof ApiError ? e.message : `Couldn’t ${what}. Check your connection and try again.`);

/**
 * Loads one admin address, again when the screen comes back into view and on pull to refresh. `now` is the time of
 * the last load (for "3 min ago" without reading the clock while drawing).
 */
export function useAdmin<T>(path: string | null) {
  const { api } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(0);
  const first = useRef(true);
  const load = useCallback(
    () =>
      path
        ? api
            .old<T>(path)
            .then((d) => {
              setData(d);
              setNow(Date.now());
              setError(null);
            })
            .catch((e) => setError(errText(e, 'load this')))
        : Promise.resolve(),
    [api, path],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void load();
    }, [load]),
  );
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);
  return { data, setData, error, load, refresh, refreshing, now };
}

/** Sends a change to an admin address (POST unless given), as JSON. */
export function useAdminSend() {
  const { api } = useSession();
  return useCallback(
    <T = { success?: boolean; message?: string }>(path: string, body?: unknown, method: 'POST' | 'PUT' | 'DELETE' | 'PATCH' = 'POST') =>
      api.old<T>(path, { method, body }),
    [api],
  );
}

/** An old admin link ("/admin-payments?tab=missed", "/admin_resources#all") as the app screen that has it. */
export function appPath(href: string, sidebar: { web: string; to: string }[]): string {
  const [base, query] = href.split('#')[0].split('?');
  const page = sidebar.find((p) => p.web === base);
  if (!page) return '/';
  return query ? `${page.to}?${query}` : page.to;
}
