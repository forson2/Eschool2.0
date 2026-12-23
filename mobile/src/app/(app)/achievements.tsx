import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useDerivedValue, useReducedMotion, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ProgressRing, tint } from '@/components/courses/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa } from '@/components/Icon';
import { PageState, Sheet } from '@/components/settings/kit';
import { font, motion, palette, radii, type } from '@/constants/theme';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';

type Achievement = {
  key: string; category: string; title: string; description: string; icon: string; color: string;
  tier: string; tier_label: string; tier_color: string; badge: boolean; legendary?: boolean;
  unlocked: boolean; unlocked_at: string | null; new: boolean; progress: number; target: number; percent: number;
  holders: number; rarity: number; order?: number;
};
type Data = {
  achievements: Achievement[]; categories: { key: string; title: string }[];
  unlocked_count: number; total: number; badges_earned: number; badges_total: number;
  legendary_earned: number; legendary_total: number; ep_total: number; level: number;
};
type Filter = 'all' | 'earned' | 'next' | string;

const dateOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/** Achievements: every one you can earn, grouped like the website, with how close you are to each. */
export default function Achievements() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const load = useCallback(() => api.old<Data>('/api/achievements'), [api]);
  const q = useQueryLike(load);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Achievement | null>(null);
  const d = q.data;

  const sections = useMemo(() => {
    if (!d) return [];
    const list = d.achievements.filter((a) =>
      filter === 'all' ? true : filter === 'earned' ? a.unlocked : filter === 'next' ? !a.unlocked && a.percent > 0 : a.category === filter,
    );
    const legendary = list.filter((a) => a.legendary).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const out = d.categories
      .map((c) => ({ key: c.key, title: c.title, items: list.filter((a) => a.category === c.key && !a.legendary) }))
      .filter((s) => s.items.length);
    if (legendary.length) out.push({ key: 'legendary', title: 'Legendary', items: legendary });
    if (filter === 'next') for (const s of out) s.items.sort((a, b) => b.percent - a.percent);
    return out;
  }, [d, filter]);

  const nextUp = useMemo(() => d?.achievements.filter((a) => !a.unlocked && !a.legendary).sort((a, b) => b.percent - a.percent)[0], [d]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader title="Achievements" />
      {!d ? (
        <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={q.loading} onRefresh={q.reload} tintColor={palette.blue} />}
        >
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={styles.summary}>
            <ProgressRing value={Math.round((d.unlocked_count / Math.max(1, d.total)) * 100)} size={70} stroke={7} label={`${d.unlocked_count}`} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={styles.summaryTitle}>{d.unlocked_count} of {d.total} unlocked</Text>
              <View style={styles.summaryRow}>
                <Fact label="Badges" value={`${d.badges_earned}/${d.badges_total}`} bg={palette.butter} />
                <Fact label="Legendary" value={`${d.legendary_earned}/${d.legendary_total}`} bg={palette.lilac} />
                <Fact label="Level" value={String(d.level)} bg={palette.sky} />
              </View>
            </View>
          </Animated.View>

          {nextUp ? (
            <Pressable onPress={() => setOpen(nextUp)} accessibilityRole="button" accessibilityLabel={`Closest next: ${nextUp.title}, ${nextUp.percent}%`} style={({ pressed }) => [styles.next, pressed && { opacity: 0.9 }]}>
              <Text style={styles.nextKicker}>Closest next</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
                <Medal a={nextUp} size={46} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.nextTitle}>{nextUp.title}</Text>
                  <Text style={styles.small} numberOfLines={1}>{nextUp.description}</Text>
                  <Bar percent={nextUp.percent} color={nextUp.color} />
                </View>
                <Text style={styles.nextPct}>{nextUp.progress}/{nextUp.target}</Text>
              </View>
            </Pressable>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={{ marginHorizontal: -20 }}>
            {[{ key: 'all', title: 'All' }, { key: 'earned', title: 'Earned' }, { key: 'next', title: 'In progress' }, ...d.categories].map((c) => (
              <Pressable
                key={c.key}
                onPress={() => {
                  tap('select');
                  setFilter(c.key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: filter === c.key }}
                style={[styles.filter, filter === c.key && styles.filterOn]}
              >
                <Text style={[styles.filterText, filter === c.key && { color: '#fff' }]}>{c.title}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Animated.View key={filter} entering={FadeIn.duration(220)}>
            {sections.length ? (
              sections.map((s) => (
                <View key={s.key} style={{ marginTop: 22 }}>
                  <Text style={styles.sectionTitle}>{s.title}</Text>
                  <View style={styles.grid}>
                    {s.items.map((a) => (
                      <Pressable
                        key={a.key}
                        testID="achievement"
                        onPress={() => {
                          tap('light');
                          setOpen(a);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${a.title}, ${a.tier_label}${a.unlocked ? ', unlocked' : `, ${a.progress} of ${a.target}`}${a.new ? ', new' : ''}`}
                        style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.97 }] }]}
                      >
                        {a.new ? (
                          <View style={styles.newTag}>
                            <Text style={styles.newText}>NEW</Text>
                          </View>
                        ) : null}
                        <Medal a={a} size={52} />
                        <Text style={[styles.tileTitle, !a.unlocked && { color: palette.inkSoft }]} numberOfLines={2}>{a.title}</Text>
                        <Text style={[styles.tier, { color: a.unlocked ? a.tier_color : palette.inkFaint }]}>{a.tier_label}</Text>
                        {!a.unlocked ? <Bar percent={a.percent} color={a.color} /> : null}
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))
            ) : (
              <View style={{ alignItems: 'center', padding: 30, gap: 8 }}>
                <Icon name="award" size={28} color={palette.inkFaint} />
                <Text style={[styles.small, { textAlign: 'center' }]}>
                  {filter === 'earned' ? 'Your first achievements will show here. Finish a module or a quiz to start.' : 'Nothing here yet.'}
                </Text>
              </View>
            )}
          </Animated.View>
        </ScrollView>
      )}

      <Sheet visible={!!open} onClose={() => setOpen(null)}>
        {open ? (
          <View style={{ alignItems: 'center' }}>
            <Medal a={open} size={84} />
            <Text style={[type.title, { fontSize: 23, textAlign: 'center', marginTop: 14 }]}>{open.title}</Text>
            <Text style={[styles.tier, { color: open.tier_color, fontSize: 13, marginTop: 4 }]}>
              {open.tier_label}{open.badge ? ' · badge' : ''}
            </Text>
            <Text style={[type.body, { textAlign: 'center', marginTop: 10 }]}>{open.description}</Text>
            {open.unlocked ? (
              <View style={[styles.sheetFact, { backgroundColor: palette.mint }]}>
                <Icon name="checkCircle" size={18} color={palette.teal} />
                <Text style={styles.sheetFactText}>Unlocked {dateOf(open.unlocked_at)}</Text>
              </View>
            ) : (
              <View style={{ alignSelf: 'stretch', marginTop: 18 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={styles.small}>Your progress</Text>
                  <Text style={[styles.small, { fontFamily: font.textBold, color: palette.ink }]}>{open.progress} / {open.target}</Text>
                </View>
                <Bar percent={open.percent} color={open.color} tall />
              </View>
            )}
            <Text style={[styles.small, { marginTop: 14, textAlign: 'center' }]}>
              {open.holders === 0 ? 'No learner has this one yet.' : `${open.holders} learner${open.holders === 1 ? '' : 's'} (${open.rarity}%) ${open.holders === 1 ? 'has' : 'have'} it.`}
            </Text>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

/** The achievement's icon on a soft disc in its colour; grey until it's unlocked, with a gold edge for badges. */
function Medal({ a, size }: { a: Achievement; size: number }) {
  const color = a.unlocked ? a.color : '#A8AFC0';
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: tint(color, a.unlocked ? 0.14 : 0.1),
        borderWidth: a.badge && a.unlocked ? 2 : 0, borderColor: a.tier_color,
      }}
    >
      <Icon name={fromFa(a.icon)} size={size * 0.46} color={color} />
      {!a.unlocked ? (
        <View style={[styles.lock, { width: size * 0.36, height: size * 0.36, borderRadius: size * 0.18 }]}>
          <Icon name="lock" size={size * 0.2} color={palette.inkMuted} />
        </View>
      ) : null}
    </View>
  );
}

function Bar({ percent, color, tall }: { percent: number; color: string; tall?: boolean }) {
  const reduce = useReducedMotion();
  const p = useDerivedValue(() => (reduce ? percent : withSpring(percent, motion.springSlow)), [percent, reduce]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.min(100, Math.max(0, p.value))}%` }));
  const h = tall ? 10 : 6;
  return (
    <View style={{ height: h, borderRadius: h / 2, backgroundColor: palette.paper, overflow: 'hidden', marginTop: tall ? 0 : 8, alignSelf: 'stretch' }}>
      <Animated.View style={[{ height: h, borderRadius: h / 2, backgroundColor: color }, fill]} />
    </View>
  );
}

function Fact({ label, value, bg }: { label: string; value: string; bg: string }) {
  return (
    <View style={[styles.fact, { backgroundColor: bg }]}>
      <Text style={styles.factValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.factLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, lineHeight: 17 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  summaryTitle: { fontFamily: font.textBold, fontSize: 17, color: palette.ink },
  summaryRow: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 8 },
  factValue: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  factLabel: { fontFamily: font.textMedium, fontSize: 11, color: palette.inkSoft },
  next: { marginTop: 14, padding: 16, borderRadius: 20, backgroundColor: palette.blueSoft },
  nextKicker: { ...type.overline, color: palette.blueInk },
  nextTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  nextPct: { fontFamily: font.textHeavy, fontSize: 15, color: palette.blueInk },
  filters: { gap: 8, paddingHorizontal: 20, marginTop: 18 },
  filter: { paddingHorizontal: 14, height: 36, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong, justifyContent: 'center' },
  filterOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  filterText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  sectionTitle: { fontFamily: font.display, fontSize: 19, color: palette.ink, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '31.5%', flexGrow: 0, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 8, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tileTitle: { fontFamily: font.textBold, fontSize: 12.5, lineHeight: 16, color: palette.ink, textAlign: 'center', marginTop: 8, minHeight: 32 },
  tier: { fontFamily: font.textBold, fontSize: 11, letterSpacing: 0.3, marginTop: 2 },
  newTag: { position: 'absolute', top: 8, right: 8, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: palette.danger, zIndex: 1 },
  newText: { fontFamily: font.textHeavy, fontSize: 9.5, color: '#fff', letterSpacing: 0.5 },
  lock: { position: 'absolute', right: -2, bottom: -2, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.line },
  sheetFact: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14 },
  sheetFactText: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
});
