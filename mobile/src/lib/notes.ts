import { useEffect, useSyncExternalStore } from 'react';

import { pageByPath } from './pages';
import { getItem, setItem } from './storage';

/** A note (GET /api/notes), the same notes as the website's Notes button. */
export type Note = {
  id: number;
  title: string;
  /** Simple HTML from the website's editor (b, i, u, lists, line breaks). */
  body: string;
  preview: string;
  context_key: string;
  context_label: string;
  context_url: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
};

export type NoteContext = { key: string; label: string; url: string };

/** The old shell's page names, so a note written on Courses in the app shows under Courses on the website too. */
const PAGE_NAMES: Record<string, string> = {
  '/dashboard': 'Dashboard', '/courses': 'Courses', '/schedule': 'Schedule', '/careerD': 'Career', '/progres': 'Progress',
  '/progress': 'Progress', '/resources': 'Resources', '/resourses': 'Resources', '/live': 'Live classes', '/strategies': 'Learning strategies',
  '/messages': 'Messages', '/settings': 'Settings', '/support': 'Help & Support', '/profile': 'Profile', '/leaderboard': 'Leaderboard',
  '/points': 'Eschool Points', '/achievements': 'Achievements', '/plans': 'Plans', '/teachers': 'Teachers',
};
const SECTION: Record<string, string> = { course: 'Course', lesson: 'Lesson', quiz: 'Quiz', activity: 'Activity', resource: 'Resource', profile: 'Profile', chat: 'Messages' };

/** Which page a note belongs to, worked out from the app screen (its website address when it has one). */
export function noteContext(pathname: string): NoteContext {
  const page = pageByPath(pathname);
  const web = page?.web ?? (pathname === '/' ? '/dashboard' : pathname);
  const first = pathname.split('/').filter(Boolean)[0] ?? '';
  const label = PAGE_NAMES[web] ?? page?.label ?? SECTION[first] ?? 'This page';
  return { key: `page:${web}`, label: label.slice(0, 120), url: web };
}

/** The note's words as plain text, line by line (_note_text on the server). */
export function noteText(html: string): string {
  return (html || '')
    .replace(/<(br|\/div|\/p|\/li)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Text typed in the app as the website's note HTML (each line on its own line, nothing else). */
export function noteHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text.split('\n').map(esc).join('<br>');
}

/** The note has formatting from the website (bold, italics, underline or a list) that editing here would drop. */
export function hasFormatting(html: string): boolean {
  return /<(b|strong|i|em|u|ul|ol|li)>/i.test(html || '');
}

// ---------------------------------------------------------------- Settings: "Show the Notes button" (on by default)

const listeners = new Set<() => void>();
const shown: Record<string, boolean> = {};
const keyFor = (uid: number) => `settings.notesButton.${uid}`;

function emit() {
  for (const l of listeners) l();
}

/** Whether this learner shows the Notes button (kept on this phone, like the website keeps it in the browser). */
export function useNotesButton(uid: number | undefined): [boolean, (on: boolean) => void] {
  const k = uid ? keyFor(uid) : '';
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (k ? shown[k] ?? true : false),
  );
  useEffect(() => {
    if (!k || k in shown) return;
    getItem(k)
      .then((v) => {
        shown[k] = v !== 'off';
        emit();
      })
      .catch(() => {});
  }, [k]);
  const set = (on: boolean) => {
    if (!k) return;
    shown[k] = on;
    emit();
    void setItem(k, on ? 'on' : 'off');
  };
  return [value, set];
}
