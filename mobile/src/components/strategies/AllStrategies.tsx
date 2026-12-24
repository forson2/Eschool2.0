import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import { ChoiceRow, Sheet } from '@/components/settings/kit';
import type { Hub } from '@/components/strategies/hub';
import { font, motion, palette, radii, type } from '@/constants/theme';
import { CAT_LABEL, CAT_TINT, EVIDENCE, EVIDENCE_HELP, HELPS_LESS, ICON, STRATEGIES, TIME_LABEL, TIME_RANK, type Strategy } from '@/lib/strategies';

const CATS = [{ v: '', l: 'All types' }, { v: 'reading', l: 'Reading' }, { v: 'memorization', l: 'Memorization' }, { v: 'mastery', l: 'Mastery' }];
const DIFFS = [{ v: '', l: 'Any difficulty' }, { v: 'easy', l: 'Easy' }, { v: 'medium', l: 'Medium' }, { v: 'advanced', l: 'Advanced' }];
const TIMES = [{ v: '', l: 'Any length' }, { v: 'quick', l: 'Quick session (5–10 min)' }, { v: 'medium', l: 'Medium session (15–30 min)' }, { v: 'deep', l: 'Long session (1 hour+)' }];
const SORTS = [{ v: 'evidence', l: 'Strongest evidence' }, { v: 'liked', l: 'Most liked' }, { v: 'quick', l: 'Quickest to start' }, { v: 'name', l: 'Name A–Z' }];
const TIME_MAP: Record<string, string> = { quick: '5-10 min', medium: '15-30 min', deep: '1+ hour' };
type Pick = 'cat' | 'diff' | 'time' | 'sort';

/** All strategies: the 10 guides with search, filters and sorting, as on the old page. */
export function AllStrategies({ hub }: { hub: Hub }) {
  const [term, setTerm] = useState('');
  const [cat, setCat] = useState('');
  const [diff, setDiff] = useState('');
  const [time, setTime] = useState('');
  const [sort, setSort] = useState('evidence');
  const [sheet, setSheet] = useState<Pick | null>(null);
  const [help, setHelp] = useState(false);
  const likesOf = (s: Strategy) => Number(hub.likes.counts[s.id] || 0);

  const q = term.trim().toLowerCase();
  const list = STRATEGIES.filter((s) => {
    if (cat && s.category !== cat) return false;
    if (diff && s.difficulty !== diff) return false;
    if (time && s.timeRequired !== TIME_MAP[time]) return false;
    if (q && ![s.title, s.description, s.longDescription, s.example, ...s.steps, ...s.tips].join(' ').toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => {
    if (sort === 'liked') return likesOf(b) - likesOf(a) || a.title.localeCompare(b.title);
    if (sort === 'quick') return TIME_RANK[a.timeRequired] - TIME_RANK[b.timeRequired] || a.title.localeCompare(b.title);
    if (sort === 'name') return a.title.localeCompare(b.title);
    return EVIDENCE[b.evidence].rank - EVIDENCE[a.evidence].rank || likesOf(b) - likesOf(a) || a.id - b.id;
  });
  const filtersOn = !!(q || cat || diff || time);
  const clear = () => {
    setTerm('');
    setCat('');
    setDiff('');
    setTime('');
  };
  const options: Record<Pick, { list: { v: string; l: string }[]; value: string; set: (v: string) => void; title: string }> = {
    cat: { list: CATS, value: cat, set: setCat, title: 'Type' },
    diff: { list: DIFFS, value: diff, set: setDiff, title: 'Difficulty' },
    time: { list: TIMES, value: time, set: setTime, title: 'Time needed' },
    sort: { list: SORTS, value: sort, set: setSort, title: 'Sort by' },
  };
  const labelOf = (k: Pick) => options[k].list.find((o) => o.v === options[k].value)?.l ?? '';

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.search}>
        <Icon name="search" size={18} color={palette.inkMuted} />
        <TextInput
          value={term}
          onChangeText={setTerm}
          placeholder="Search strategies, steps or tips"
          placeholderTextColor={palette.inkFaint}
          style={styles.searchInput}
          autoCorrect={false}
          accessibilityLabel="Search strategies"
        />
      </View>
      <View style={styles.filters}>
        {(['cat', 'diff', 'time', 'sort'] as Pick[]).map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              tap('light');
              setSheet(k);
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.pill, k !== 'sort' && options[k].value && styles.pillOn, pressed && { transform: [{ scale: motion.pressScale }] }]}
          >
            <Text style={[styles.pillText, k !== 'sort' && options[k].value && { color: palette.blue }]} numberOfLines={1}>{labelOf(k)}</Text>
            <Icon name="chevronRight" size={13} color={palette.inkFaint} />
          </Pressable>
        ))}
      </View>
      <View style={styles.resultBar}>
        <Text style={type.small}>Showing {list.length} {list.length === 1 ? 'strategy' : 'strategies'}</Text>
        {filtersOn ? (
          <Pressable onPress={clear} hitSlop={8} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Icon name="refresh" size={14} color={palette.blue} />
            <Text style={styles.link}>Clear filters</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable onPress={() => setHelp(!help)} accessibilityRole="button" accessibilityState={{ expanded: help }} style={styles.help}>
        <Text style={[styles.link, { flex: 1 }]}>What do “strong”, “moderate” and “limited” evidence mean?</Text>
        <Icon name="chevronRight" size={15} color={palette.blue} />
      </Pressable>
      {help ? <Text style={[styles.body, { paddingHorizontal: 4 }]}>{EVIDENCE_HELP}</Text> : null}

      {!list.length ? (
        <View style={styles.empty}>
          <Icon name="search" size={24} color={palette.blue} />
          <Text style={styles.h3}>No strategies match</Text>
          <Text style={type.small}>Try a different word or clear the filters.</Text>
        </View>
      ) : (
        list.map((s) => <Card key={s.id} s={s} hub={hub} />)
      )}
      {!filtersOn ? (
        <View style={[styles.card, { backgroundColor: palette.butter, borderColor: 'transparent' }]}>
          <View style={styles.cardTop}>
            <View style={[styles.cardIcon, { backgroundColor: '#fff' }]}><Icon name="alert" size={20} color="#9A6A10" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.h3}>Common habits that help less</Text>
              <Text style={type.small}>Good to know</Text>
            </View>
          </View>
          {HELPS_LESS.map((h) => (
            <Text key={h.b} style={styles.body}><Text style={{ fontFamily: font.textBold, color: palette.ink }}>{h.b}</Text> {h.t}</Text>
          ))}
          <Text style={type.small}>Highlighting and re-reading were rated “low utility” in the Dunlosky et al. (2013) review.</Text>
        </View>
      ) : null}

      <Sheet visible={!!sheet} onClose={() => setSheet(null)} title={sheet ? options[sheet].title : ''}>
        {sheet
          ? options[sheet].list.map((o) => (
              <ChoiceRow key={o.v || 'none'} title={o.l} selected={options[sheet].value === o.v} onPress={() => { options[sheet].set(o.v); setSheet(null); }} />
            ))
          : null}
      </Sheet>
    </View>
  );
}

export function LikeButton({ hub, s, long }: { hub: Hub; s: Strategy; long?: boolean }) {
  const liked = hub.likes.liked.includes(s.id);
  const n = Number(hub.likes.counts[s.id] || 0);
  return (
    <Pressable
      onPress={() => {
        tap(liked ? 'light' : 'success');
        void hub.toggleLike(s.id);
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: liked }}
      accessibilityLabel={liked ? `Unlike ${s.title}` : `Like ${s.title}`}
      style={({ pressed }) => [styles.like, liked && { backgroundColor: palette.rose }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      <Icon name={liked ? 'heartFill' : 'heart'} size={17} color={liked ? '#D6456B' : palette.inkMuted} />
      <Text style={[styles.likeText, liked && { color: '#D6456B' }]}>{long ? `${liked ? 'Liked' : 'Like'} · ` : ''}{n}</Text>
    </Pressable>
  );
}

function Card({ s, hub }: { s: Strategy; hub: Hub }) {
  const ev = EVIDENCE[s.evidence];
  const tint = CAT_TINT[s.category];
  return (
    <View style={styles.card} testID="strategy-card">
      <View style={styles.cardTop}>
        <View style={[styles.cardIcon, { backgroundColor: tint.bg }]}>
          <Icon name={ICON[s.id] ?? ('bulb' as IconName)} size={22} color={tint.fg} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.h3}>{s.title}</Text>
          <View style={styles.chips}>
            <View style={styles.chip}><Text style={styles.chipText}>{CAT_LABEL[s.category]}</Text></View>
            <View style={styles.chip}><Text style={styles.chipText}>{s.difficulty.charAt(0).toUpperCase() + s.difficulty.slice(1)}</Text></View>
          </View>
        </View>
      </View>
      <Text style={styles.body}>{s.description}</Text>
      <View style={styles.meta}>
        <View style={styles.metaItem}>
          <Icon name="clock" size={14} color={palette.inkMuted} />
          <Text style={type.small}>{TIME_LABEL[s.timeRequired]} a session</Text>
        </View>
        <View style={[styles.chip, { backgroundColor: ev.bg }]}><Text style={[styles.chipText, { color: ev.color }]}>{ev.label}</Text></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          onPress={() => {
            tap('light');
            router.push({ pathname: '/strategies/[id]', params: { id: String(s.id) } });
          }}
          accessibilityRole="button"
          accessibilityLabel={`View guide: ${s.title}`}
          style={({ pressed }) => [styles.primary, pressed && { transform: [{ scale: motion.pressScale }] }]}
        >
          <Icon name="book" size={16} color="#fff" stroke={2} />
          <Text style={styles.primaryText}>View guide</Text>
        </Pressable>
        <LikeButton hub={hub} s={s} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.surface, borderRadius: radii.field, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 14, height: 50 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, color: palette.ink, height: '100%' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 13, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, maxWidth: '100%' },
  pillOn: { backgroundColor: palette.blueSoft, borderColor: 'transparent' },
  pillText: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft, flexShrink: 1 },
  resultBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { fontFamily: font.textBold, fontSize: 13, color: palette.blue },
  help: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: palette.blueSoft, borderRadius: 14, padding: 12 },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  h3: { fontFamily: font.textBold, fontSize: 16.5, lineHeight: 22, color: palette.ink },
  empty: { alignItems: 'center', gap: 6, padding: 30, backgroundColor: palette.surface, borderRadius: 22, borderWidth: 1, borderStyle: 'dashed', borderColor: palette.lineStrong },
  card: { backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: palette.line },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  cardIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 6, marginTop: 4 },
  chip: { backgroundColor: palette.paper, borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3 },
  chipText: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkSoft },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  primary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 44, borderRadius: radii.button, backgroundColor: palette.blue },
  primaryText: { fontFamily: font.textBold, fontSize: 14.5, color: '#fff' },
  like: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: radii.button, backgroundColor: palette.paper },
  likeText: { fontFamily: font.textBold, fontSize: 14, color: palette.inkMuted },
});
