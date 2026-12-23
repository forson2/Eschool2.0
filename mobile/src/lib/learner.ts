/**
 * The learner's home data, worked out exactly as the old dashboard did (templates/Learner/dashboard.html).
 * The website keeps course progress and streaks in the browser and saves them to the server
 * (/api/storage, under keys like "myCoursesData_<email>"); the app reads the same saved copy.
 */
import type { LearnerShell } from '@eschool/shared';

import { COURSES, courseById } from '@/constants/courses';

export type Enrollment = {
  courseId: string;
  enrolled?: boolean;
  progress: number;
  completed: unknown[];
  currentModule: number;
};

export type StarterStep = { key: string; title: string; hint: string; icon: string; url: string; ep: number; done: boolean };
export type Starter = { success: boolean; all_done: boolean; just_finished: boolean; done: number; new_ep: number; steps: StarterStep[] };

export type FollowStats = { success: boolean; friends: number; friends_followers: number; friend_requests: number };

export type Person = {
  id: number;
  name: string;
  initials: string;
  avatar_url: string | null;
  followers_count: number;
  follows_me: boolean;
  following: boolean;
  request_id: number | null;
  role: string;
  state: 'none' | 'sent' | 'received' | 'friends' | string;
};

export type Relationship = { state: Person['state']; following: boolean; request_id: number | null; friends_count: number };

export type Notification = {
  id: number;
  title: string;
  message: string;
  icon: string | null;
  color: string | null;
  read: boolean;
  time: string;
  action: string | null;
  ref_id: number | null;
  request_status: 'pending' | 'accepted' | 'declined' | 'cancelled' | null;
  from_user_id: number | null;
  link: string | null;
  link_label: string | null;
};

type Items = Record<string, string | null>;

function readJson<T>(items: Items, key: string): T | null {
  const raw = items[key];
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** loadMyCourses(): enrollments for courses the catalog knows (in the learner's country), with defaults filled in. */
export function myCourses(items: Items, shell: LearnerShell): Enrollment[] {
  const list = readJson<unknown>(items, `myCoursesData_${shell.email}`);
  if (!Array.isArray(list)) return [];
  const allowed = shell.course_ids;
  return list
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
    .filter((e) => {
      const c = courseById(String(e.courseId));
      return !!c && (!Array.isArray(allowed) || allowed.includes(c.id));
    })
    .map((e) => ({
      ...e,
      courseId: String(e.courseId),
      completed: Array.isArray(e.completed) ? e.completed : [],
      currentModule: Number(e.currentModule) || 0,
      progress: Number(e.progress) || 0,
    })) as Enrollment[];
}

/** Today's date in Nairobi as YYYY-MM-DD (the old pages count days in Nairobi time). */
export function nairobiDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Module streak: days in a row finishing a module; 0 once a whole day passes without one. */
export function moduleStreak(items: Items, email: string): number {
  const d = readJson<{ currentStreak?: number; lastModuleDate?: string | null }>(items, `moduleStreakData_${email}`);
  if (!d || typeof d !== 'object') return 0;
  if (!d.lastModuleDate) return d.currentStreak || 0;
  return daysBetween(d.lastModuleDate, nairobiDateKey()) > 1 ? 0 : d.currentStreak || 0;
}

export type HomeStats = { activeCourses: number; avgProgress: number; moduleStreak: number };

/** updateDashboardStats() */
export function homeStats(items: Items, shell: LearnerShell): HomeStats {
  const enrolled = myCourses(items, shell);
  const total = enrolled.reduce((s, e) => s + (e.progress || 0), 0);
  return {
    activeCourses: enrolled.length,
    avgProgress: enrolled.length ? Math.round(total / enrolled.length) : 0,
    moduleStreak: moduleStreak(items, shell.email),
  };
}

/** renderMyCourses(): enrolled courses, most progress first. */
export function coursesToShow(items: Items, shell: LearnerShell) {
  return myCourses(items, shell)
    .filter((e) => e.enrolled !== false)
    .sort((a, b) => (b.progress || 0) - (a.progress || 0))
    .map((e) => ({ enrollment: e, course: courseById(e.courseId)! }));
}

/** getStatusBadge() */
export function courseStatus(progress: number): 'Completed' | 'In progress' | 'Not started' {
  return progress >= 100 ? 'Completed' : progress > 0 ? 'In progress' : 'Not started';
}

/** The greeting for the time of day, on the learner's own clock (as the old page did). */
export function timeGreeting(date = new Date()): string {
  const h = date.getHours();
  return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

/** The friend button for a person (relButton() on the old page). */
export function friendButton(state: Person['state']): { label: string; kind: 'add' | 'requested' | 'accept' | 'friends' } | null {
  if (state === 'friends') return { label: 'Friends', kind: 'friends' };
  if (state === 'sent') return { label: 'Requested', kind: 'requested' };
  if (state === 'received') return { label: 'Accept', kind: 'accept' };
  if (state === 'none') return { label: 'Add friend', kind: 'add' };
  return null;
}

export { COURSES };
