/**
 * Activities: the courses page's short games and challenges (the ACTIVITIES script in templates/Learner/courses.html).
 * Results and notes are kept where the website keeps them, `activity.<name>.<email>` in the saved data, so both
 * show the same history; finishing one asks the server for its small EP reward (once per activity a day).
 */
import type { EschoolApi } from '@eschool/shared';

import type { IconName } from '@/components/Icon';
import type { Question } from '@/lib/courses';

export type ActivityId = 'lucky' | 'braindump' | 'pitch' | 'muddy' | 'charades' | 'tps';
export type Who = 'solo' | 'friends' | 'both';
export type Activity = { id: ActivityId; title: string; icon: IconName; color: string; who: Who; time: string; desc: string };

export const ACTIVITIES: Activity[] = [
  { id: 'lucky', title: 'Lucky Dip', icon: 'gift', color: '#f59e0b', who: 'solo', time: '3 min',
    desc: 'Pull a surprise question out of the box and answer it before the 20-second timer runs out. Faster answers score more.' },
  { id: 'braindump', title: 'Brain Dump', icon: 'bulb', color: '#8b5cf6', who: 'solo', time: '5 min',
    desc: 'Before revising a topic, write everything you remember in 3 minutes. Then check what you missed. It builds strong memory.' },
  { id: 'pitch', title: '2-Minute Pitch', icon: 'megaphone', color: '#ef4444', who: 'both', time: '2 min',
    desc: 'Explain a topic in 120 seconds as if selling it to someone who knows nothing about it. Send it to a friend for feedback.' },
  { id: 'muddy', title: 'Muddiest Point', icon: 'target', color: '#0ea5e9', who: 'solo', time: '2 min',
    desc: 'Write down the one thing that confuses you most. It becomes your target for the next study session, or ask a friend.' },
  { id: 'charades', title: 'Learning Charades', icon: 'users', color: '#10b981', who: 'friends', time: '10 min',
    desc: 'Act out a topic without speaking while your team guesses. Two teams, one phone: pass it to the next actor.' },
  { id: 'tps', title: 'Think-Pair-Share', icon: 'message', color: '#4361ee', who: 'friends', time: '5 min',
    desc: 'Think about a question alone, send your idea to a friend, then write your best answer together.' },
];
export const WHO: Record<Who, string> = { solo: 'On your own', friends: 'With friends', both: 'Alone or with friends' };
export const activity = (id: string) => ACTIVITIES.find((a) => a.id === id);

// ---------------------------------------------------------------- content (from the server, made with the page's rules)

export type Topic = { title: string; course: string; module: number };
export type ActQuestion = Question & { course: string; module?: number };
export type Point = { t: string; sub: string };

export const getContent = (api: EschoolApi, course: string, questions = 120, topics = 150) =>
  api.old<{ questions: ActQuestion[]; topics: Topic[] }>(`/api/v1/courses/activities/content?course=${encodeURIComponent(course)}&questions=${questions}&topics=${topics}`);
export const getPoints = (api: EschoolApi, course: string, mi: number) =>
  api.old<{ name: string; points: Point[] }>(`/api/v1/courses/${encodeURIComponent(course)}/modules/${mi}/points`);

/** clean(): a module or heading name without emojis or a leading "Topic 1.2:". */
export const clean = (t: unknown) =>
  String(t ?? '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/^\s*(topic\s*)?[\d.]+\s*[:.)-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

export function shuffle<T>(a: T[]): T[] {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------- what's kept (per account)

export type LogEntry = { a: ActivityId; t: string; at: string };
export type Muddy = { id: string; c: string; m: number; mn: string; text: string; at: string; done: boolean; doneAt?: string };
export type Pitch = { c: string; topic: string; text: string; words: number; at: string };
export type CharadesSetup = { a: string; b: string; secs: number; rounds: number; c: string };

export type Store = {
  get<T>(name: string, fallback: T): T;
  set(name: string, value: unknown): Promise<void>;
};

/** load()/save() on the saved data: `activity.<name>.<email>`. */
export function makeStore(api: EschoolApi, items: Record<string, string | null>, email: string, userId: number): Store {
  const key = (n: string) => `activity.${n}.${email}`;
  return {
    get<T>(name: string, fallback: T): T {
      try {
        const v = JSON.parse(items[key(name)] ?? 'null');
        return v == null ? fallback : (v as T);
      } catch {
        return fallback;
      }
    },
    async set(name: string, value: unknown) {
      const v = JSON.stringify(value);
      items[key(name)] = v;
      await api.old('/api/storage', { method: 'POST', body: { user: userId, items: { [key(name)]: v } } });
    },
  };
}

/** logResult(): newest first, 40 kept; then the EP reward. Gives the EP the server gave (0 if already given today). */
export async function logResult(api: EschoolApi, store: Store, a: ActivityId, text: string): Promise<number> {
  const log = store.get<LogEntry[]>('log', []);
  await store.set('log', [{ a, t: text, at: new Date().toISOString() }, ...(Array.isArray(log) ? log : [])].slice(0, 40)).catch(() => {});
  try {
    const d = await api.old<{ ep?: number }>('/api/ep/activity', { method: 'POST', body: { activity: a } });
    return Number(d?.ep) || 0;
  } catch {
    return 0;
  }
}

export type Friend = { id: number; name: string; initials?: string; avatar_url?: string | null };
export const getFriends = async (api: EschoolApi) => (await api.old<{ success: boolean; friends?: Friend[] }>('/api/friends')).friends ?? [];
export const sendToFriend = (api: EschoolApi, friend: Friend, text: string) =>
  api.old<{ success: boolean; message?: string }>('/messages/send', { method: 'POST', body: { receiver_id: friend.id, text } });

export const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
