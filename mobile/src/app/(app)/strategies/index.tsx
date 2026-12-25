import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { useToast } from '@/components/settings/kit';
import { AllStrategies } from '@/components/strategies/AllStrategies';
import { ForMe } from '@/components/strategies/ForMe';
import type { Hub, Tab } from '@/components/strategies/hub';
import { Tips } from '@/components/strategies/Tips';
import { Flashcards, ModalButton, QuizRunner, Result, ToolModal } from '@/components/strategies/ToolModal';
import { Tools } from '@/components/strategies/Tools';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import type { Course } from '@/lib/courses';
import { useSession } from '@/lib/session';
import {
  STAGE, STRATEGIES, courseName, loadCourse, moduleNameOf, questionsOf, shuffle, type Me, type QuizQuestion,
} from '@/lib/strategies';
import { Tap } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

const TABS: { value: Tab; label: string; icon: IconName }[] = [
  { value: 'me', label: 'For me', icon: 'user' },
  { value: 'all', label: 'All strategies', icon: 'layers' },
  { value: 'tools', label: 'Study tools', icon: 'wrench' },
  { value: 'opinions', label: 'Community tips', icon: 'message' },
];

/** a note's HTML as plain text (for flashcards) */
const textOf = (html: string) =>
  String(html || '')
    .replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** The Learning Strategies Hub: learn how to study, then do it, with tools that use your own courses. */
export default function StrategiesScreen() {
  const { api, user } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const toast = useToast();
  const email = user?.email ?? '';
  const [tab, setTab] = useState<Tab>('me');
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [courses, setCourses] = useState<Record<string, Course | null>>({});
  const [likes, setLikes] = useState<{ counts: Record<string, number>; liked: number[] }>({ counts: {}, liked: [] });
  const [tool, setTool] = useState<{ title: string; sub: string; body: ReactNode } | null>(null);
  const [cards, setCards] = useState<{ front: string; back: string }[] | null>(null);
  const [explainTopic, setExplainTopic] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const note = useCallback((text: string, bad?: boolean) => toast.show(text, bad), [toast]);

  const refresh = useCallback(async () => {
    try {
      const d = await api.old<Me>('/api/strategies/me');
      setMe(d);
      setError(null);
      // the course files, for module names and their questions
      const ids = new Set([...d.reviews.map((r) => r.course), ...Object.keys(d.passed || {}), ...(d.spin.course ? [d.spin.course] : [])]);
      ids.forEach((id) => {
        void loadCourse(api, id).then((c) => setCourses((old) => (id in old ? old : { ...old, [id]: c })));
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load your plan.');
    }
  }, [api]);

  const loadLikes = useCallback(async () => {
    try {
      const d = await api.old<{ counts: Record<string, number>; liked: number[] }>('/api/strategies/likes');
      setLikes({ counts: d.counts || {}, liked: d.liked || [] });
    } catch {
      // counts are shown again on the next visit
    }
  }, [api]);

  const loadNotes = useCallback(async (): Promise<{ front: string; back: string }[]> => {
    try {
      const d = await api.old<{ notes: { title: string | null; body: string }[] }>('/api/notes');
      // each note's title is the question and the text under it is the answer (as on the old page)
      const list = (d.notes || [])
        .map((n) => {
          const t = textOf(n.body);
          const lines = t.split('\n');
          let front = (n.title || '').trim();
          let back = t;
          if (!front || front === lines[0].slice(0, 60)) {
            front = lines[0];
            back = lines.slice(1).join('\n').trim();
          }
          return { front, back };
        })
        .filter((c) => c.front && c.back);
      setCards(list);
      return list;
    } catch {
      setCards([]);
      return [];
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void loadLikes();
    }, [refresh, loadLikes]),
  );

  const moduleName = useCallback((course: string, idx: number) => moduleNameOf(courses[course], idx), [courses]);
  const course = useCallback(async (id: string) => courses[id] ?? (await loadCourse(api, id)), [api, courses]);

  const openTool = useCallback((title: string, sub: string, body: ReactNode) => setTool({ title, sub, body }), []);
  const closeTool = useCallback(() => setTool(null), []);

  const usedToday = useCallback(
    async (sid: number) => {
      try {
        await api.old('/api/strategies/used-today', { method: 'POST', body: { sid } });
        void refresh();
      } catch {
        // not important enough to show
      }
    },
    [api, refresh],
  );

  const sendReview = useCallback(
    async (c: string, idx: number, score: number, total: number) => {
      openTool('Saving…', '', <Text style={type.small}>Saving your review…</Text>);
      try {
        const d = await api.old<{ passed: boolean; ep: number; message: string }>('/api/strategies/review', { method: 'POST', body: { course: c, module: idx, score, total } });
        openTool(
          `Review: ${moduleName(c, idx)}`,
          courseName(me, c),
          <Result big={`${score} / ${total}`} text={d.message + (d.ep ? ` +${d.ep} EP` : '')}>
            <ModalButton title="Done" onPress={closeTool} />
          </Result>,
        );
        void refresh();
      } catch (e) {
        openTool('Review', '', <Result big="–" text={e instanceof Error ? e.message : 'Please try again.'}><ModalButton title="Done" onPress={closeTool} /></Result>);
      }
    },
    [api, closeTool, me, moduleName, openTool, refresh],
  );

  const startReview = useCallback(
    async (c: string, idx: number) => {
      const data = await course(c);
      const qs = shuffle(questionsOf(data, idx)).slice(0, 5);
      const name = moduleNameOf(data, idx);
      const title = `Review: ${name}`;
      const stage = me?.reviews.find((r) => r.course === c && r.module === idx)?.stage ?? 0;
      if (!qs.length) {
        // no questions in this module: recall it yourself, then say how it went
        openTool(
          title,
          courseName(me, c),
          <View style={{ gap: 12 }}>
            <View style={styles.flash}>
              <Text style={styles.flashFront}>Without looking, write down or say everything you remember about “{name}”.</Text>
              <Text style={type.small}>Then open the lesson in Explore Courses and check what you missed.</Text>
            </View>
            <View style={styles.foot}>
              <ModalButton kind="ghost" title="I forgot a lot" onPress={() => sendReview(c, idx, 0, 1)} />
              <ModalButton title="I remembered most of it" onPress={() => sendReview(c, idx, 1, 1)} />
            </View>
          </View>,
        );
        return;
      }
      openTool(title, `${courseName(me, c)} · ${STAGE[stage]} review`, <QuizRunner qs={qs} onDone={(s, t) => sendReview(c, idx, s, t)} />);
    },
    [course, me, openTool, sendReview],
  );

  const practice = useCallback(
    async (list: string[] | null, onlyModule?: number) => {
      const passed = me?.passed || {};
      const ids = list && list.length ? list : Object.keys(passed);
      const pool: QuizQuestion[] = [];
      for (const c of ids) {
        const data = await course(c);
        for (const idx of onlyModule != null ? [onlyModule] : passed[c] || []) {
          for (const q of questionsOf(data, idx)) pool.push({ ...q, from: `${courseName(me, c)} · ${moduleNameOf(data, idx)}` });
        }
      }
      if (!pool.length) {
        note('Pass a module first, then practise with its questions here.', true);
        return;
      }
      const mixed = !!list && list.length > 1;
      const run = () =>
        openTool(
          mixed ? 'Mixed practice' : 'Practise from memory',
          mixed ? 'Questions from different subjects, mixed together' : 'Questions from modules you passed',
          <QuizRunner
            key={Math.random()}
            qs={shuffle(pool).slice(0, 8)}
            onDone={(score, total) => {
              void usedToday(mixed ? 9 : 1);
              openTool(
                mixed ? 'Mixed practice' : 'Practise from memory',
                'Finished',
                <Result
                  big={`${score} / ${total}`}
                  text={score / total >= 0.8 ? 'Great recall! Getting it out of memory is what makes it stick.' : 'Good practice. The ones you missed are exactly what to look at again.'}
                >
                  <ModalButton kind="ghost" title="Another round" onPress={run} />
                  <ModalButton title="Done" onPress={closeTool} />
                </Result>,
              );
            }}
          />,
        );
      run();
    },
    [closeTool, course, me, note, openTool, usedToday],
  );

  const startFlashcards = useCallback(async () => {
    const deck = cards ?? (await loadNotes());
    if (!deck.length) {
      setTab('tools');
      return;
    }
    openTool(
      'Flashcards',
      'From your notes',
      <Flashcards
        cards={shuffle(deck).slice(0, 20)}
        onDone={(got, total) => {
          void usedToday(1);
          openTool('Flashcards', 'Finished', (
            <Result big={`${got} / ${total}`} text={got === total ? 'You remembered every card!' : 'Cards you missed came back until you got them. Try again tomorrow.'}>
              <ModalButton title="Done" onPress={closeTool} />
            </Result>
          ));
        }}
      />,
    );
  }, [cards, closeTool, loadNotes, openTool, usedToday]);

  const doAction = useCallback(
    async (sid: number, c?: string | null) => {
      if (sid === 1) {
        if (Object.keys(me?.passed || {}).length) await practice(c ? [c] : null);
        else await startFlashcards();
        return;
      }
      if (sid === 2) {
        setTab('me');
        scroll.current?.scrollTo({ y: 0, animated: true });
        note('Your focus timer is under For me. Press Start when you’re ready.');
        return;
      }
      if (sid === 5) {
        setTab('me');
        scroll.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (sid === 6) {
        setTab('tools');
        return;
      }
      if (sid === 9) {
        await practice(Object.keys(me?.passed || {}).slice(0, 3));
        return;
      }
      try {
        await api.old('/api/strategies/used-today', { method: 'POST', body: { sid } });
        note('Nice! Marked as used today.');
        void refresh();
      } catch (e) {
        note(e instanceof Error ? e.message : 'Please try again.', true);
      }
    },
    [api, me, note, practice, refresh, startFlashcards],
  );

  const toggleLike = useCallback(
    async (sid: number) => {
      const was = likes.liked.includes(sid);
      const n = Number(likes.counts[sid] || 0);
      setLikes((l) => ({ counts: { ...l.counts, [sid]: Math.max(0, n + (was ? -1 : 1)) }, liked: was ? l.liked.filter((x) => x !== sid) : [...l.liked, sid] }));
      try {
        const d = await api.old<{ liked: boolean; likes: number }>(`/api/strategies/${sid}/like`, { method: was ? 'DELETE' : 'POST' });
        setLikes((l) => ({ counts: { ...l.counts, [sid]: d.likes }, liked: d.liked ? [...l.liked.filter((x) => x !== sid), sid] : l.liked.filter((x) => x !== sid) }));
      } catch (e) {
        setLikes((l) => ({ counts: { ...l.counts, [sid]: n }, liked: was ? [...l.liked, sid] : l.liked.filter((x) => x !== sid) }));
        note(e instanceof Error ? e.message : 'Please try again.', true);
      }
    },
    [api, likes, note],
  );

  const hub: Hub = useMemo(
    () => ({
      api, email, userId: user?.id, me, refresh, note, openTool, closeTool, moduleName, setTab, explainTopic, setExplainTopic,
      doAction, startReview, practice, startFlashcards, cards, loadNotes, likes, toggleLike,
    }),
    [api, email, user?.id, me, refresh, note, openTool, closeTool, moduleName, explainTopic, doAction, startReview, practice, startFlashcards, cards, loadNotes, likes, toggleLike],
  );

  const focus = me?.focus.week_minutes ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Strategies" />
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 + fabRoom }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={palette.blue}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([refresh(), loadLikes()]);
              setRefreshing(false);
            }}
          />
        }
      >
        <Text style={styles.heroText}>Learn how to study, then do it here with tools that use your own courses.</Text>
        <View style={styles.hero} testID="strategies-hero">
          <Stat icon="bulb" bg={palette.lilac} fg="#6550C4" value={me ? String(me.using.length) : '–'} label="In use" />
          <Stat icon="refresh" bg={palette.sky} fg="#2F6FC2" value={me ? String(me.reviews_due) : '–'} label="Reviews due" />
          <Stat icon="clock" bg={palette.mint} fg="#1E8E74" value={me ? (focus >= 60 ? `${Math.round(focus / 6) / 10} h` : `${focus} min`) : '–'} label="Focus this week" />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => {
            const on = tab === t.value;
            const n = t.value === 'all' ? STRATEGIES.length : undefined;
            return (
              <Tap
                key={t.value}
                onPress={() => {
                  if (!on) tap('select');
                  setTab(t.value);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                aria-selected={on}
                accessibilityLabel={t.label}
                style={({ pressed }) => [styles.tab, on && styles.tabOn]}
              >
                <Icon name={t.icon} size={16} color={on ? '#fff' : palette.inkSoft} stroke={2} />
                <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{t.label}</Text>
                {n ? (
                  <View style={[styles.tabCount, on && { backgroundColor: bgc('rgba(255,255,255,0.25)') }]}>
                    <Text style={[styles.tabCountText, on && { color: fgc('#fff') }]}>{n}</Text>
                  </View>
                ) : null}
              </Tap>
            );
          })}
        </ScrollView>

        {tab === 'me' ? <ForMe hub={hub} error={error} /> : null}
        {tab === 'all' ? <AllStrategies hub={hub} /> : null}
        {tab === 'tools' ? <Tools hub={hub} /> : null}
        {tab === 'opinions' ? <Tips hub={hub} /> : null}
      </ScrollView>

      <ToolModal visible={!!tool} title={tool?.title ?? ''} sub={tool?.sub} onClose={closeTool}>
        {tool?.body}
      </ToolModal>
    </View>
  );
}

function Stat({ icon, bg, fg, value, label }: { icon: IconName; bg: string; fg: string; value: string; label: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <View style={[styles.statIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={17} color={fg} stroke={2} />
      </View>
      <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { flex: 1, padding: 12, gap: 2, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  statIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  heroIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: palette.ink, marginTop: 14 },
  heroText: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft, marginTop: 2 },
  heroStats: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 6, marginTop: 16 },
  statLine: { width: 1, height: 28, backgroundColor: palette.lineStrong },
  statValue: { fontFamily: font.textHeavy, fontSize: 19, lineHeight: 23, color: palette.ink },
  statLabel: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  tabs: { gap: 8, paddingTop: 16, paddingBottom: 14 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: palette.inkSoft },
  tabCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  tabCountText: { fontFamily: font.textBold, fontSize: 11, color: palette.inkSoft },
  flash: { backgroundColor: palette.sky, borderRadius: 20, padding: 18, gap: 10 },
  flashFront: { fontFamily: font.textBold, fontSize: 16.5, lineHeight: 23, color: palette.ink },
  foot: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' },
});
