/**
 * Messages: the old endpoints (/messages/...), the same ones the website's Messages page uses, so a chat is the
 * same everywhere. Only the two people in a chat can read it; blocks, "who can message me" and parental controls
 * are checked by the old code on the server.
 */
import type { EschoolApi } from '@eschool/shared';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { API_URL } from '@/lib/config';

export type Conversation = {
  id: number; name: string; avatar: string; avatar_url: string | null;
  lastMessage: string | null; lastTimestamp: string | null; unread: number; is_broadcast?: boolean;
};
export type MessageFile = { name: string; size: number; size_text: string; mime: string; ext: string; url: string };
export type ChatMessage = {
  id: number; sender_id: number; receiver_id: number; text: string; timestamp: string; read: boolean;
  is_broadcast: boolean; kind: 'text' | 'call' | 'file' | string; file?: MessageFile;
  /** shown while sending (not from the server) */
  pending?: boolean; failed?: boolean;
};
export type Person = { id: number; name: string; avatar: string; avatar_url: string | null; role?: string };
export type ChatUser = { success: boolean; user: Person; blocked: boolean; muted: boolean; can_message: boolean; reason: string };

export const conversations = (api: EschoolApi) => api.old<Conversation[]>('/messages/conversations');
export const thread = (api: EschoolApi, id: number, after?: number) =>
  api.old<ChatMessage[]>(`/messages/conversation/${id}${after ? `?after=${after}` : '?limit=200'}`);
export const chatUser = (api: EschoolApi, id: number) => api.old<ChatUser>(`/messages/user/${id}`);
export const searchPeople = (api: EschoolApi, q: string) => api.old<Person[]>(`/messages/search_users?q=${encodeURIComponent(q)}`);
export const send = (api: EschoolApi, to: number, text: string) =>
  api.old<{ success: boolean; message?: ChatMessage }>('/messages/send', { method: 'POST', body: { receiver_id: to, text } });
export const setBlock = (api: EschoolApi, id: number, on: boolean) =>
  api.old<{ success: boolean }>(`/messages/block/${id}`, { method: on ? 'POST' : 'DELETE' });
export const setMute = (api: EschoolApi, id: number, on: boolean) =>
  api.old<{ success: boolean }>(`/messages/mute/${id}`, { method: on ? 'POST' : 'DELETE' });
export const report = (api: EschoolApi, id: number, reason: string, block: boolean) =>
  api.old<{ success: boolean; blocked: boolean }>(`/messages/report/${id}`, { method: 'POST', body: { reason, block } });

/** The website's report reasons. */
export const REPORT_REASONS = [
  'Unkind or bullying',
  'Made me feel unsafe or uncomfortable',
  'Asked for personal details, photos or to meet',
  'Spam or someone I don\u2019t know',
  'Something else',
];

/** Sends a document (the paperclip on the website): PDF, Word, Excel, PowerPoint, pictures or text, up to 10 MB. */
export async function sendFile(token: string | null, to: number, file: { uri: string; name: string; mimeType?: string; file?: Blob }) {
  const form = new FormData();
  form.append('receiver_id', String(to));
  if (Platform.OS === 'web' && file.file) form.append('file', file.file, file.name);
  else form.append('file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as unknown as Blob);
  const r = await fetch(`${API_URL}/messages/send-file`, {
    method: 'POST', body: form, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Requested-With': 'XMLHttpRequest' },
  });
  const d = (await r.json().catch(() => ({}))) as { success?: boolean; message?: ChatMessage | string };
  if (!r.ok || !d.success) throw new Error(typeof d.message === 'string' ? d.message : 'The file could not be sent.');
  return d.message as ChatMessage;
}

/** Downloads a file from a chat and opens it (the phone's share sheet, or a new tab on the web). */
export async function openFile(token: string | null, f: MessageFile) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Requested-With': 'XMLHttpRequest' };
  if (Platform.OS === 'web') {
    const r = await fetch(API_URL + f.url, { headers });
    if (!r.ok) throw new Error('The file could not be opened.');
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return;
  }
  const dest = `${FileSystem.cacheDirectory}${Date.now()}-${f.name.replace(/[^\w.-]+/g, '_')}`;
  const res = await FileSystem.downloadAsync(API_URL + f.url, dest, { headers });
  if (res.status !== 200) throw new Error('The file could not be opened.');
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(res.uri, { mimeType: f.mime || undefined, dialogTitle: f.name });
}

/** "Today", "Yesterday", "Mon 21 Dec" for the day dividers. */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const key = (x: Date) => x.toDateString();
  if (key(d) === key(now)) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (key(d) === key(y)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "now", "5m", "3h", "Mon", "12 Dec" for the chat list. */
export function shortTime(iso: string | null, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso.replace(' ', 'T') + 'Z');
  const s = (now.getTime() - d.getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 6 * 86400) return d.toLocaleDateString('en-GB', { weekday: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
