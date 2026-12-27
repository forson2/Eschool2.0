import { usePathname, useSegments } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { PillButton, timeAgo } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/settings/kit';
import { font, palette, radii, type, isDark } from '@/constants/theme';
import { hasFormatting, noteContext, noteHtml, noteText, useNotesButton, type Note } from '@/lib/notes';
import { useSession } from '@/lib/session';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

type Tab = 'page' | 'all' | 'pinned';
/** The preview without the first line when that line is the title (it is shown just above). */
const rest = (n: Note) => (n.preview.startsWith(n.title) ? n.preview.slice(n.title.length) : n.preview).trim();
/** Screens where the button would sit on top of what you type or watch. */
const HIDE_ON = ['chat', 'live', 'teacher', 'admin', 'parent'];
/** Space for a screen's own bar at the bottom (Save changes, Next, Done), so the button never sits on it. */
const ABOVE_BARS = 112;

/**
 * The old learner pages' Notes button: a small button in the corner of every screen, and the notes panel: notes for
 * this page, all notes (with search) and pinned ones; each note saves as you type and can be pinned or deleted.
 * The same notes as on the website (/api/notes). Settings > Preferences can hide the button.
 */
/** Screens with their own bar at the bottom (Start learning, Next, Save changes): the button sits above that bar. */
const BAR_SCREENS = [/^\/course\//, /^\/lesson\//, /^\/quiz\//, /^\/strategies\/[^/]+/, /^\/settings\/.+/, /^\/activity\//];
/** Extra space a screen leaves at the end of its list, so the Notes button never covers the last thing on it. */
export const FAB_ROOM = 56;

function useFabSpot() {
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const segments = useSegments() as string[];
  const [on] = useNotesButton(user?.id);
  const first = pathname.split('/').filter(Boolean)[0] ?? '';
  // hidden on Appearance, where it would sit on the screen choices
  const shown = !!user && (user.role ?? 'student') === 'student' && on && !HIDE_ON.includes(first) && pathname !== '/settings/appearance';
  const bottom = segments.includes('(tabs)')
    ? insets.bottom + 84
    : BAR_SCREENS.some((r) => r.test(pathname)) ? insets.bottom + ABOVE_BARS : insets.bottom + 20;
  return { shown, bottom, pathname };
}

/** Add this to a learner screen's bottom padding: room for the Notes button when it's showing, else 0. */
export function useFabRoom() {
  return useFabSpot().shown ? FAB_ROOM : 0;
}

export function NotesButton() {
  const { shown, bottom, pathname } = useFabSpot();
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  // out of the way while the keyboard is up (it would float over what you're typing)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (!shown || (typing && !open)) return null;
  return (
    <>
      <Animated.View entering={FadeIn.duration(250)} style={[styles.fabWrap, { bottom }]} pointerEvents="box-none">
        <Tap scaleTo={0.96}
          onPress={() => {
            tap('light');
            setOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Notes"
          testID="notes-fab"
          style={({ pressed }) => [styles.fab]}
        >
          <Icon name="pen" size={18} color="#fff" stroke={2} />
          <Text style={styles.fabText}>Notes</Text>
        </Tap>
      </Animated.View>
      <NotesPanel open={open} onClose={() => setOpen(false)} pathname={pathname} />
    </>
  );
}

function NotesPanel({ open, onClose, pathname }: { open: boolean; onClose: () => void; pathname: string }) {
  const { api } = useSession();
  const ctx = useMemo(() => noteContext(pathname), [pathname]);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('page');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Note | 'new' | null>(null);

  const load = useCallback(
    () => api.old<{ notes: Note[] }>('/api/notes').then((d) => { setNotes(d.notes || []); setError(null); }).catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load your notes.')),
    [api],
  );
  useEffect(() => {
    if (open) void load();
  }, [open, load]);
  const close = () => {
    setEditing(null);
    onClose();
  };

  const pageNotes = (notes ?? []).filter((n) => n.context_key === ctx.key);
  const list = (tab === 'page' ? pageNotes : tab === 'pinned' ? (notes ?? []).filter((n) => n.pinned) : notes ?? [])
    .filter((n) => !query.trim() || `${n.title} ${n.preview} ${n.context_label}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updated_at) - Date.parse(a.updated_at));

  const changed = (n: Note | null, gone?: number) => {
    setNotes((all) => {
      let next = (all ?? []).filter((x) => x.id !== gone);
      if (n) next = next.some((x) => x.id === n.id) ? next.map((x) => (x.id === n.id ? n : x)) : [n, ...next];
      return next;
    });
  };

  return (
    <Sheet visible={open} onClose={close} title="My notes">
      {editing ? (
        <Editor
          note={editing === 'new' ? null : editing}
          ctx={ctx}
          onChanged={changed}
          onBack={() => setEditing(null)}
        />
      ) : (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
            {([['page', 'This page'], ['all', `All notes${notes ? ` ${notes.length}` : ''}`], ['pinned', 'Pinned']] as [Tab, string][]).map(([k, l]) => (
              <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[styles.tab, tab === k && styles.tabOn]} testID={`notes-tab-${k}`}>
                <Text style={[styles.tabText, tab === k && { color: fgc('#fff') }]}>{l}</Text>
              </Pressable>
            ))}
          </View>
          {tab === 'page' ? (
            <View style={styles.ctx}><View style={styles.dot} /><Text style={styles.meta}>Notes for {ctx.label}</Text></View>
          ) : (
            <TextInput value={query} onChangeText={setQuery} placeholder="Search your notes" placeholderTextColor={palette.inkFaint} style={styles.search} accessibilityLabel="Search your notes" />
          )}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {!notes && !error ? <ActivityIndicator color={palette.blue} style={{ margin: 20 }} /> : null}
          <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
            {notes && !list.length ? (
              <Text style={[styles.meta, { textAlign: 'center', paddingVertical: 24 }]}>
                {query ? 'No notes match your search.' : tab === 'page' ? `No notes for ${ctx.label} yet. Write one while you learn.` : tab === 'pinned' ? 'Pin a note to keep it at the top.' : 'No notes yet.'}
              </Text>
            ) : null}
            {list.map((n) => (
              <Pressable key={n.id} onPress={() => setEditing(n)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { backgroundColor: palette.paper }]} testID={`note-${n.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.label} numberOfLines={1}>{n.pinned ? '★ ' : ''}{n.title}</Text>
                  {rest(n) ? <Text style={styles.meta} numberOfLines={2}>{rest(n)}</Text> : null}
                  <Text style={[styles.meta, { fontSize: 12 }]}>{tab !== 'page' && n.context_label ? `${n.context_label} · ` : ''}{timeAgo(n.updated_at)}</Text>
                </View>
                <Icon name="chevronRight" size={16} color={palette.inkFaint} />
              </Pressable>
            ))}
          </ScrollView>
          <PillButton label="New note" onPress={() => setEditing('new')} testID="notes-new" />
        </View>
      )}
    </Sheet>
  );
}

function Editor({ note, ctx, onChanged, onBack }: { note: Note | null; ctx: { key: string; label: string; url: string }; onChanged: (n: Note | null, gone?: number) => void; onBack: () => void }) {
  const { api } = useSession();
  const [text, setTextState] = useState(note ? noteText(note.body) : '');
  const [current, setCurrentState] = useState<Note | null>(note);
  const [status, setStatus] = useState<string>(note ? `Edited ${timeAgo(note.updated_at)}` : '');
  const [sure, setSure] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  // what the saves read (kept up to date as it changes, so a save never sends an older copy)
  const latest = useRef({ text: note ? noteText(note.body) : '', current: note });
  const setText = (t: string) => { latest.current.text = t; setTextState(t); };
  const setCurrent = useCallback((c: Note | null) => { latest.current.current = c; setCurrentState(c); }, []);
  const formatted = !!note && hasFormatting(note.body);

  const save = useCallback(async () => {
    const { text: t, current: c } = latest.current;
    if (!c && !t.trim()) return;
    setStatus('Saving…');
    try {
      const d = c
        ? await api.old<{ note: Note }>(`/api/notes/${c.id}`, { method: 'PATCH', body: { body: noteHtml(t) } })
        : await api.old<{ note: Note }>('/api/notes', { method: 'POST', body: { body: noteHtml(t), context_key: ctx.key, context_label: ctx.label, context_url: ctx.url } });
      setCurrent(d.note);
      onChanged(d.note);
      setStatus('Saved');
    } catch (e) {
      setStatus(e instanceof ApiError ? e.message : 'Could not save. Check your connection.');
    }
  }, [api, ctx, onChanged, setCurrent]);

  const queue = (t: string) => {
    setText(t.slice(0, 20000));
    setStatus('');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { saving.current = save(); }, 700);
  };
  // anything typed is saved when going back or closing
  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      await save();
    } else if (saving.current) {
      await saving.current;
    }
  }, [save]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void save(); } }, [save]);

  const pin = async () => {
    await flush();
    const c = latest.current.current;
    if (!c) return;
    try {
      const d = await api.old<{ note: Note }>(`/api/notes/${c.id}`, { method: 'PATCH', body: { pinned: !c.pinned } });
      setCurrent(d.note);
      onChanged(d.note);
    } catch (e) {
      setStatus(e instanceof ApiError ? e.message : 'Couldn’t pin it.');
    }
  };
  const remove = async () => {
    const c = latest.current.current;
    if (!c) { onBack(); return; }
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 3000); return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    try {
      await api.old(`/api/notes/${c.id}`, { method: 'DELETE' });
      onChanged(null, c.id);
      onBack();
    } catch (e) {
      setStatus(e instanceof ApiError ? e.message : 'Couldn’t delete it.');
    }
  };

  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={async () => { await flush(); onBack(); }} accessibilityRole="button" accessibilityLabel="Back to your notes" hitSlop={8} style={styles.icon} testID="note-back">
          <Icon name="chevronLeft" size={20} color={palette.ink} stroke={2.2} />
        </Pressable>
        <Text style={[styles.meta, { flex: 1 }]} numberOfLines={1}>{current?.context_label || ctx.label}</Text>
        {current ? (
          <Pressable onPress={pin} accessibilityRole="button" accessibilityLabel={current.pinned ? 'Unpin' : 'Pin'} hitSlop={8} style={styles.icon} testID="note-pin">
            <Text style={{ fontSize: 18, color: current.pinned ? palette.amber : palette.inkFaint }}>★</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={sure ? 'Tap again to delete' : 'Delete note'} hitSlop={8} style={[styles.icon, sure && { backgroundColor: palette.dangerSoft, width: 'auto', paddingHorizontal: 10 }]} testID="note-delete">
          {sure ? <Text style={[styles.meta, { color: palette.danger, fontFamily: font.textBold }]}>Delete?</Text> : <Icon name="trash" size={18} color={palette.inkSoft} />}
        </Pressable>
      </View>
      {formatted ? <Text style={[styles.meta, { fontSize: 12 }]}>This note has formatting from the website. Changing it here keeps the words, not the bold or lists.</Text> : null}
      <TextInput
        value={text}
        onChangeText={queue}
        multiline
        autoFocus={!note}
        placeholder="Write a note… The first line is its title."
        placeholderTextColor={palette.inkFaint}
        style={styles.editor}
        accessibilityLabel="Note"
        testID="note-input"
      />
      <Text style={[styles.meta, { fontSize: 12 }]} accessibilityLiveRegion="polite" testID="note-status">{status}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fabWrap: { position: 'absolute', right: 16 },
  fab: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 18, borderRadius: radii.pill, backgroundColor: isDark ? palette.blue : '#14193B',
    shadowColor: '#14193B', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  fabText: { fontFamily: font.textSemi, fontSize: 15, color: '#fff' },
  tab: { height: 36, paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: 'transparent', backgroundColor: palette.surface, justifyContent: 'center' },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  ctx: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.teal },
  search: { height: 42, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, paddingHorizontal: 12, fontFamily: font.text, fontSize: 15, color: palette.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: palette.line, borderRadius: 10 },
  label: type.label,
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  error: { fontFamily: font.textMedium, fontSize: 14, color: palette.danger },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper },
  editor: { minHeight: 180, maxHeight: 320, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, padding: 12, fontFamily: font.text, fontSize: 16, lineHeight: 23, color: palette.ink, textAlignVertical: 'top', backgroundColor: palette.surface },
});
