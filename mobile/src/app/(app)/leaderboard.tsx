import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Segmented } from '@/components/courses/parts';
import { Avatar } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa } from '@/components/Icon';
import { PageState, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

type Scope = 'all' | 'following' | 'career';
type Entry = {
  rank: number | null; id: number; name: string; initials: string; avatar_url: string | null;
  ep: number; ep_total: number; ep_month: number; level: number; quiz_streak: number | null; modules_completed: number;
  is_me: boolean; career?: { name: string; icon: string; color: string } | null;
};
type Board = {
  success: boolean; scope: Scope; total: number; top_ep: number; matching: number; has_more: boolean; offset: number;
  month: { name: string; seconds_left: number };
  my_career: { name: string; learners: number } | null;
  entries: Entry[]; podium: Entry[];
  last_month: { name: string; winners: { place: number; id: number; name: string; initials: string; avatar_url: string | null; ep: number; is_me: boolean }[] };
  me: (Entry & { ep_to_next_rank?: number }) | null; me_hidden: boolean; me_month_ep: number;
};

const PODIUM = [
  { bg: bgc('#FFF6DE'), ring: '#E8A93A', ink: fgc('#9A6512'), medal: '#D9961F', h: 92 },   // 1st: gold
  { bg: bgc('#F1F3F7'), ring: '#A9B4C6', ink: fgc('#55627A'), medal: '#8A96AB', h: 72 },   // 2nd: silver
  { bg: bgc('#FCEEE3'), ring: '#D98A52', ink: fgc('#A6541F'), medal: '#C27440', h: 60 },   // 3rd: bronze
];


function daysLeft(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return d > 0 ? `${d} day${d === 1 ? '' : 's'} ${h} hr${h === 1 ? '' : 's'}` : `${h} hr${h === 1 ? '' : 's'} ${Math.floor((sec % 3600) / 60)} min`;
}

/** The leaderboard: this month's EP ranks, for all learners, your friends, or learners with your dream career. */
export default function Leaderboard() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const [scope, setScope] = useState<Scope>('all');
  const [q, setQ] = useState('');
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchBoard = useCallback(
    (s: Scope, text: string, offset = 0) =>
      api.old<Board>(`/api/leaderboard?scope=${s}&limit=20&offset=${offset}&q=${encodeURIComponent(text)}`),
    [api],
  );

  useEffect(() => {
    let alive = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      fetchBoard(scope, q)
        .then((b) => alive && (setBoard(b), setError(null)))
        .catch((e) => alive && setError(e instanceof Error ? e.message : 'The leaderboard could not be loaded.'))
        .finally(() => alive && setLoading(false));
    }, q ? 350 : 0);
    return () => {
      alive = false;
    };
  }, [scope, q, fetchBoard]);

  const reload = async () => {
    setRefreshing(true);
    try {
      setBoard(await fetchBoard(scope, q));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The leaderboard could not be loaded.');
    } finally {
      setRefreshing(false);
    }
  };

  const loadMore = async () => {
    if (!board || more) return;
    setMore(true);
    try {
      const next = await fetchBoard(scope, q, board.entries.length);
      setBoard({ ...next, entries: [...board.entries, ...next.entries] });
    } catch {
      toast.show('More learners could not be loaded.', true);
    } finally {
      setMore(false);
    }
  };

  const showMe = async () => {
    try {
      await api.old('/api/privacy', { method: 'POST', body: { show_on_leaderboard: true } });
      toast.show('You are back on the leaderboard');
      reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  const podium = board?.podium ?? [];
  const searching = q.trim().length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Leaderboard" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 + fabRoom }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={palette.blue} />}
      >
        <Segmented<Scope>
          value={scope}
          onChange={(s) => {
            setLoading(true);
            setScope(s);
          }}
          options={[
            { value: 'all', label: 'All learners' },
            { value: 'following', label: 'Friends' },
            { value: 'career', label: 'My career' },
          ]}
        />

        {!board ? (
          <PageState loading={loading} error={error} onRetry={reload} />
        ) : (
          <Animated.View key={scope} entering={FadeIn.duration(220)}>
            <View style={styles.month}>
              <View style={{ flex: 1 }}>
                <Text style={styles.monthName}>{board.month.name}</Text>
                <Text style={styles.small}>
                  {scope === 'career' && board.my_career
                    ? `Learners who dream of being a ${board.my_career.name.toLowerCase()}: ${board.total}`
                    : `${board.total} learner${board.total === 1 ? '' : 's'} ranked this month`}
                </Text>
              </View>
              <View style={styles.ends}>
                <Icon name="clock" size={14} color={palette.blueInk} />
                <Text style={styles.endsText}>Ends in {daysLeft(board.month.seconds_left)}</Text>
              </View>
            </View>

            {scope === 'career' && !board.my_career ? (
              <Callout icon="briefcase" text="Choose your dream career in Settings to see learners who share it." action="Choose my career" onAction={() => router.push('/settings/career')} />
            ) : null}

            {podium.length && !searching ? (
              <View style={styles.podium} accessible accessibilityLabel={`Top ${podium.length}: ${podium.map((p, i) => `${i + 1}. ${p.name}, ${p.ep} EP`).join('; ')}`}>
                {[1, 0, 2].filter((i) => podium[i]).map((i) => {
                  const p = podium[i];
                  const st = PODIUM[i];
                  return (
                    <Animated.View key={p.id} entering={FadeInDown.delay(80 * i).springify().dampingRatio(1)} style={styles.podiumCol}>
                      <View style={[styles.podiumCard, i === 0 && styles.podiumFirst, { borderColor: i === 0 ? '#F3D48C' : palette.line }]}>
                        <View style={[styles.medal, { backgroundColor: st.medal }]}>
                          <Text style={styles.medalText}>{i + 1}</Text>
                        </View>
                        <Avatar url={p.avatar_url} initials={p.initials} id={p.id} size={i === 0 ? 84 : 68} />
                        <Text style={[styles.podiumName, p.is_me && { color: palette.blue }]} numberOfLines={1}>{p.is_me ? 'You' : p.name.split(' ')[0]}</Text>
                        <View style={[styles.podiumEpPill, { backgroundColor: st.bg }]}>
                          <Text style={[styles.podiumEp, { color: st.ink }]}>{p.ep.toLocaleString()} EP</Text>
                        </View>
                      </View>
                    </Animated.View>
                  );
                })}
              </View>
            ) : null}

            {/* you */}
            {board.me_hidden ? (
              <Callout icon="eye" text="You're hidden from the leaderboard. Others can't see your name or EP here." action="Show me on the leaderboard" onAction={showMe} />
            ) : board.me ? (
              <View style={styles.meCard} testID="lb-me">
                <Text style={styles.meRank}>{board.me.rank ? `#${board.me.rank}` : '–'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.meTitle}>{board.me.rank ? `You're #${board.me.rank} of ${board.total}` : 'Not ranked yet this month'}</Text>
                  <Text style={styles.small}>
                    {board.me.rank
                      ? `${board.me.ep.toLocaleString()} EP this month${board.me.ep_to_next_rank ? ` · ${board.me.ep_to_next_rank} EP to move up` : board.me.rank === 1 ? ' · you lead!' : ''}`
                      : 'Earn EP this month (modules, quizzes, activities) to get a place.'}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={styles.search}>
              <Icon name="search" size={18} color={palette.inkMuted} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Find a learner by name"
                placeholderTextColor={palette.inkFaint}
                accessibilityLabel="Find a learner by name"
                style={styles.searchInput}
                returnKeyType="search"
              />
              {q ? (
                <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={8}>
                  <Icon name="x" size={16} color={palette.inkMuted} />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.list}>
              {board.entries.length ? (
                board.entries.map((e, i) => <Row key={e.id} e={e} first={i === 0} />)
              ) : (
                <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                  <Icon name={searching ? 'search' : 'trophy'} size={26} color={palette.inkFaint} />
                  <Text style={[styles.small, { textAlign: 'center' }]}>
                    {searching
                      ? `No learner called "${q.trim()}" on this leaderboard.`
                      : scope === 'following'
                        ? 'Your friends will show here once they earn EP this month.'
                        : 'Nobody has earned EP yet this month. Be the first!'}
                  </Text>
                  {scope === 'following' && !searching ? (
                    <Pressable onPress={() => router.push('/friends')} accessibilityRole="button" style={styles.smallBtn}>
                      <Text style={styles.smallBtnText}>Find friends</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
              {board.has_more ? (
                <Pressable onPress={loadMore} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
                  {more ? <ActivityIndicator color={palette.blue} /> : <Text style={styles.moreText}>Show more learners</Text>}
                </Pressable>
              ) : null}
            </View>

            {board.last_month?.winners?.length ? (
              <View style={styles.lastMonth}>
                <Text style={styles.lastTitle}>{board.last_month.name} winners</Text>
                {board.last_month.winners.map((w) => (
                  <View key={w.id} style={styles.lastRow}>
                    <Text style={styles.lastPlace}>{w.place}</Text>
                    <Avatar url={w.avatar_url} initials={w.initials} id={w.id} size={32} />
                    <Text style={[styles.rowName, { flex: 1 }]} numberOfLines={1}>{w.is_me ? 'You' : w.name}</Text>
                    <Text style={styles.rowEp}>{w.ep.toLocaleString()} EP</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Pressable onPress={() => router.push('/points')} accessibilityRole="button" style={({ pressed }) => [styles.howLink, pressed && { opacity: 0.7 }]}>
              <Icon name="bulb" size={16} color={palette.blue} />
              <Text style={styles.howText}>How to earn EP</Text>
            </Pressable>
          </Animated.View>
        )}
      </ScrollView>
      {toast.element}
    </View>
  );
}

function Row({ e, first }: { e: Entry; first: boolean }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        router.push(e.is_me ? '/profile' : { pathname: '/profile/[id]', params: { id: String(e.id) } });
      }}
      style={({ pressed }) => [styles.row, !first && styles.rule, e.is_me && { backgroundColor: palette.blueSoft }, pressed && { opacity: 0.75 }]}
      accessibilityRole="button"
      testID={`lb-row-${e.id}`}
      accessibilityLabel={`${e.rank ? `Number ${e.rank}` : 'Not ranked'}: ${e.is_me ? 'You' : e.name}, ${e.ep} EP this month, level ${e.level}`}
    >
      <Text style={[styles.rank, (e.rank ?? 99) <= 3 && { color: PODIUM[(e.rank ?? 1) - 1].ink }]}>{e.rank ?? '–'}</Text>
      <Avatar url={e.avatar_url} initials={e.initials} id={e.id} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowName, e.is_me && { color: palette.blueInk }]} numberOfLines={1}>{e.is_me ? `${e.name} (you)` : e.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
          <Text style={styles.small}>Level {e.level}</Text>
          {e.quiz_streak ? (
            <View style={styles.inline}>
              <Icon name="flame" size={12} color="#E8590C" />
              <Text style={styles.small}>{e.quiz_streak}</Text>
            </View>
          ) : null}
          {e.career ? (
            <View style={styles.inline}>
              <Icon name={fromFa(e.career.icon)} size={12} color={palette.inkMuted} />
              <Text style={styles.small} numberOfLines={1}>{e.career.name}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <Text style={styles.rowEp}>{e.ep.toLocaleString()}<Text style={styles.small}> EP</Text></Text>
    </Pressable>
  );
}

function Callout({ icon, text, action, onAction }: { icon: 'eye' | 'briefcase'; text: string; action: string; onAction: () => void }) {
  return (
    <View style={styles.callout}>
      <Icon name={icon} size={18} color={palette.blueInk} />
      <View style={{ flex: 1, gap: 10 }}>
        <Text style={styles.calloutText}>{text}</Text>
        <Pressable
          onPress={() => {
            tap('light');
            onAction();
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.smallBtn, { alignSelf: 'flex-start' }, pressed && { opacity: 0.8 }]}
        >
          <Text style={styles.smallBtnText}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, lineHeight: 17 },
  month: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  monthName: { fontFamily: font.display, fontSize: 22, color: palette.ink },
  ends: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 30, borderRadius: radii.pill, backgroundColor: palette.blueSoft },
  endsText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blueInk },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 34 },
  podiumCol: { flex: 1 },
  podiumCard: {
    alignItems: 'center', paddingTop: 24, paddingBottom: 14, paddingHorizontal: 8, borderRadius: 20,
    backgroundColor: palette.surface, borderWidth: 1,
  },
  podiumFirst: { paddingTop: 28, paddingBottom: 18, backgroundColor: '#FFFDF6' },
  medal: { position: 'absolute', top: -13, alignSelf: 'center', width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  medalText: { fontFamily: font.textHeavy, fontSize: 12.5, color: '#fff' },
  podiumName: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginTop: 8, maxWidth: '100%' },
  podiumEpPill: { marginTop: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  podiumEp: { fontFamily: font.textHeavy, fontSize: 12.5 },
  podiumBlock: { width: '100%', borderTopLeftRadius: 16, borderTopRightRadius: 16, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 8 },
  podiumPlace: { fontFamily: font.textHeavy, fontSize: 24 },
  meCard: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  meRank: { fontFamily: font.textHeavy, fontSize: 24, color: palette.blue, minWidth: 48 },
  meTitle: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, paddingHorizontal: 14, height: 48, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, outlineWidth: 0 },
  list: { marginTop: 12, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  rank: { width: 28, textAlign: 'center', fontFamily: font.textHeavy, fontSize: 15, color: palette.inkMuted },
  rowName: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  rowEp: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  more: { alignItems: 'center', paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  moreText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  callout: { flexDirection: 'row', gap: 12, marginTop: 16, padding: 16, borderRadius: 18, backgroundColor: palette.blueSoft },
  calloutText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.blueInk },
  smallBtn: { paddingHorizontal: 14, height: 38, borderRadius: radii.pill, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  smallBtnText: { fontFamily: font.textBold, fontSize: 13.5, color: '#fff' },
  lastMonth: { marginTop: 18, padding: 16, borderRadius: 20, backgroundColor: palette.butter, gap: 10 },
  lastTitle: { fontFamily: font.textBold, fontSize: 15, color: '#8A5A0B' },
  lastRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lastPlace: { width: 18, fontFamily: font.textHeavy, fontSize: 15, color: '#A8701A' },
  howLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 20, paddingVertical: 10 },
  howText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
});
