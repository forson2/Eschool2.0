import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { tap } from '@/components/auth/Buttons';
import { Avatar, Bar, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa } from '@/components/Icon';
import { BadgeCard, LegendCard, type Badge, type Legend, type Level, type Tier } from '@/components/teacher/badges';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

type Row = {
  id: number; name: string; initials: string; avatar_url?: string | null; is_me: boolean; rank: number; score: number; level: Level;
  subjects?: string[]; learners: number; lessons: number; parent_reviews: number; parent_avg: number | null; years: number; time_on?: string;
  badge_count: number; legend_count: number; top_badges?: { name: string; label: string; color: string; icon: string }[];
};
type Me = Row & {
  badges: Badge[]; legends: Legend[]; top_percent: number | null; score_parts: Record<string, number>; score_reasons: string[];
};
type Data = { me: Me | null; teachers: Row[]; total: number; levels: { name: string; points: number; score: number }[]; tiers: Tier[]; subjects: string[]; subject: string };

const SORTS: [string, string, keyof Row | null][] = [
  ['rank', 'Rank', null], ['learners', 'Learners', 'learners'], ['lessons', 'Lessons taught', 'lessons'],
  ['parent_reviews', 'Parent reviews', 'parent_reviews'], ['years', 'Time on Eschool', 'years'], ['badges', 'Badges', 'badge_count'],
];
const num = (n: number) => Number(n || 0).toLocaleString();

/**
 * Rankings (the old /teacher-rankings): your score and place, your level, how your score is made, the Teacher Legends,
 * your badges, the leaderboard (search, subject, sort) and how ranking works. From /api/teacher/rankings.
 */
export default function TeacherRankings() {
  const { api } = useSession();
  const [d, setD] = useState<Data | null>(null);
  const [subject, setSubject] = useState('');
  const [sort, setSort] = useState('rank');
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (subj: string) =>
      api.old<Data>(`/api/teacher/rankings${subj ? `?subject=${encodeURIComponent(subj)}` : ''}`)
        // the top of the page stays as first loaded; only the leaderboard follows the subject (as on the old page)
        .then((r) => { setD((old) => (old && subj ? { ...old, teachers: r.teachers, subject: r.subject } : r)); setError(null); })
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load rankings. Check your connection and refresh.')),
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load('');
    }, [load]),
  );

  const me = d?.me ?? null;
  const key = SORTS.find((s) => s[0] === sort)?.[2] ?? null;
  const ql = q.trim().toLowerCase();
  let rows = (d?.teachers ?? []).filter((t) => !ql || t.name.toLowerCase().includes(ql) || (t.subjects || []).some((s) => s.toLowerCase().includes(ql)));
  if (key) rows = [...rows].sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0) || a.rank - b.rank);

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Rankings" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); setSubject(''); await load(''); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        {!d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load(subject)} />
          </View>
        ) : null}
        {d ? (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Hero d={d} me={me} />
            {me ? (
              <>
                <Levels d={d} me={me} />
                <ScoreParts me={me} />
                <SectionTitle title="Legendary Badges" />
                <Text style={styles.body}>The rarest honours for teachers on Eschool. Each one needs several hard things at the same time and takes many months of real teaching. Once earned, a Legend is yours for good.</Text>
                <Text style={[styles.countLine]}>{me.legends.filter((g) => g.earned).length} / {me.legends.length} Legends earned</Text>
                <View style={{ gap: 10 }}>
                  {me.legends.map((g) => <LegendCard key={g.key} g={g} />)}
                </View>
                <SectionTitle title="Your badges" />
                <Text style={styles.body}>Five tiers per badge. Gold and above also need a high Eschool score, so volume alone isn&apos;t enough. Once earned, a badge is yours to keep.</Text>
                <View style={styles.tierKey}>
                  {d.tiers.map((t) => (
                    <View key={t.key} style={styles.tierKeyItem}>
                      <View style={[styles.dot, { backgroundColor: t.color }]} />
                      <Text style={styles.meta}>{t.label}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ gap: 10 }}>
                  {me.badges.map((b) => <BadgeCard key={b.key} b={b} tiers={d.tiers} />)}
                </View>
              </>
            ) : null}

            <SectionTitle title="Leaderboard" />
            <Text style={styles.meta}>{rows.length} teacher{rows.length === 1 ? '' : 's'}{d.subject ? ` teaching ${d.subject}` : ' on Eschool'}</Text>
            <View style={styles.search}>
              <Icon name="search" size={18} color={palette.inkMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search teachers" placeholderTextColor={palette.inkFaint} style={styles.searchInput} accessibilityLabel="Search teachers" />
            </View>
            <Chips label="Subject" options={[['', 'All subjects'], ...d.subjects.map((s) => [s, s] as [string, string])]} value={subject}
              onChange={(v) => { setSubject(v); void load(v); }} />
            <Chips label="Sort by" options={SORTS.map((s) => [s[0], s[1]] as [string, string])} value={sort} onChange={setSort} />
            <Surface>
              {rows.length ? rows.map((t, i) => <BoardRow key={t.id} t={t} sort={sort} first={i === 0} />) : <Text style={[styles.meta, { padding: 16 }]}>No teachers match.</Text>}
            </Surface>

            <SectionTitle title="How ranking works" />
            <Text style={styles.meta}>The same rules for every teacher.</Text>
            <View style={{ gap: 10, marginTop: 10 }}>
              {([
                ['star', 'Quality (60%)', "The teacher's star rating: profile reviews, live class ratings and private lesson ratings averaged together, 5 stars = 10. Every teacher starts at 0 and earns it."],
                ['calendar', 'Reliability (20%)', 'How many booked lessons were really held, proved by the Eschool call. Missed lessons lower it. It starts at 0 until the first lesson is booked.'],
                ['clock', 'Experience (20%)', 'Time teaching on Eschool (full marks at 3 years) and lessons taught (full marks at 50). Ties are broken by lessons, then reviews.'],
              ] as const).map(([icon, t, x]) => (
                <Surface key={t} style={{ padding: 14, gap: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <Icon name={icon} size={17} color={palette.blue} />
                    <Text style={styles.title}>{t}</Text>
                  </View>
                  <Text style={styles.body}>{x}</Text>
                </Surface>
              ))}
            </View>
          </Animated.View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Hero({ d, me }: { d: Data; me: Me | null }) {
  const r = 50;
  const c = 2 * Math.PI * r;
  const score = me?.score ?? 0;
  const title = !me ? 'You are not ranked yet' : me.rank === 1 ? 'You are the top teacher on Eschool' : `You are #${me.rank} of ${d.total} teachers`;
  const sub = !me ? 'Teachers are ranked by the Eschool score. Badges are earned from real teaching on Eschool and get harder at every tier.'
    : me.top_percent && me.top_percent <= 50 && me.rank > 1 && d.total >= 10 ? `That puts you in the top ${me.top_percent}% of teachers. Teach more lessons, keep them on time and earn good reviews to climb.`
    : me.rank > 1 ? 'Teach more lessons, keep them on time and earn good reviews to climb.' : 'Keep teaching well to stay there. Your badges and level are below.';
  return (
    <Surface style={styles.hero}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <View style={styles.ring}>
          <Svg width={116} height={116} style={StyleSheet.absoluteFill}>
            <Circle cx={58} cy={58} r={r} stroke={palette.line} strokeWidth={9} fill="none" />
            <Circle cx={58} cy={58} r={r} stroke={palette.blue} strokeWidth={9} fill="none" strokeLinecap="round"
              strokeDasharray={`${(c * Math.min(10, score)) / 10} ${c}`} transform="rotate(-90 58 58)" />
          </Svg>
          <Text style={styles.ringNum}>{me ? score.toFixed(1) : '–'}</Text>
          <Text style={styles.meta}>out of 10</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={styles.eyebrow}>TEACHER RANKINGS</Text>
          <Text style={styles.heroTitle} accessibilityRole="header">{title}</Text>
          {me ? (
            <View style={styles.levelChip}>
              <Icon name="crown" size={13} color="#9A6A10" />
              <Text style={styles.levelChipText}>{me.level.name}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <Text style={[styles.body, { marginTop: 12 }]}>{sub}</Text>
      {me ? (
        <View style={styles.stats}>
          {([[`#${me.rank}`, 'Your rank'], [num(d.total), 'Teachers ranked'], [`${me.badge_count} / ${me.badges.length}`, 'Badges earned'], [String(me.level.points), 'Badge points']] as const).map(([v, l]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statNum}>{v}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Surface>
  );
}

function Levels({ d, me }: { d: Data; me: Me }) {
  const at = me.level.index;
  const nx = me.level.next;
  const need: string[] = [];
  if (nx && me.level.points < nx.points) need.push(`${nx.points - me.level.points} more badge points`);
  if (nx && me.score < nx.score) need.push(`an Eschool score of ${nx.score}`);
  return (
    <>
      <SectionTitle title="Your level" />
      <Surface style={{ padding: 16, gap: 10 }}>
        <Text style={styles.body}>{nx ? `Next: ${nx.name}. You need ${need.join(' and ') || 'to keep it up'}.` : 'You have reached the highest level on Eschool.'}</Text>
        <Bar value={nx ? nx.percent : 100} height={8} />
        {d.levels.map((l, i) => (
          <View key={l.name} style={[styles.lv, i === at && styles.lvNow]}>
            <View style={[styles.lvNum, i < at && { backgroundColor: palette.teal }, i === at && { backgroundColor: palette.blue }]}>
              {i < at ? <Icon name="check" size={13} color="#fff" stroke={2.6} /> : <Text style={[styles.lvNumText, i === at && { color: fgc('#fff') }]}>{i + 1}</Text>}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title}>{l.name}</Text>
              <Text style={styles.meta}>{l.points ? `${l.points} badge points` : 'Where everyone starts'}{l.score ? ` · Eschool score ${l.score}+` : ''}</Text>
            </View>
            <Text style={styles.lvTag}>{i === at ? 'You are here' : i < at ? 'Reached' : ''}</Text>
          </View>
        ))}
      </Surface>
    </>
  );
}

function ScoreParts({ me }: { me: Me }) {
  const NAMES: [string, string, string][] = [['quality', 'Quality', '60%'], ['reliability', 'Reliability', '20%'], ['experience', 'Experience', '20%']];
  return (
    <>
      <SectionTitle title="How your score is made" />
      <Surface style={{ padding: 16, gap: 12 }}>
        <Text style={styles.meta}>Out of 10 in each part. The parts are weighted to make your score.</Text>
        {NAMES.filter(([k]) => me.score_parts?.[k] != null).map(([k, n, w]) => (
          <View key={k} style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>{n} <Text style={styles.meta}>· {w}</Text></Text>
              <Text style={styles.title}>{Number(me.score_parts[k]).toFixed(1)} / 10</Text>
            </View>
            <Bar value={Math.min(100, me.score_parts[k] * 10)} />
          </View>
        ))}
        {(me.score_reasons || []).map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Icon name="bulb" size={15} color={palette.inkMuted} />
            <Text style={[styles.meta, { flex: 1 }]}>{r}</Text>
          </View>
        ))}
      </Surface>
    </>
  );
}

function Chips({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginBottom: 10 }} contentContainerStyle={{ paddingHorizontal: 24, gap: 6 }} accessibilityLabel={label}>
      {options.map(([v, l]) => (
        <Pressable key={v || 'all'} onPress={() => { tap('select'); onChange(v); }} accessibilityRole="button" accessibilityState={{ selected: value === v }} style={[styles.chip, value === v && styles.chipOn]}>
          <Text style={[styles.chipText, value === v && { color: palette.blue }]}>{l}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function BoardRow({ t, sort, first }: { t: Row; sort: string; first: boolean }) {
  const extra = sort === 'learners' ? `${num(t.learners)} learners` : sort === 'lessons' ? `${num(t.lessons)} lessons` : sort === 'parent_reviews' ? `${num(t.parent_reviews)} parent reviews${t.parent_avg ? ` (${t.parent_avg} ★)` : ''}`
    : sort === 'years' ? t.time_on || '–' : sort === 'badges' ? `${t.badge_count} badges` : `${num(t.lessons)} lessons · ${num(t.learners)} learners`;
  return (
    <View style={[styles.boardRow, !first && styles.divider, t.is_me && { backgroundColor: palette.blueSoft }]} testID={t.is_me ? 'board-me' : undefined}>
      <Text style={[styles.rank, t.rank <= 3 && { color: ['#D4A017', '#8A94A6', '#B8733A'][t.rank - 1] }]}>{t.rank}</Text>
      <Avatar url={t.avatar_url} initials={t.initials} id={t.id} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title} numberOfLines={1}>{t.name}{t.is_me ? '  · You' : ''}{t.legend_count ? `  ♛ ${t.legend_count}` : ''}</Text>
        <Text style={styles.meta} numberOfLines={1}>{t.level.name} · {extra}</Text>
        {(t.top_badges || []).length ? (
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
            {(t.top_badges || []).map((b) => (
              <View key={b.name} style={[styles.mini, { backgroundColor: `${b.color}22` }]} accessibilityLabel={`${b.name} · ${b.label}`}>
                <Icon name={fromFa(b.icon)} size={11} color={b.color} />
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <Text style={styles.score}>{Number(t.score).toFixed(1)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  hero: { padding: 18, marginTop: 8 },
  ring: { width: 116, height: 116, alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontFamily: font.textHeavy, fontSize: 28, color: palette.ink, lineHeight: 32 },
  eyebrow: { fontFamily: font.textHeavy, fontSize: 11, letterSpacing: 1, color: palette.blue },
  heroTitle: { fontFamily: font.display, fontSize: 21, lineHeight: 26, color: palette.ink },
  levelChip: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, backgroundColor: palette.butter, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, marginTop: 4 },
  levelChipText: { fontFamily: font.textBold, fontSize: 12.5, color: '#9A6A10' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  stat: { width: '47%', flexGrow: 1, backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  statNum: { fontFamily: font.textHeavy, fontSize: 19, color: palette.ink },
  statLabel: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted },
  title: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21, marginBottom: 10 },
  countLine: { fontFamily: font.textBold, fontSize: 13.5, color: '#9A6A10', marginBottom: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lv: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12 },
  lvNow: { backgroundColor: palette.blueSoft },
  lvNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  lvNumText: { fontFamily: font.textHeavy, fontSize: 13, color: palette.inkSoft },
  lvTag: { fontFamily: font.textBold, fontSize: 12, color: palette.blue },
  tierKey: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 10 },
  tierKeyItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong, marginVertical: 10 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  chip: { height: 34, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blueSoft, borderColor: palette.blueSoft },
  chipText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  rank: { width: 26, textAlign: 'center', fontFamily: font.textHeavy, fontSize: 15, color: palette.inkMuted },
  mini: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  score: { fontFamily: font.textHeavy, fontSize: 16, color: palette.ink },
});
