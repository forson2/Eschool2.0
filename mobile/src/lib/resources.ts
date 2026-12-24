/**
 * Eschool's resources (videos, notes, past papers...), as the old Resources page shows them
 * (templates/Learner/resourses.html): the same list, search, grades, sorting, Saved, likes and views,
 * from the same endpoints (/api/resources...). Files are opened with a signed link (/api/v1/files/sign),
 * because the phone's players can't send the sign-in token themselves.
 */
import type { EschoolApi } from '@eschool/shared';

import type { IconName } from '@/components/Icon';
import { API_URL } from '@/lib/config';
import { palette } from '@/constants/theme';

export type Resource = {
  id: number; title: string; description: string | null; category: string | null; type: string | null;
  file_name: string; file_size: number | null; file_category: string | null; file_extension: string | null;
  difficulty: string | null; views: number; views_count?: number; likes: number; likes_count?: number;
  duration: string | null; pages: number | null; thumbnail_url: string | null; upload_date: string | null;
  liked_by_current_user: boolean; saved_by_current_user?: boolean; file_url: string;
};
export type ResourceList = {
  resources: Resource[]; total: number; has_more: boolean; offset: number;
  counts: { all: number; saved: number } | null;
};
export type Tab = 'all' | 'videos' | 'documents' | 'images' | 'audio' | 'saved';
export type Sort = 'newest' | 'popular' | 'liked' | 'oldest' | 'largest' | 'smallest';
export type Kind = 'video' | 'audio' | 'image' | 'pdf' | 'doc' | 'other';

export const PAGE_SIZE = 24;

export const TABS: { value: Tab; label: string; icon: IconName }[] = [
  { value: 'all', label: 'All', icon: 'grid' },
  { value: 'videos', label: 'Videos', icon: 'play' },
  { value: 'documents', label: 'Documents', icon: 'fileText' },
  { value: 'images', label: 'Images', icon: 'image' },
  { value: 'audio', label: 'Audio', icon: 'headphones' },
  { value: 'saved', label: 'Saved', icon: 'bookmark' },
];

export const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'popular', label: 'Most viewed' },
  { value: 'liked', label: 'Most liked' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest files' },
  { value: 'smallest', label: 'Smallest files' },
];

export const GRADES = [{ value: '', label: 'All grades' }, ...Array.from({ length: 11 }, (_, i) => ({ value: `grade-${i + 1}`, label: `Grade ${i + 1}` }))];

/** The old page's names for the course values the upload form stores ("programming" shows as Physics, "arts" as Chemistry). */
const COURSE_LABELS: Record<string, string> = {
  mathematics: 'Mathematics', science: 'Science', programming: 'Physics', business: 'Business',
  arts: 'Chemistry', languages: 'Languages', general: 'General',
};
const cap = (v: string) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : '');
export const courseLabel = (v?: string | null) => {
  const s = String(v || '').toLowerCase();
  return COURSE_LABELS[s] || cap(s);
};
export const levelLabel = (v?: string | null) => {
  const s = String(v || '').toLowerCase().trim();
  const m = s.match(/^grade[-_ ]?(\d{1,2})$/);
  return m ? `Grade ${m[1]}` : cap(s);
};

export const fileExt = (r: Resource) => {
  const e = String(r.file_extension || '').replace(/^\./, '').toLowerCase();
  if (e) return e;
  const src = String(r.file_url || r.file_name || '').toLowerCase().split('?')[0];
  return src.includes('.') ? src.split('.').pop() || '' : '';
};

const EXT_KIND: Record<string, Kind> = {
  mp4: 'video', mov: 'video', webm: 'video', avi: 'video', mkv: 'video', m4v: 'video',
  mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio', aac: 'audio', flac: 'audio',
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', svg: 'image',
  pdf: 'pdf', doc: 'doc', docx: 'doc', odt: 'doc', rtf: 'doc', txt: 'doc', md: 'doc',
  ppt: 'doc', pptx: 'doc', odp: 'doc', xls: 'doc', xlsx: 'doc', ods: 'doc', csv: 'doc',
};

/** What kind of file it is, worked out like the old page (resolveCategory). */
export function kindOf(r: Resource): Kind {
  const raw = String(r.file_category || '').toLowerCase().trim();
  if (['video', 'audio', 'image', 'pdf', 'doc'].includes(raw)) return raw as Kind;
  if (raw === 'presentation' || raw === 'spreadsheet') return 'doc';
  for (const k of ['pdf', 'video', 'audio', 'image'] as const) if (raw.includes(k)) return k;
  if (raw.includes('word') || raw.includes('doc')) return 'doc';
  return EXT_KIND[fileExt(r)] || 'other';
}

export const KIND: Record<Kind, { label: string; icon: IconName; tint: string; ink: string }> = {
  video: { label: 'Video', icon: 'play', tint: palette.sky, ink: '#2F6FC2' },
  audio: { label: 'Audio', icon: 'headphones', tint: palette.lilac, ink: '#6A55C8' },
  image: { label: 'Image', icon: 'image', tint: palette.mint, ink: '#1F8A6A' },
  pdf: { label: 'PDF', icon: 'fileText', tint: palette.rose, ink: '#C24A68' },
  doc: { label: 'Document', icon: 'fileText', tint: palette.butter, ink: '#A57414' },
  other: { label: 'File', icon: 'file', tint: palette.paper, ink: palette.inkSoft },
};

export function formatSize(bytes?: number | null) {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const n = bytes / 1024 ** i;
  return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}

export function formatCount(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return String(n);
}

/** "3 days ago"-style dates, as the old page wrote them. */
export function timeAgo(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'Just now';
  const m = Math.floor(s / 60);
  if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
  const h = Math.floor(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const days = Math.floor(h / 24);
  if (days < 7) return days + (days === 1 ? ' day ago' : ' days ago');
  if (days < 30) {
    const w = Math.floor(days / 7);
    return w + (w === 1 ? ' week ago' : ' weeks ago');
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const absolute = (url?: string | null) => (!url ? '' : /^https?:/i.test(url) ? url : API_URL + url);

export function listQuery(o: { tab: Tab; search: string; grade: string; sort: Sort; offset?: number; counts?: boolean }) {
  const p = new URLSearchParams();
  if (o.search.trim()) p.set('search', o.search.trim());
  if (o.grade) p.set('difficulty', o.grade);
  p.set('sort', o.sort);
  if (o.tab === 'saved') p.set('saved', '1');
  else if (o.tab !== 'all') p.set('type', o.tab);
  p.set('limit', String(PAGE_SIZE));
  if (o.offset) p.set('offset', String(o.offset));
  if (o.counts) p.set('counts', '1');
  return '/api/resources?' + p.toString();
}

/** A link to the file that the phone's players can open without the token (good for a few hours). */
export async function signedUrl(api: EschoolApi, fileUrl: string) {
  const r = await api.old<{ url: string }>(`/api/v1/files/sign?path=${encodeURIComponent(fileUrl)}`);
  return API_URL + r.url;
}

// ---------------------------------------------------------------- likes, saves and views (list and detail stay in step)

type Patch = Partial<Pick<Resource, 'liked_by_current_user' | 'likes' | 'likes_count' | 'saved_by_current_user' | 'views' | 'views_count'>>;
type Listener = (id: number, patch: Patch, savedTotal?: number) => void;
const listeners = new Set<Listener>();
export function onResourceChange(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
const emit: Listener = (id, patch, savedTotal) => listeners.forEach((fn) => fn(id, patch, savedTotal));

export async function toggleLike(api: EschoolApi, r: Resource) {
  const was = !!r.liked_by_current_user;
  const n = r.likes_count ?? r.likes ?? 0;
  emit(r.id, { liked_by_current_user: !was, likes: Math.max(0, n + (was ? -1 : 1)), likes_count: Math.max(0, n + (was ? -1 : 1)) });
  try {
    const res = await api.old<{ liked: boolean; likes: number }>(`/api/resources/${r.id}/like`, { method: was ? 'DELETE' : 'POST' });
    emit(r.id, { liked_by_current_user: res.liked, likes: res.likes, likes_count: res.likes });
  } catch (e) {
    emit(r.id, { liked_by_current_user: was, likes: n, likes_count: n });
    throw e;
  }
}

export async function toggleSave(api: EschoolApi, r: Resource) {
  const was = !!r.saved_by_current_user;
  emit(r.id, { saved_by_current_user: !was });
  try {
    const res = await api.old<{ saved: boolean; saved_total?: number }>(`/api/resources/${r.id}/save`, { method: was ? 'DELETE' : 'POST' });
    emit(r.id, { saved_by_current_user: res.saved }, res.saved_total);
    return res.saved;
  } catch (e) {
    emit(r.id, { saved_by_current_user: was });
    throw e;
  }
}

/** One view per person, ever (the server ignores repeats). */
export async function countView(api: EschoolApi, id: number) {
  try {
    const res = await api.old<{ views: number }>(`/api/resources/${id}/view`, { method: 'POST' });
    emit(id, { views: res.views, views_count: res.views });
  } catch {
    // a view that isn't counted doesn't matter
  }
}
