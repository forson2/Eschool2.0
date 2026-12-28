import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SvgUri } from 'react-native-svg';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Avatar, Bar, PillButton, SectionTitle, Surface, timeAgo } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { FormField, Pill, Sheet, ToggleRow, styles as kit, useToast } from '@/components/settings/kit';
import { BadgeCard, LegendCard, Medal, type Badge, type Legend, type Level, type Tier } from '@/components/teacher/badges';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { LESSON_MAX, LESSON_MIN, listOf, money, type Profile } from '@/lib/teacher';
import { fgc } from '@/lib/appearance';

type Tab = 'overview' | 'badges' | 'rankings' | 'reviews';
type Overview = {
  about: {
    headline: string; bio: string; subjects: string[]; levels: string[]; qualifications: string[]; experience_label: string; experience_years: number;
    accepting: boolean; has_profile: boolean; rate: number | null;
  };
  stats: { lessons_done: number; private_students: number; attendance_rate: number | null; rating_avg: number; rating_count: number };
  checklist: { key: string; label: string; done: boolean; href?: string }[];
};
type Badges = {
  badges: Badge[]; legends: Legend[]; level: Level; rank: number | null; of: number; top_percent: number | null; score: number;
  subjects: Record<string, { rank: number | null; of: number }>; tiers: Tier[]; dp: { key: string; name: string; number: number };
};
type Review = { id: number; reviewer_name: string; reviewer_role?: string; reviewer_avatar_url?: string | null; stars: number; comment: string; created_at: string; reply?: string | null; reply_at?: string | null };
type Ratings = { average: number; count: number; distribution: Record<string, number>; reviews: Review[]; can_reply: boolean };
type Ctx = { firstname: string; lastname: string; username: string; avatar_url?: string };

const GRADES = Array.from({ length: 11 }, (_, i) => `Grade ${i + 1}`);
const TABS: [Tab, string][] = [['overview', 'Overview'], ['badges', 'Badges'], ['rankings', 'Rankings'], ['reviews', 'Reviews']];
const count = (n: number) => Number(n || 0).toLocaleString();
const plural = (n: number, w: string, ws = `${w}s`) => `${count(n)} ${Number(n) === 1 ? w : ws}`;
const go = (to: string) => {
  tap('light');
  router.push(to as never);
};

/**
 * The teacher's own profile (the old /teacher-profile), as families see it: the header, and Overview (level and rank,
 * the numbers, badges, profile strength, About with editing, private lessons, latest reviews), Badges (the Teacher
 * Legends and every badge), Rankings (overall and by subject) and Reviews (with an answer to each).
 */
export default function TeacherProfile({ tab: asTab }: { tab?: boolean } = {}) {
  const { api, user } = useSession();
  const params = useLocalSearchParams<{ tab?: string }>();
  const uid = user?.id ?? 0;
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t[0] === params.tab)?.[0]) ?? 'overview');
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [bd, setBd] = useState<Badges | null>(null);
  const [rt, setRt] = useState<Ratings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () =>
      Promise.all([
        api.page<Ctx>('/teacher-profile'),
        api.old<Overview>(`/api/users/${uid}/teacher-overview`),
        api.old<Badges>(`/api/users/${uid}/teacher-badges`),
        api.old<Ratings>(`/api/users/${uid}/ratings`),
      ])
        .then(([c, o, b, r]) => { setCtx(c); setOv(o); setBd(b); setRt(r); setError(null); })
        .catch((e) => setError(e instanceof ApiError ? `Couldn’t load this profile: ${e.message}` : 'Couldn’t load your profile. Pull down to try again.')),
    [api, uid],
  );
  useFocusEffect(
    useCallback(() => {
      if (uid) void load();
    }, [load, uid]),
  );
  const open = (t: Tab) => {
    tap('select');
    setTab(t);
  };

  const a = ov?.about;
  const s = ov?.stats;
  const got = bd ? bd.badges.filter((b) => b.tier) : [];
  const name = ctx ? `${ctx.firstname} ${ctx.lastname}`.trim() : `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim();

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Profile" back={!asTab} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        {!ov && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load()} />
          </View>
        ) : null}
        {ov && a && s && bd && rt ? (
          <>
            {/* the header */}
            <Surface style={styles.head}>
              <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                <Avatar url={`/teacher-dp/${uid}.svg`} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={uid} size={72} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name} numberOfLines={2}>{name}</Text>
                  {ctx?.username ? <Text style={styles.meta}>@{ctx.username}</Text> : null}
                </View>
              </View>
              <View style={styles.counts}>
                <Text style={styles.countText}><Text style={styles.countNum}>{count(s.lessons_done)}</Text> lesson{s.lessons_done === 1 ? '' : 's'} taught</Text>
                <Text style={styles.countText}><Text style={styles.countNum}>{count(s.private_students)}</Text> private learner{s.private_students === 1 ? '' : 's'}</Text>
                <Text style={styles.countText}><Text style={styles.countNum}>{got.length}</Text> badge{got.length === 1 ? '' : 's'}</Text>
                <Text style={styles.countText}><Text style={styles.countNum}>{Number(s.rating_avg || 0).toFixed(1)} ★</Text> from {plural(s.rating_count, 'rating')}</Text>
              </View>
              <View style={styles.pills}>
                <Text style={[styles.pill, { backgroundColor: palette.blueSoft, color: palette.blueInk }]}>Teacher</Text>
                <Text style={[styles.pill, { backgroundColor: palette.lilac, color: fgc('#6550C4') }]}>{bd.level.name}</Text>
                {bd.rank ? <Text style={[styles.pill, { backgroundColor: palette.peach, color: fgc('#C8602D') }]}>#{bd.rank} of {bd.of} teachers</Text> : null}
                {a.has_profile && a.accepting ? <Text style={[styles.pill, { backgroundColor: palette.mint, color: fgc('#1F8A6A') }]}>Taking private learners</Text> : null}
              </View>
              <Text style={styles.body}>
                {a.headline ? <Text style={{ fontFamily: font.textBold, color: palette.ink }}>{a.headline}</Text> : null}
                {a.headline && a.bio ? '. ' : ''}
                {a.bio ? (a.bio.length > 220 ? `${a.bio.slice(0, 220).trim()}…` : a.bio) : <Text style={{ fontStyle: 'italic' }}>{a.headline ? ' ' : ''}No bio yet.</Text>}
              </Text>
              {a.subjects.length ? (
                <View style={styles.pills}>{a.subjects.map((x) => <Text key={x} style={styles.chipAcc}>{x}</Text>)}</View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <PillButton label="Edit profile" onPress={() => setEditing(true)} testID="edit-profile" />
                <PillButton label="Settings" tone="quiet" onPress={() => go(pageByKey('teacher-settings')?.to ?? '/')} />
              </View>
            </Surface>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
              {TABS.map(([k, l]) => {
                const n = k === 'badges' ? got.length + bd.legends.filter((g) => g.earned).length : k === 'rankings' ? (bd.rank ? `#${bd.rank}` : '') : k === 'reviews' ? s.rating_count : 0;
                return (
                  <Pressable key={k} testID={`ptab-${k}`} onPress={() => open(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[styles.tab, tab === k && styles.tabOn]}>
                    <Text style={[styles.tabText, tab === k && { color: fgc('#fff') }]}>{l}</Text>
                    {n ? <Text style={[styles.tabN, tab === k && { color: fgc('#fff') }]}>{n}</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            <Animated.View key={tab} entering={FadeIn.duration(180)}>
              {tab === 'overview' ? <OverviewTab ov={ov} bd={bd} rt={rt} onTab={open} onEdit={() => setEditing(true)} /> : null}
              {tab === 'badges' ? <BadgesTab bd={bd} uid={uid} /> : null}
              {tab === 'rankings' ? <RankTab bd={bd} /> : null}
              {tab === 'reviews' ? <ReviewsTab rt={rt} onChanged={(r) => setRt(r)} toast={toast} /> : null}
            </Animated.View>
          </>
        ) : null}
      </ScrollView>
      <EditAbout open={editing} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); toast.show('Profile saved. This is what everyone sees now.'); void load(); }} />
      {toast.element}
    </View>
  );
}

// ---------------------------------------------------------------- overview

function OverviewTab({ ov, bd, rt, onTab, onEdit }: { ov: Overview; bd: Badges; rt: Ratings; onTab: (t: Tab) => void; onEdit: () => void }) {
  const a = ov.about;
  const s = ov.stats;
  const lv = bd.level;
  const nx = lv.next;
  const got = bd.badges.filter((b) => b.tier).sort((x, y) => y.tier - x.tier);
  const rest = bd.badges.filter((b) => !b.tier).sort((x, y) => (y.next?.percent ?? 0) - (x.next?.percent ?? 0));
  const c = ov.checklist || [];
  const done = c.filter((x) => x.done).length;
  const hrefOf = (h?: string) => (h === '/teacher-live' ? pageByKey('teacher-live')?.to : h === '/teacher-settings' ? pageByKey('teacher-settings')?.to : null);
  const facts: [IconName, string, string][] = [];
  if (a.experience_label) facts.push(['briefcase', 'Teaching on Eschool', a.experience_years || a.experience_label !== 'New this month' ? a.experience_label : 'Joined this month']);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Surface style={[styles.card, { flex: 1.4 }]}>
          <Text style={styles.kicker}>LEVEL {(lv.index || 0) + 1}</Text>
          <Text style={styles.title}>{lv.name} · {plural(lv.points, 'badge point')}</Text>
          <Bar value={nx ? nx.percent : 100} />
          <Text style={styles.meta}>{nx ? `${plural(Math.max(0, nx.points - lv.points), 'more point')} to ${nx.name}${nx.score ? ` and an Eschool score of ${nx.score}` : ''}. Earn a badge or move one up a tier.` : 'The highest level on Eschool.'}</Text>
        </Surface>
        <Pressable onPress={() => onTab('rankings')} accessibilityRole="button" style={({ pressed }) => [styles.rankCard, pressed && { opacity: 0.85 }]}>
          <Text style={styles.rankBig}>{bd.rank ? `#${bd.rank}` : '–'}</Text>
          <Text style={styles.meta}>{bd.rank ? `of ${bd.of} teachers on Eschool` : 'not ranked yet'}</Text>
          <Text style={styles.metaBold}>{bd.top_percent && bd.top_percent <= 50 ? `Top ${bd.top_percent}% · ` : ''}Score {Number(bd.score).toFixed(1)} / 10</Text>
        </Pressable>
      </View>
      <View style={styles.statGrid}>
        <Stat icon="users" color="#0284c7" v={count(s.lessons_done)} l="Lessons taught" sub="proved by the Eschool call" />
        <Stat icon="calendar" color="#16a34a" v={s.attendance_rate != null ? `${s.attendance_rate}%` : '–'} l="Lessons held" sub="of booked lessons" />
        <Stat icon="star" color="#f59e0b" v={`${Number(s.rating_avg || 0).toFixed(1)} / 5`} l="Rating" sub={s.rating_count ? plural(s.rating_count, 'rating') : 'no ratings yet'} onPress={() => onTab('reviews')} />
        <Stat icon="user" color="#7c3aed" v={count(s.private_students)} l={s.private_students === 1 ? 'Private learner' : 'Private learners'} sub="learning with them now" />
      </View>

      <SectionTitle title="Badges" action="See all" onAction={() => onTab('badges')} />
      <Surface style={{ padding: 14 }}>
        <Text style={[styles.meta, { marginBottom: 10 }]}>{got.length} of {bd.badges.length} earned</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
          {[...got, ...rest].map((b) => (
            <View key={b.key} style={styles.medalItem}>
              <Medal b={b} size={48} />
              <Text style={styles.medalName} numberOfLines={2}>{b.name}</Text>
              {b.tier ? <Text style={[styles.medalTier, { color: b.tier_color || palette.ink }]}>{b.tier_label?.toUpperCase()}</Text> : (
                <View style={{ width: 56 }}><Bar value={b.next?.percent ?? 0} height={4} /></View>
              )}
            </View>
          ))}
        </ScrollView>
      </Surface>

      {c.length && done < c.length ? (
        <>
          <SectionTitle title="Profile strength" />
          <Surface style={[styles.card, { gap: 8 }]} >
            <View style={styles.rowBetween}><Text style={styles.title}>{done} of {c.length} done</Text></View>
            <Bar value={(done / c.length) * 100} color={palette.teal} height={8} />
            <Text style={styles.body}>
              Still to add:{' '}
              {c.filter((x) => !x.done).map((x, i, arr) => {
                const to = hrefOf(x.href);
                return (
                  <Text key={x.key}>
                    <Text style={styles.link} onPress={() => (to ? go(to) : onEdit())}>{x.label.toLowerCase()}</Text>
                    {i < arr.length - 1 ? ' · ' : ''}
                  </Text>
                );
              })}
            </Text>
          </Surface>
        </>
      ) : null}

      <SectionTitle title="About" action="Edit" onAction={onEdit} />
      <Surface style={[styles.card, { gap: 12 }]}>
        {!a.bio && !a.subjects.length && !a.levels.length && !a.qualifications.length && !facts.length ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.title}>Tell people about yourself</Text>
            <Text style={styles.body}>Add what you teach, the grades you teach, your experience and qualifications. Parents and learners read this before asking you for lessons.</Text>
            <View style={{ flexDirection: 'row' }}><PillButton label="Add your details" onPress={onEdit} /></View>
          </View>
        ) : (
          <>
            {a.bio ? <Text style={styles.body}>{a.bio}</Text> : <Text style={styles.meta}>Add a few sentences about how you teach. <Text style={styles.link} onPress={onEdit}>Add now</Text></Text>}
            {facts.map(([icon, t, v]) => (
              <View key={t} style={styles.fact}>
                <Icon name={icon} size={17} color={palette.blue} />
                <View><Text style={styles.metaBold}>{t}</Text><Text style={styles.meta}>{v}</Text></View>
              </View>
            ))}
            {a.subjects.length ? <Chips title="Subjects" list={a.subjects} acc /> : null}
            {a.levels.length ? <Chips title="Grades" list={a.levels} /> : null}
            {a.qualifications.length ? (
              <View style={{ gap: 4 }}>
                <Text style={styles.metaBold}>Qualifications</Text>
                {a.qualifications.map((q) => <Text key={q} style={styles.body}>• {q}</Text>)}
              </View>
            ) : null}
          </>
        )}
      </Surface>

      <SectionTitle title="Private lessons" />
      <Surface style={[styles.card, { gap: 10 }]}>
        {!a.has_profile ? (
          <Text style={styles.meta}>Set your price, lesson length and when you’re free so parents and learners can ask you for lessons. <Text style={styles.link} onPress={onEdit}>Set it up</Text></Text>
        ) : (
          <>
            {a.rate ? <Fact icon="coins" t="Price" v={`${money(a.rate)} a lesson`} /> : null}
            <Fact icon="checkCircle" t="Lessons taught" v={s.lessons_done ? `${count(s.lessons_done)}${s.attendance_rate != null ? ` · ${s.attendance_rate}% of booked lessons held` : ''}` : 'None yet'} />
            <Fact icon="user" t="Private learners now" v={count(s.private_students)} />
            <Text style={[styles.pill, a.accepting ? { backgroundColor: palette.mint, color: fgc('#1F8A6A') } : { backgroundColor: palette.butter, color: fgc('#9A6A10') }]}>
              {a.accepting ? 'Taking new private learners' : 'Not taking new private learners right now'}
            </Text>
            <Text style={styles.meta}>Lessons count as taught when the Eschool call shows they happened. Families pay through Eschool.</Text>
          </>
        )}
      </Surface>

      <SectionTitle title="Latest reviews" action="All reviews" onAction={() => onTab('reviews')} />
      <Surface style={styles.card}>
        {rt.reviews.length ? rt.reviews.slice(0, 2).map((r) => <ReviewHead key={r.id} r={r} />) : <Text style={styles.meta}>No reviews yet. Parents and learners you teach can review you here.</Text>}
      </Surface>
    </>
  );
}

const Stat = ({ icon, color, v, l, sub, onPress }: { icon: IconName; color: string; v: string; l: string; sub: string; onPress?: () => void }) => (
  <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : 'summary'} style={({ pressed }) => [styles.stat, pressed && { opacity: 0.85 }]}>
    <View style={[styles.statIcon, { backgroundColor: `${color}1A` }]}><Icon name={icon} size={16} color={color} /></View>
    <Text style={styles.statNum}>{v}</Text>
    <Text style={styles.metaBold}>{l}</Text>
    <Text style={styles.meta}>{sub}</Text>
  </Pressable>
);
const Fact = ({ icon, t, v }: { icon: IconName; t: string; v: string }) => (
  <View style={styles.fact}>
    <Icon name={icon} size={17} color={palette.blue} />
    <View style={{ flex: 1 }}><Text style={styles.metaBold}>{t}</Text><Text style={styles.meta}>{v}</Text></View>
  </View>
);
const Chips = ({ title, list, acc }: { title: string; list: string[]; acc?: boolean }) => (
  <View style={{ gap: 6 }}>
    <Text style={styles.metaBold}>{title}</Text>
    <View style={styles.pills}>{list.map((x) => <Text key={x} style={acc ? styles.chipAcc : styles.chip}>{x}</Text>)}</View>
  </View>
);

// ---------------------------------------------------------------- badges and rankings

function BadgesTab({ bd, uid }: { bd: Badges; uid: number }) {
  const got = bd.badges.filter((b) => b.tier).sort((x, y) => y.tier - x.tier);
  const rest = bd.badges.filter((b) => !b.tier).sort((x, y) => (y.next?.percent ?? 0) - (x.next?.percent ?? 0));
  const L = bd.legends || [];
  const dp = bd.dp || ({} as Badges['dp']);
  const legendPic = dp.key && dp.key !== 'educator';
  return (
    <>
      <View style={styles.vault}>
        <Text style={styles.vaultEb}>THE TEACHER LEGENDS</Text>
        <Text style={styles.vaultTitle}>Legendary badges · {L.filter((g) => g.earned).length} of {L.length}</Text>
        <Text style={styles.vaultText}>The rarest honours for teachers on Eschool. Each needs many months of real teaching.</Text>
        <View style={styles.dpBox}>
          <View style={{ width: 52, height: 52 }}>
            <SvgUri uri={legendPic ? `${API_URL}/teacher-legend/${dp.key}.svg` : `${API_URL}/teacher-dp/${uid}.svg`} width="100%" height="100%" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.dpTitle}>Your profile picture: {dp.name || 'Eschool Educator'}</Text>
            <Text style={styles.vaultText}>
              {legendPic ? 'Your newest Legend is your picture on every page of Eschool. It changes by itself when you earn another.'
                : `Every teacher starts with the Eschool Educator emblem, numbered by when they joined: you are Teacher No. ${count(dp.number || 1)}. Your first Legend replaces it by itself.`}
            </Text>
          </View>
        </View>
        <View style={{ gap: 10 }}>
          {L.map((g) => <LegendCard key={g.key} g={g} compact />)}
        </View>
        <Text style={[styles.vaultText, { marginTop: 10 }]}>See what each one needs on <Text style={{ color: fgc('#FDE68A'), fontFamily: font.textBold }} onPress={() => go(pageByKey('teacher-rankings')?.to ?? '/')}>Rankings</Text>.</Text>
      </View>
      <SectionTitle title="Badges earned" />
      <Text style={[styles.meta, { marginBottom: 10 }]}>{got.length} of {bd.badges.length}</Text>
      {got.length ? <View style={{ gap: 10 }}>{got.map((b) => <BadgeCard key={b.key} b={b} tiers={bd.tiers} />)}</View>
        : <Surface style={styles.card}><Text style={styles.meta}>No badges yet. Teach lessons, hold them as booked and get good reviews to earn them.</Text></Surface>}
      {rest.length ? (
        <>
          <SectionTitle title="Still to earn" />
          <View style={{ gap: 10 }}>{rest.map((b) => <BadgeCard key={b.key} b={b} tiers={bd.tiers} />)}</View>
          <Text style={[styles.meta, { marginTop: 12 }]}>Badges, once earned, are kept.</Text>
        </>
      ) : null}
    </>
  );
}

function RankTab({ bd }: { bd: Badges }) {
  const subj = Object.keys(bd.subjects || {}).filter((k) => bd.subjects[k].rank);
  const sc = Number(bd.score) || 0;
  return (
    <>
      <Surface style={[styles.card, { flexDirection: 'row', gap: 14, alignItems: 'center' }]}>
        <Text style={styles.rankHuge}>{bd.rank ? `#${bd.rank}` : '–'}</Text>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.title}>{bd.rank ? `Ranked ${bd.rank} of ${bd.of} teachers on Eschool` : 'Not ranked yet'}</Text>
          <Text style={styles.meta}>{bd.top_percent && bd.top_percent <= 50 ? `Top ${bd.top_percent}% · ` : ''}Eschool score <Text style={styles.metaBold}>{sc.toFixed(1)} / 10</Text></Text>
          <Bar value={Math.min(100, sc * 10)} />
        </View>
      </Surface>
      <SectionTitle title="Rank by subject" />
      <Surface style={styles.card}>
        {subj.length ? subj.map((k, i) => (
          <View key={k} style={[styles.rowBetween, { paddingVertical: 8 }, i > 0 && styles.divider]}>
            <Text style={styles.title}>{k}</Text>
            <Text style={styles.metaBold}>#{bd.subjects[k].rank} <Text style={styles.meta}>of {bd.subjects[k].of}</Text></Text>
          </View>
        )) : <Text style={styles.meta}>No subject rankings yet.</Text>}
      </Surface>
      <Text style={[styles.meta, { marginTop: 12 }]}>
        Your rank comes from your lessons, attendance and reviews. <Text style={styles.link} onPress={() => go(pageByKey('teacher-rankings')?.to ?? '/')}>See the full Rankings</Text>
      </Text>
    </>
  );
}

// ---------------------------------------------------------------- reviews

const Stars = ({ n, size = 14 }: { n: number; size?: number }) => (
  <Text style={{ fontSize: size, color: fgc('#f59e0b'), letterSpacing: 1 }} accessibilityLabel={`${Math.round(n || 0)} out of 5 stars`}>
    {[0, 1, 2, 3, 4].map((i) => <Text key={i} style={i < Math.round(n || 0) ? null : { color: palette.line }}>★</Text>)}
  </Text>
);
const ReviewHead = ({ r }: { r: Review }) => (
  <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 8 }}>
    <Avatar url={r.reviewer_avatar_url} initials={(r.reviewer_name || '?').trim().charAt(0).toUpperCase()} id={r.id} size={36} />
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <View style={styles.rowBetween}>
        <Text style={styles.title} numberOfLines={1}>{r.reviewer_name}{r.reviewer_role ? <Text style={styles.meta}>  {r.reviewer_role}</Text> : null}</Text>
        <Stars n={r.stars} />
      </View>
      <Text style={[styles.body, !r.comment && { fontStyle: 'italic', color: palette.inkMuted }]}>{r.comment || 'Rated without a comment.'}</Text>
      <Text style={styles.meta}>{r.created_at ? timeAgo(r.created_at) : ''}</Text>
    </View>
  </View>
);

function ReviewsTab({ rt, onChanged, toast }: { rt: Ratings; onChanged: (r: Ratings) => void; toast: { show: (t: string, bad?: boolean) => void } }) {
  const { api } = useSession();
  const [sort, setSort] = useState<'newest' | 'high' | 'low'>('newest');
  const [edit, setEdit] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(rt.count) || 0;
  if (!n) {
    return (
      <Surface style={[styles.card, { alignItems: 'center', gap: 8, padding: 24 }]}>
        <Icon name="star" size={26} color={palette.inkFaint} />
        <Text style={styles.title}>No reviews yet</Text>
        <Text style={[styles.meta, { textAlign: 'center' }]}>Parents and learners you teach can review you here. You can answer each review.</Text>
      </Surface>
    );
  }
  const list = [...rt.reviews];
  if (sort === 'high') list.sort((a, b) => b.stars - a.stars);
  else if (sort === 'low') list.sort((a, b) => a.stars - b.stars);
  else list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const save = async (id: number, reply: string) => {
    setBusy(true);
    try {
      const d = await api.old<{ reply: string; reply_at: string | null }>(`/api/ratings/${id}/reply`, { method: 'POST', body: { reply } });
      onChanged({ ...rt, reviews: rt.reviews.map((r) => (r.id === id ? { ...r, reply: d.reply, reply_at: d.reply_at } : r)) });
      setEdit(null);
      toast.show(reply ? 'Answer saved. Everyone who reads the review sees it.' : 'Answer removed.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Surface style={[styles.card, { flexDirection: 'row', gap: 18, alignItems: 'center' }]}>
        <View style={{ alignItems: 'center', width: 86 }}>
          <Text style={styles.rankBig}>{Number(rt.average || 0).toFixed(1)}</Text>
          <Stars n={rt.average} />
          <Text style={styles.meta}>{plural(n, 'rating')}</Text>
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          {[5, 4, 3, 2, 1].map((st) => {
            const c = Number(rt.distribution?.[st]) || 0;
            return (
              <View key={st} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.meta, { width: 28 }]}>{st} ★</Text>
                <View style={{ flex: 1 }}><Bar value={(c / n) * 100} color="#f59e0b" /></View>
                <Text style={[styles.metaBold, { width: 20, textAlign: 'right' }]}>{c}</Text>
              </View>
            );
          })}
        </View>
      </Surface>
      <View style={[styles.rowBetween, { marginTop: 16, marginBottom: 8 }]}>
        <Text style={styles.title}>{plural(rt.reviews.length, 'review')}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {([['newest', 'Newest first'], ['high', 'Highest rated'], ['low', 'Lowest rated']] as const).map(([k, l]) => (
          <Pill key={k} label={l} selected={sort === k} onPress={() => setSort(k)} />
        ))}
      </View>
      <View style={{ gap: 10 }}>
        {list.map((r) => (
          <Surface key={r.id} style={styles.card}>
            <View testID={`review-${r.id}`}>
              <ReviewHead r={r} />
              {r.reply && edit !== r.id ? (
                <View style={styles.reply}>
                  <Text style={styles.replyHead}>Your answer · {r.reply_at ? timeAgo(r.reply_at) : ''}</Text>
                  <Text style={styles.body}>{r.reply}</Text>
                </View>
              ) : null}
              {rt.can_reply ? (
                edit === r.id ? (
                  <View style={{ gap: 8, marginTop: 8 }}>
                    <TextInput
                      value={text}
                      onChangeText={setText}
                      maxLength={600}
                      multiline
                      placeholder="Thank them, or answer what they raised. Everyone who reads the review sees your answer."
                      placeholderTextColor={palette.inkFaint}
                      style={styles.replyInput}
                      accessibilityLabel={`Your answer to ${r.reviewer_name}`}
                      autoFocus
                    />
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      <PillButton label={busy ? 'Saving…' : 'Save answer'} disabled={busy} onPress={() => (text.trim() ? void save(r.id, text.trim()) : toast.show('Write your answer first.', true))} testID={`reply-save-${r.id}`} />
                      {r.reply ? <PillButton label="Remove answer" tone="danger" disabled={busy} onPress={() => void save(r.id, '')} /> : null}
                      <PillButton label="Cancel" tone="quiet" onPress={() => setEdit(null)} />
                    </View>
                  </View>
                ) : (
                  <Text style={[styles.link, { marginTop: 8 }]} onPress={() => { setEdit(r.id); setText(r.reply || ''); }} accessibilityRole="button" testID={`reply-open-${r.id}`}>
                    {r.reply ? 'Edit answer' : 'Answer'}
                  </Text>
                )
              ) : null}
            </View>
          </Surface>
        ))}
      </View>
      <Text style={[styles.meta, { marginTop: 12 }]}>You can&apos;t delete reviews, but you can answer each one. If a review is abusive, false or about someone else, send a ticket from Help &amp; Support.</Text>
    </>
  );
}

// ---------------------------------------------------------------- edit About

function EditAbout({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  return (
    <Sheet visible={open} onClose={onClose} title="Edit your profile">
      {open ? <EditBody onClose={onClose} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function EditBody({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { api } = useSession();
  const [p, setP] = useState<Profile | null>(null);
  const [all, setAll] = useState<string[]>([]);
  const [v, setV] = useState({ headline: '', bio: '', subjects: [] as string[], levels: [] as string[], rate: '', quals: '', accepting: true });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.old<{ profile?: Profile; subjects?: string[] }>('/api/tutor-profile').then((r) => {
      const q = r.profile ?? {};
      setP(q);
      setAll([...new Set([...(r.subjects ?? []), ...listOf(q.subjects)])]);
      setV({ headline: q.headline || '', bio: q.bio || '', subjects: listOf(q.subjects), levels: listOf(q.levels), rate: q.rate == null ? '' : String(q.rate), quals: listOf(q.qualifications).join('\n'), accepting: q.accepting !== 0 });
    }).catch((e) => setError(e instanceof Error ? e.message : 'Please try again.'));
  }, [api]);
  const toggle = (k: 'subjects' | 'levels', x: string) => setV((o) => ({ ...o, [k]: o[k].includes(x) ? o[k].filter((y) => y !== x) : [...o[k], x] }));
  const save = async () => {
    const rate = v.rate.trim() === '' ? null : Number(v.rate);
    if (rate != null && (rate < LESSON_MIN || rate > LESSON_MAX)) return setError(`The fee must be between KES ${LESSON_MIN} and ${LESSON_MAX.toLocaleString()}, or left empty.`);
    setBusy(true);
    setError(null);
    try {
      // the whole profile goes back, so where you're based and when you're available are kept
      await api.old('/api/tutor-profile', {
        method: 'POST',
        body: {
          headline: v.headline.trim(), bio: v.bio.trim(), subjects: v.subjects, levels: v.levels, rate, qualifications: v.quals.split('\n').map((x) => x.trim()).filter(Boolean),
          accepting: v.accepting, experience_years: p?.experience_years ?? null, location: p?.location || '', availability: p?.availability || '',
        },
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };
  if (!p) return error ? <Text style={styles.errorText}>{error}</Text> : <ActivityIndicator color={palette.blue} style={{ margin: 30 }} />;
  const grades = [...new Set([...GRADES, ...v.levels])];
  return (
    <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <FormField label="Headline" value={v.headline} onChangeText={(t) => setV({ ...v, headline: t })} max={120} placeholder="e.g. Mathematics & Physics teacher · KCSE examiner" hint="One line shown under your name." />
      <FormField label="About you" value={v.bio} onChangeText={(t) => setV({ ...v, bio: t })} max={1500} multiline placeholder="How you teach, what learners can expect, results you’re proud of." />
      <Text style={kit.fieldLabel}>Subjects you teach</Text>
      <View style={styles.pickPills}>{all.map((x) => <Pill key={x} label={x} selected={v.subjects.includes(x)} onPress={() => toggle('subjects', x)} />)}</View>
      <Text style={kit.fieldLabel}>Grades you teach</Text>
      <View style={styles.pickPills}>{grades.map((x) => <Pill key={x} label={x} selected={v.levels.includes(x)} onPress={() => toggle('levels', x)} />)}</View>
      <FormField label="Private lesson fee (KES)" value={v.rate} onChangeText={(t) => setV({ ...v, rate: t.replace(/[^\d]/g, '').slice(0, 6) })} keyboardType="number-pad" placeholder="e.g. 800" hint="Parents and learners see this before asking you for lessons." />
      <FormField label="Qualifications" value={v.quals} onChangeText={(t) => setV({ ...v, quals: t })} multiline placeholder={'One per line, e.g.\nB.Ed Mathematics, Moi University\nTSC registered'} />
      <View style={styles.toggleBox}>
        <ToggleRow title="Taking new private learners" desc="Parents and learners can ask you for lessons." value={v.accepting} onChange={(on) => setV({ ...v, accepting: on })} />
      </View>
      {error ? <Text style={[styles.errorText, styles.errBox]} accessibilityRole="alert">{error}</Text> : null}
      <View style={{ gap: 10, marginTop: 6 }}>
        <Pressable testID="about-save" onPress={() => void save()} disabled={busy} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue }, (pressed || busy) && { opacity: 0.85 }]}>
          <Text style={kit.sheetBtnText}>{busy ? 'Saving…' : 'Save'}</Text>
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" style={[kit.sheetBtn, kit.sheetBtnQuiet]}>
          <Text style={[kit.sheetBtnText, { color: palette.ink }]}>Cancel</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  errBox: { backgroundColor: palette.dangerSoft, padding: 12, borderRadius: 12, overflow: 'hidden' },
  head: { padding: 18, marginTop: 8, gap: 10 },
  name: { fontFamily: font.display, fontSize: 24, lineHeight: 29, color: palette.ink },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  countText: { fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkSoft },
  countNum: { fontFamily: font.textHeavy, color: palette.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { alignSelf: 'flex-start', fontFamily: font.textBold, fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  chip: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkSoft, backgroundColor: palette.paper, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  chipAcc: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blueInk, backgroundColor: palette.blueSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  metaBold: { fontFamily: font.textBold, fontSize: 13, lineHeight: 18, color: palette.ink },
  title: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  kicker: { fontFamily: font.textHeavy, fontSize: 11, letterSpacing: 1, color: palette.blue },
  link: { fontFamily: font.textBold, color: palette.blue },
  tabs: { gap: 8, paddingVertical: 16 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 16, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: palette.inkSoft },
  tabN: { fontFamily: font.textHeavy, fontSize: 12, color: palette.blue },
  card: { padding: 16, gap: 6 },
  rankCard: { flex: 1, padding: 14, borderRadius: 16, backgroundColor: palette.peach, gap: 2, justifyContent: 'center' },
  rankBig: { fontFamily: font.textHeavy, fontSize: 28, color: palette.ink },
  rankHuge: { fontFamily: font.textHeavy, fontSize: 40, color: palette.ink },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  stat: { width: '47%', flexGrow: 1, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 2 },
  statIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  statNum: { fontFamily: font.textHeavy, fontSize: 20, color: palette.ink },
  medalItem: { width: 76, alignItems: 'center', gap: 6 },
  medalName: { fontFamily: font.textBold, fontSize: 12, lineHeight: 15, color: palette.ink, textAlign: 'center' },
  medalTier: { fontFamily: font.textHeavy, fontSize: 10, letterSpacing: 0.6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  fact: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  vault: { padding: 18, borderRadius: 16, backgroundColor: '#1F2A44', gap: 6 },
  vaultEb: { fontFamily: font.textHeavy, fontSize: 11, letterSpacing: 1.2, color: '#FDE68A' },
  vaultTitle: { fontFamily: font.display, fontSize: 20, color: '#fff' },
  vaultText: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 19, color: 'rgba(255,255,255,0.75)' },
  dpBox: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 10 },
  dpTitle: { fontFamily: font.textBold, fontSize: 14, color: '#fff', marginBottom: 2 },
  reply: { marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: palette.paper, borderLeftWidth: 3, borderLeftColor: palette.blue, gap: 4 },
  replyHead: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blue },
  replyInput: { minHeight: 80, borderRadius: 12, padding: 12, backgroundColor: palette.paper, fontFamily: font.textMedium, fontSize: 14.5, color: palette.ink, textAlignVertical: 'top' },
  pickPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  toggleBox: { marginBottom: 12, borderRadius: 16, backgroundColor: palette.paper, overflow: 'hidden' },
});

