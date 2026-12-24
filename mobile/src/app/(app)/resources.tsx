import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { ResourceCard } from '@/components/resources/ResourceCard';
import { ChoiceRow, Sheet, useToast } from '@/components/settings/kit';
import { font, motion, palette, radii, type } from '@/constants/theme';
import {
  GRADES, SORTS, TABS, type Resource, type ResourceList, type Sort, type Tab, listQuery, onResourceChange, toggleLike, toggleSave,
} from '@/lib/resources';
import { useSession } from '@/lib/session';

type Filters = { tab: Tab; search: string; grade: string; sort: Sort };
type State = { key: string; items: Resource[]; total: number; hasMore: boolean };

const keyOf = (f: Filters) => JSON.stringify(f);

/** Educational Resources: Eschool's videos, notes, past papers and more, as on the old Resources page. */
export default function ResourcesScreen() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [f, setF] = useState<Filters>({ tab: 'all', search: '', grade: '', sort: 'newest' });
  const [typed, setTyped] = useState('');
  const [list, setList] = useState<State | null>(null);
  const [counts, setCounts] = useState<{ all: number; saved: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sheet, setSheet] = useState<'grade' | 'sort' | null>(null);
  const seq = useRef(0);

  const fetchPage = useCallback(
    async (filters: Filters, offset: number) => api.old<ResourceList>(listQuery({ ...filters, offset, counts: offset === 0 })),
    [api],
  );

  // load the first page whenever the filters change (older replies are dropped)
  useEffect(() => {
    const n = ++seq.current;
    fetchPage(f, 0)
      .then((r) => {
        if (n !== seq.current) return;
        setList({ key: keyOf(f), items: r.resources, total: r.total, hasMore: r.has_more });
        if (r.counts) setCounts(r.counts);
        setError(null);
      })
      .catch((e) => n === seq.current && setError(e instanceof Error ? e.message : 'Couldn’t load resources.'));
  }, [f, fetchPage]);

  // typing searches after a short pause
  useEffect(() => {
    const t = setTimeout(() => setF((old) => (old.search === typed ? old : { ...old, search: typed })), 350);
    return () => clearTimeout(t);
  }, [typed]);

  // likes, saves and views made here or on a resource's page
  useEffect(
    () =>
      onResourceChange((id, patch, savedTotal) => {
        setList((s) => (s ? { ...s, items: s.items.map((r) => (r.id === id ? { ...r, ...patch } : r)) } : s));
        if (savedTotal !== undefined) setCounts((c) => (c ? { ...c, saved: savedTotal } : c));
      }),
    [],
  );

  const current = list && list.key === keyOf(f) ? list : null;
  const filtersOn = !!(f.search.trim() || f.grade);

  const more = async () => {
    if (!current || busy) return;
    setBusy(true);
    try {
      const r = await fetchPage(f, current.items.length);
      setList((s) => (s && s.key === current.key ? { ...s, items: [...s.items, ...r.resources.filter((x) => !s.items.some((y) => y.id === x.id))], hasMore: r.has_more } : s));
    } catch {
      toast.show('More resources could not be loaded.', true);
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const r = await fetchPage(f, 0);
      setList({ key: keyOf(f), items: r.resources, total: r.total, hasMore: r.has_more });
      if (r.counts) setCounts(r.counts);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load resources.');
    } finally {
      setRefreshing(false);
    }
  };

  const onSave = async (r: Resource) => {
    try {
      const saved = await toggleSave(api, r);
      toast.show(saved ? 'Saved. Find it under Saved.' : 'Removed from Saved');
      if (!saved && f.tab === 'saved') setList((s) => (s ? { ...s, items: s.items.filter((x) => x.id !== r.id), total: Math.max(0, s.total - 1) } : s));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const onLike = async (r: Resource) => {
    try {
      await toggleLike(api, r);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  const clear = () => {
    setTyped('');
    setF((old) => ({ ...old, search: '', grade: '' }));
  };

  const header = (
    <View>
      <View style={styles.hero} testID="resources-hero">
        <View style={styles.heroIcon}>
          <Icon name="book" size={24} color={palette.blue} />
        </View>
        <Text style={styles.heroTitle}>Educational Resources</Text>
        <Text style={styles.heroText}>Videos, notes, past papers and more, prepared by Eschool. Save the ones you need for later.</Text>
        <View style={styles.heroStats}>
          <Stat value={counts?.all} label="resources" />
          <View style={styles.statLine} />
          <Stat value={counts?.saved} label="saved" />
        </View>
      </View>

      <View style={styles.search}>
        <Icon name="search" size={18} color={palette.inkMuted} />
        <TextInput
          value={typed}
          onChangeText={setTyped}
          placeholder="Search by subject, title or topic"
          placeholderTextColor={palette.inkFaint}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search resources"
          onSubmitEditing={() => setF((old) => ({ ...old, search: typed }))}
        />
        {typed ? (
          <Pressable onPress={() => setTyped('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Icon name="xCircle" size={18} color={palette.inkFaint} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <TabChip
            key={t.value}
            icon={t.icon}
            label={t.label}
            count={t.value === 'saved' ? counts?.saved : undefined}
            selected={f.tab === t.value}
            onPress={() => setF((old) => ({ ...old, tab: t.value }))}
          />
        ))}
      </ScrollView>

      <View style={styles.filters}>
        <FilterPill icon="layers" label={GRADES.find((g) => g.value === f.grade)?.label ?? 'All grades'} on={!!f.grade} onPress={() => setSheet('grade')} />
        <FilterPill icon="sliders" label={SORTS.find((s) => s.value === f.sort)?.label ?? 'Newest first'} on={false} onPress={() => setSheet('sort')} />
      </View>
      <View style={styles.resultBar}>
        <Text style={type.small} accessibilityLiveRegion="polite">
          {current ? `${current.total} ${current.total === 1 ? 'resource' : 'resources'}` : ' '}
        </Text>
        {filtersOn ? (
          <Pressable onPress={clear} hitSlop={8} accessibilityRole="button" style={styles.clear}>
            <Icon name="refresh" size={14} color={palette.blue} />
            <Text style={styles.clearText}>Clear filters</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  const empty = () => {
    if (error) return <Empty icon="alert" title="Couldn’t load resources" text="Check your connection and try again." action="Try again" onAction={refresh} />;
    if (!current) return <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} />;
    if (filtersOn) return <Empty icon="search" title="No matching resources" text="Try a different word or clear the filters." action="Clear filters" onAction={clear} />;
    if (f.tab === 'saved') return <Empty icon="bookmark" title="Nothing saved yet" text="Tap the bookmark on any resource to keep it here. Saved items follow your account on every device." />;
    if (f.tab === 'all') return <Empty icon="book" title="No resources yet" text="When Eschool adds videos, notes or papers, they appear here." />;
    const word = { videos: 'videos', documents: 'documents', images: 'images', audio: 'audio' }[f.tab as 'videos'] ?? 'files';
    return <Empty icon="layers" title="Nothing here yet" text={`No ${word} have been shared yet.`} />;
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader title="Resources" />
      <FlatList
        data={current?.items ?? []}
        keyExtractor={(r) => String(r.id)}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item, index }) => (
          <Animated.View entering={index < 6 ? FadeIn.duration(motion.fadeMs * 1.5).delay(index * 40) : undefined} style={{ marginBottom: 14 }}>
            <ResourceCard r={item} onLike={() => onLike(item)} onSave={() => onSave(item)} />
          </Animated.View>
        )}
        ListFooterComponent={
          current?.hasMore ? (
            <Pressable onPress={more} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.8 }]}>
              {busy ? <ActivityIndicator color={palette.blue} /> : <Text style={styles.moreText}>Show more</Text>}
            </Pressable>
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={() => current?.hasMore && !busy && more()}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.blue} />}
      />

      <Sheet visible={sheet === 'grade'} onClose={() => setSheet(null)} title="Grade">
        <ScrollView style={{ maxHeight: 420 }}>
          {GRADES.map((g) => (
            <ChoiceRow key={g.value || 'all'} title={g.label} selected={f.grade === g.value} onPress={() => { setF((old) => ({ ...old, grade: g.value })); setSheet(null); }} />
          ))}
        </ScrollView>
      </Sheet>
      <Sheet visible={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort by">
        {SORTS.map((s) => (
          <ChoiceRow key={s.value} title={s.label} selected={f.sort === s.value} onPress={() => { setF((old) => ({ ...old, sort: s.value })); setSheet(null); }} />
        ))}
      </Sheet>
    </View>
  );
}

function Stat({ value, label }: { value?: number; label: string }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 70 }}>
      <Text style={styles.statValue}>{value ?? '–'}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function TabChip({ icon, label, count, selected, onPress }: { icon: IconName; label: string; count?: number; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        if (!selected) tap('select');
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      aria-selected={selected}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tab, selected && styles.tabOn, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      <Icon name={icon} size={16} color={selected ? '#fff' : palette.inkSoft} stroke={2} />
      <Text style={[styles.tabText, selected && { color: '#fff' }]}>{label}</Text>
      {count ? (
        <View style={[styles.tabCount, selected && { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
          <Text style={[styles.tabCountText, selected && { color: '#fff' }]}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function FilterPill({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      accessibilityRole="button"
      style={({ pressed }) => [styles.pill, on && { backgroundColor: palette.blueSoft, borderColor: 'transparent' }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      <Icon name={icon} size={15} color={on ? palette.blue : palette.inkSoft} />
      <Text style={[styles.pillText, on && { color: palette.blue }]}>{label}</Text>
      <Icon name="chevronRight" size={14} color={palette.inkFaint} />
    </Pressable>
  );
}

function Empty({ icon, title, text, action, onAction }: { icon: IconName; title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty} testID="resources-empty">
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={26} color={palette.blue} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" style={({ pressed }) => [styles.emptyBtn, pressed && { opacity: 0.85 }]}>
          <Text style={styles.emptyBtnText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: palette.sky, borderRadius: 26, padding: 20, marginTop: 4 },
  heroIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: palette.blueInk, marginTop: 14 },
  heroText: { ...type.body, fontSize: 15, lineHeight: 22, marginTop: 4 },
  heroStats: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 8, marginTop: 16 },
  statLine: { width: 1, height: 28, backgroundColor: palette.lineStrong },
  statValue: { fontFamily: font.display, fontSize: 20, color: palette.blueInk },
  statLabel: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.surface, borderRadius: radii.field, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 14, height: 50, marginTop: 16 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, color: palette.ink, height: '100%' },
  tabs: { gap: 8, paddingVertical: 14 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: palette.inkSoft },
  tabCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  tabCountText: { fontFamily: font.textBold, fontSize: 11, color: palette.blue },
  filters: { flexDirection: 'row', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  pillText: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft },
  resultBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, minHeight: 44 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  clearText: { fontFamily: font.textBold, fontSize: 13, color: palette.blue },
  more: { height: 48, borderRadius: radii.button, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  moreText: { fontFamily: font.textBold, fontSize: 15, color: palette.blue },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, backgroundColor: palette.surface, borderRadius: 24, borderWidth: 1, borderColor: palette.line, borderStyle: 'dashed' },
  emptyIcon: { width: 56, height: 56, borderRadius: 20, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: font.textBold, fontSize: 17, color: palette.ink, marginTop: 14 },
  emptyText: { ...type.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center', marginTop: 6, maxWidth: 320 },
  emptyBtn: { marginTop: 16, height: 42, paddingHorizontal: 20, borderRadius: radii.pill, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { fontFamily: font.textBold, fontSize: 14, color: '#fff' },
});
