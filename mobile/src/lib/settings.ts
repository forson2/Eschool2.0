/**
 * Settings: the same endpoints and rules as the website's Settings page (the old code answers them),
 * with the website's labels and choices so both say the same thing.
 */
import { ApiError, type EschoolApi } from '@eschool/shared';
import { Platform } from 'react-native';

// ---------------------------------------------------------------- profile

export type Details = {
  firstname: string;
  lastname: string;
  email: string;
  country: string;
  role: string;
  date_of_birth: string;
  bio: string;
  school: string;
  grade_level: string;
  dream_career: string;
  career_area: string;
  fav_subjects: string;
  learning_goal: string;
  study_time: string;
  timezone: string;
  career_change_after: string | null;
  updated_at: string | null;
};

export const GRADES = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'Form 1', 'Form 2', 'Form 3', 'Form 4', 'Other'];

export const CAREER_AREAS: [string, string][] = [
  ['science_health', 'Science & Health'], ['tech_engineering', 'Technology & Engineering'], ['business', 'Business & Money'],
  ['arts_design', 'Arts, Design & Media'], ['education', 'Teaching & Education'], ['law_public', 'Law & Public Service'],
  ['agri_environment', 'Farming & Environment'], ['sports_media', 'Sports & Entertainment'], ['not_sure', "I'm not sure yet"],
];
export const LEARNING_GOALS: [string, string][] = [
  ['top_class', 'Be top of my class'], ['pass_exams', 'Pass my exams well'], ['new_skills', 'Learn new skills'],
  ['university', 'Get ready for university / college'], ['explore_careers', 'Find the right career for me'],
];
export const STUDY_TIMES: [string, string][] = [
  ['early_morning', 'Early morning (before 7am)'], ['morning', 'Morning'], ['afternoon', 'Afternoon'],
  ['evening', 'Evening'], ['night', 'Night (after 9pm)'],
];
export const CAREER_IDEAS = ['Doctor', 'Nurse', 'Pharmacist', 'Engineer', 'Software developer', 'Data scientist', 'Pilot', 'Architect',
  'Accountant', 'Entrepreneur', 'Lawyer', 'Teacher', 'Journalist', 'Graphic designer', 'Musician', 'Farmer / Agronomist',
  'Vet', 'Scientist', 'Footballer', 'Content creator'];
export const AREA_TIPS: Record<string, string> = {
  science_health: 'Biology, Chemistry and Mathematics open the door to most health careers.',
  tech_engineering: 'Mathematics, Physics and Computer Science are the core of tech and engineering.',
  business: 'Mathematics, Business and English help most in business and finance.',
  arts_design: 'Art & Design, English and Computer Science build a strong creative portfolio.',
  education: 'English and the subjects you would love to teach are the best place to start.',
  law_public: 'English, History and strong writing are key for law and public service.',
  agri_environment: 'Biology, Agriculture, Geography and Chemistry are a great base.',
  sports_media: 'Keep your grades strong too: English and Biology help in sports science and media.',
  not_sure: "That's okay! Try lots of subjects and look around Career growth for ideas.",
};
export const STUDY_TIPS: Record<string, string> = {
  early_morning: 'Early bird: your fresh morning brain is great for Maths and new topics.',
  morning: 'Mornings are great for hard topics, so try a module before other things.',
  afternoon: 'Afternoons suit practice: quizzes and revision work well.',
  evening: 'Evenings are good for revision and the Daily Quiz Test.',
  night: 'Night owl? Keep sessions short and still get enough sleep.',
};

export const labelOf = (list: [string, string][], key: string) => list.find((x) => x[0] === key)?.[1] ?? '';

export async function loadDetails(api: EschoolApi) {
  const d = await api.old<{ details: Details; subjects: string[] }>('/api/profile/details');
  return { details: d.details, subjects: d.subjects };
}

/** Saves the fields that changed. A rejected field comes back in `errors` (the old messages). */
export async function saveDetails(api: EschoolApi, changes: Partial<Details>) {
  try {
    await api.old('/api/profile/details', { method: 'POST', body: changes });
    return { ok: true as const };
  } catch (e) {
    if (e instanceof ApiError) {
      const errors = ((e.body as { errors?: Record<string, string> } | null)?.errors) ?? {};
      return { ok: false as const, message: e.message, errors };
    }
    return { ok: false as const, message: 'Something went wrong. Please try again.', errors: {} };
  }
}

// ---------------------------------------------------------------- notifications

export type NotifPrefs = { prefs: Record<string, boolean>; categories: { key: string; desc: string }[]; total: number; unread: number };

export const NOTIF_TITLES: Record<string, string> = {
  messages: 'Messages', announcements: 'Announcements', followers: 'Friends', achievements: 'Achievements',
  goals: 'Goals', tutoring: 'Private teaching', reviews: 'Reviews',
};
export const notifTitle = (key: string) => NOTIF_TITLES[key] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

// ---------------------------------------------------------------- privacy

export type Privacy = {
  profile_visibility: 'everyone' | 'friends' | 'teachers' | 'private';
  messages_from: 'everyone' | 'following' | 'teachers';
  show_on_leaderboard: boolean;
  searchable: boolean;
  show_progress: boolean;
  show_achievements: boolean;
  show_rank: boolean;
  show_streak: boolean;
  show_follow_counts: boolean;
};

export type Permission = { key: string; label: string; allowed: boolean };
export type ParentLink = {
  link_id: number;
  name: string;
  avatar_url: string | null;
  relationship: string | null;
  linked_on?: string;
  requested_on?: string;
  pending: { key: string; label: string }[];
  permissions: Permission[];
  history: { text: string; at: string; by: string; on: string }[];
};
export type PrivacyData = { privacy: Privacy; parents: ParentLink[]; requests: ParentLink[]; role: string };

export const VISIBILITY: [Privacy['profile_visibility'], string, string][] = [
  ['everyone', 'Everyone on Eschool', 'Learners and teachers can open your profile. Below, choose which parts they see.'],
  ['friends', 'Only my friends (and my parents)', 'Other learners see a short card with an Add friend button.'],
  ['teachers', 'Teachers and my parents', 'Other learners see a short card with an Add friend button.'],
  ['private', 'Only me (and my linked parents)', 'Nobody else can open your profile.'],
];
export const MESSAGES_FROM: [Privacy['messages_from'], string, string][] = [
  ['everyone', 'Everyone', 'Any learner or teacher can message you.'],
  ['following', 'My friends', 'People you follow, plus teachers and your linked parents.'],
  ['teachers', 'Only teachers and my parents', "Other learners can't start a chat with you."],
];
export const PROFILE_PARTS: [keyof Privacy, string, string][] = [
  ['show_progress', 'Level and EP', 'Your level, total EP and how close you are to the next level.'],
  ['show_achievements', 'Achievements and badges', 'The achievements you have earned and your achievements count.'],
  ['show_rank', 'Monthly rank', 'Your place on this month\'s leaderboard, e.g. "#4 this month".'],
  ['show_streak', 'Quiz streak', 'How many days in a row you have passed a quiz.'],
  ['show_follow_counts', 'Friends', 'How many friends you have, and who they are.'],
];
/** The website's "Make my account private" button sets exactly these. */
export const LOCK_DOWN: Partial<Privacy> = { profile_visibility: 'teachers', messages_from: 'teachers', searchable: false, show_on_leaderboard: false };

// ---------------------------------------------------------------- account & security

export type Device = { id: number; label: string; kind: string; this: boolean; created_at: string; last_seen: string; forgotten: boolean; google: boolean };
export type AccountEvent = { kind: string; detail: string; n: number; at: string };
export type Security = {
  checks: { key: string; ok: boolean; label: string }[];
  score: number;
  total: number;
  password: { has: boolean; score: number | null; set_at: string | null };
  devices: Device[];
  events: AccountEvent[];
  details: { eschool_id: string; role: string; joined: string | null; signs_in: string; plan: string; email: string };
  backup: { email: string; verified: boolean; pending: boolean };
  reauth: boolean;
  mail_ready: boolean;
};

/** The website's wording for each kind of account event. */
export function eventText(e: AccountEvent): { text: string; tag?: string; warn?: boolean } {
  switch (e.kind) {
    case 'signin': return { text: `Signed in · ${e.detail}` };
    case 'signin_new': return { text: `Signed in · ${e.detail}`, tag: 'New device', warn: true };
    case 'failed': return { text: 'Wrong password typed' + (e.detail ? ` · ${e.detail}` : ''), tag: e.n > 1 ? `${e.n} tries` : undefined, warn: e.n >= 3 };
    case 'password': return { text: 'Password changed' };
    case 'password_reset': return { text: 'Password reset with an email link' };
    case 'email': return { text: `Email changed to ${e.detail}` };
    case 'backup_on': return { text: `Backup email added · ${e.detail}` };
    case 'backup_off': return { text: 'Backup email removed' };
    case 'device_out': return { text: `Signed out ${e.detail}` };
    case 'others_out': return { text: 'Signed out all other devices' };
    case 'deactivated': return { text: 'Account deactivated' };
    default: return { text: 'Account activity' };
  }
}

/** "Just now", "5 min ago", "Yesterday at 14:05", "3 Dec at 09:12". */
export function when(iso: string | null | undefined, now = new Date()) {
  if (!iso) return '';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.round((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (day === today) return `Today at ${time}`;
  if (today - day === 86400000) return `Yesterday at ${time}`;
  const month = d.toLocaleString('en-GB', { month: 'short' });
  return `${d.getDate()} ${month}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''} at ${time}`;
}

/** The same, for the middle of a sentence ("Changed today at 09:12"). */
export const whenLower = (iso: string | null | undefined) => {
  const w = when(iso);
  return w.charAt(0).toLowerCase() + w.slice(1);
};

export const deviceIcon = (kind: string) => (kind === 'phone' || kind === 'tablet' || kind === 'app' ? 'device' : 'laptop') as 'device' | 'laptop';

/** Your data as a file: shared on a phone, downloaded in a browser. */
export async function exportData(api: EschoolApi, freshToken: () => Promise<string | null>, baseUrl: string) {
  const token = await freshToken();
  const res = await fetch(baseUrl + '/api/privacy/export', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!res.ok) throw new Error('Your data could not be downloaded just now. Please try again.');
  const text = await res.text();
  const name = `eschool-data-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const FS = await import('expo-file-system/legacy');
  const Sharing = await import('expo-sharing');
  const path = (FS.cacheDirectory ?? '') + name;
  await FS.writeAsStringAsync(path, text);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(path, { mimeType: 'application/json', dialogTitle: 'Your Eschool data' });
  void api;
}
