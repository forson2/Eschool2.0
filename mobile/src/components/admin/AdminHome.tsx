import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';

import { Chips, Head, Kpi, KpiGrid, Loading, Problem, Row, Tag, s as a } from '@/components/admin/parts';
import { tap } from '@/components/auth/Buttons';
import { useEntrance } from '@/components/auth/useEntrance';
import { Wordmark } from '@/components/brand/Logo';
import { Avatar, Bar } from '@/components/home/parts';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { Icon } from '@/components/Icon';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import {
  ROLE_WORD, ago, appPath, bytes, change, kes, num, useAdmin, type Overview, type Role,
} from '@/lib/admin';
import { timeGreeting } from '@/lib/learner';
import { ADMIN_SIDEBAR } from '@/lib/pages';
import { useSession } from '@/lib/session';

type Newest = { users: { id: number; name: string; email: string; role: Role; country: string; joined: string }[]; total_users: number };

const go = (to: string) => {
  tap('light');
  if (['/', '/people', '/library', '/messages', '/menu'].includes(to.split('?')[0])) router.navigate(to as never);
  else router.push(to as never);
};
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const SERIES: { key: 'student' | 'teacher' | 'parent'; label: string; color: string }[] = [
  { key: 'student', label: 'Learners', color: palette.blue },
  { key: 'teacher', label: 'Teachers', color: palette.teal },
  { key: 'parent', label: 'Parents', color: palette.amber },
];

/**
 * The admin's home: the old admin Overview (/admin-dashboard) in its order, from the same data
 * (/api/admin/dashboard/overview): what needs your action, people, new sign-ups, countries, courses, careers,
 * learning strategies, engagement, live classes, payments, resources, safety and support, recent admin activity,
 * the newest accounts and system health. 7, 30 or 90 days, as on the old page.
 */
export function AdminHome() {
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [series, setSeries] = useState<'student' | 'teacher' | 'parent'>('student');
  const [q, setQ] = useState('');
  const { data: d, error, load, refresh, refreshing, now } = useAdmin<Overview & { success: boolean }>(`/api/admin/dashboard/overview?days=${days}`);
  const newest = useAdmin<Newest>(`/api/admin/dashboard/users${q.trim().length >= 2 ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  const notes = useAdmin<{ read: boolean }[]>('/api/notifications');
  const unread = Array.isArray(notes.data) ? notes.data.filter((n) => !n.read).length : 0;
  const hero = useEntrance(0);
  const body = useEntrance(1, 24);
  const waiting = (d?.action ?? []).reduce((n, x) => n + (x.level === 'red' ? Number(x.n) || 0 : 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
              void newest.refresh();
              void notes.refresh();
            }}
            tintColor={palette.blue}
            progressViewOffset={insets.top}
          />
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      >
        <Animated.View style={[st.hero, { paddingTop: insets.top + 12 }, hero]}>
          <View style={st.topRow}>
            <MenuButton bare />
            <Wordmark size={22} color={palette.ink} style={{ marginLeft: 2, flex: 1 }} />
            <Pressable
              onPress={() => go('/notifications')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
              style={({ pressed }) => [st.bell, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="bell" size={22} color={palette.ink} />
              {unread ? (
                <View style={st.badge}>
                  <Text style={st.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => go('/menu')} hitSlop={6} accessibilityRole="button" accessibilityLabel="Your profile">
              <Avatar initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={36} />
            </Pressable>
          </View>
          <Text style={st.kicker}>Administrator</Text>
          <Text style={st.hello} accessibilityRole="header" numberOfLines={2}>
            {timeGreeting()}{user?.firstname ? `, ${user.firstname}` : ''}
          </Text>
          <Text style={st.lead}>
            {!d ? (error ? '' : 'Loading the overview…') : waiting ? `${num(waiting)} urgent ${waiting === 1 ? 'thing needs' : 'things need'} you today.` : 'Nothing urgent is waiting. Everything at a glance below.'}
          </Text>
          <View style={{ marginTop: 14 }}>
            <Chips
              testPrefix="days"
              value={days}
              onChange={setDays}
              items={[{ key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '90', label: '90 days' }]}
            />
          </View>
        </Animated.View>

        <Animated.View style={[{ paddingHorizontal: 24 }, body]}>
          {error ? <Problem text={error} onRetry={() => void load()} /> : null}
          {!d && !error ? <Loading /> : null}
          {d ? (
            <>
              {/* ---- needs your action */}
              <Head title="Needs your action" />
              <View style={{ gap: 8 }}>
                {d.action.map((x) => {
                  const n = Number(x.n) || 0;
                  const tone = !n ? 'ok' : x.level === 'red' ? 'red' : x.level === 'amber' ? 'amber' : 'blue';
                  return (
                    <Pressable
                      key={x.key}
                      testID={`act-${x.key}`}
                      onPress={() => go(appPath(x.href, ADMIN_SIDEBAR))}
                      accessibilityRole="button"
                      accessibilityLabel={n ? `${n} ${x.text}` : `All clear: ${x.zero}`}
                      style={({ pressed }) => [st.act, st[`act_${tone}` as const], pressed && { opacity: 0.85 }]}
                    >
                      <View style={[st.actDot, { backgroundColor: tone === 'ok' ? palette.teal : tone === 'red' ? palette.danger : tone === 'amber' ? palette.amber : palette.blue }]}>
                        {n ? <Text style={st.actN}>{n > 99 ? '99+' : n}</Text> : <Icon name="check" size={15} color="#fff" stroke={3} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={st.actText}>{n ? x.text.charAt(0).toUpperCase() + x.text.slice(1) : x.zero}</Text>
                        {n && x.key === 'payments' && x.since ? <Text style={st.actSub}>Oldest waiting {ago(x.since, now).replace(' ago', '')}</Text> : null}
                        {x.key === 'tickets' && Number(x.extra) ? <Text style={st.actSub}>{num(x.extra)} open in total</Text> : null}
                      </View>
                      <Icon name="chevronRight" size={16} color={palette.inkFaint} stroke={2.2} />
                    </Pressable>
                  );
                })}
              </View>

              {/* ---- people */}
              {d.people ? (
                <>
                  <Head title="People" />
                  <KpiGrid>
                    <Kpi label="Learners" value={num(d.people.learners)} sub={sinceText(d.people.new.student, d.people.new_before.student, days)} onPress={() => go('/people?role=student')} />
                    <Kpi label="Teachers" value={num(d.people.teachers)} sub={sinceText(d.people.new.teacher, d.people.new_before.teacher, days)} onPress={() => go('/people?role=teacher')} />
                    <Kpi label="Parents" value={num(d.people.parents)} sub={`${num(d.people.parents_linked)} linked to a child`} onPress={() => go('/people?role=parent')} />
                    <Kpi label="Admins" value={num(d.people.admins)} sub={d.people.admin_list.slice(0, 2).map((x) => `${x.name.split(' ')[0]} ${x.last ? ago(x.last, now) : 'never'}`).join(', ')} />
                    <Kpi label="Active today" value={num(d.people.active_today)} sub={`${pct(d.people.active_today, d.people.learners)}% of learners`} />
                    <Kpi label="Active 7 days" value={num(d.people.active_week)} sub={`${pct(d.people.active_week, d.people.learners)}% of learners`} />
                    <Kpi label="Countries" value={d.countries ? num(d.countries.count) : '–'} sub={d.countries ? `${d.countries.ready.length} with courses · ${d.countries.coming.length} coming` : undefined} />
                    <Kpi label="Pro learners" value={num(d.people.pro)} sub={`${pct(d.people.pro, d.people.learners)}% of learners`} />
                  </KpiGrid>
                </>
              ) : null}

              {/* ---- new sign-ups */}
              {d.signups ? (
                <>
                  <Head title="New sign-ups" right={<Text style={a.muted}>last {days} days</Text>} />
                  <View style={[a.card, { padding: 14 }]}>
                    <Chips value={series} onChange={setSeries} items={SERIES.map((x) => ({ key: x.key, label: x.label, n: (d.signups?.series[x.key] ?? []).reduce((s, v) => s + v, 0) }))} />
                    <Bars values={d.signups.series[series]} color={SERIES.find((x) => x.key === series)?.color ?? palette.blue} label={`New ${SERIES.find((x) => x.key === series)?.label.toLowerCase()}`} />
                    <View style={st.axis}>
                      <Text style={st.axisText}>{shortDay(d.signups.days[0])}</Text>
                      <Text style={st.axisText}>{shortDay(d.signups.days[d.signups.days.length - 1])}</Text>
                    </View>
                  </View>
                </>
              ) : null}

              {/* ---- people by country */}
              {d.countries?.list?.length ? (
                <>
                  <Head title="People by country" />
                  <View style={a.card}>
                    {d.countries.list.map((c, i) => (
                      <Row
                        key={c.code}
                        first={i === 0}
                        icon="globe"
                        iconBg={palette.sky}
                        title={c.name}
                        meta={`${num(c.learners)} learners · ${num(c.teachers)} teachers · ${num(c.parents)} parents`}
                        right={<Tag label={c.courses === 'ready' ? `${c.n_courses} courses` : 'Courses coming'} tone={c.courses === 'ready' ? 'green' : 'grey'} />}
                      />
                    ))}
                  </View>
                </>
              ) : null}

              {/* ---- courses */}
              {d.courses ? (
                <>
                  <Head title="Courses" />
                  <View style={[a.card, { padding: 14, gap: 12 }]}>
                    <Text style={a.muted}>
                      {num(d.courses.learners_with_courses)} learners have courses · {num(d.courses.modules_done)} modules done · {num(d.courses.not_started)} haven’t started
                    </Text>
                    {d.courses.list
                      .slice()
                      .sort((x, y) => y.started - x.started)
                      .slice(0, 6)
                      .map((c) => (
                        <View key={`${c.country}-${c.id}`} style={{ gap: 6 }}>
                          <View style={st.between}>
                            <Text style={st.itemTitle} numberOfLines={1}>{c.name}</Text>
                            <Text style={st.itemMeta}>{num(c.started)} started · {c.avg}% average</Text>
                          </View>
                          <Bar value={c.avg} />
                        </View>
                      ))}
                  </View>
                </>
              ) : null}

              {/* ---- careers and strategies */}
              {d.careers ? (
                <>
                  <Head title="Careers" />
                  <View style={a.card}>
                    <Row first icon="briefcase" iconBg={palette.mint} title={`${num(d.careers.chosen)} learners chose a dream career`} meta={`${num(d.careers.unpicked)} not yet · ${num(d.careers.changed)} changed it`} />
                    {d.careers.top.slice(0, 5).map((c) => (
                      <Row key={c.key} title={c.name} right={<Text style={st.itemMeta}>{num(c.count)}</Text>} />
                    ))}
                  </View>
                </>
              ) : null}
              {d.strategies ? (
                <>
                  <Head title="Learning strategies" />
                  <View style={a.card}>
                    <Row first icon="bulb" iconBg={palette.butter} title={`${num(d.strategies.users)} learners use strategies`} meta={`${num(d.strategies.reviews)} reviews · ${num(d.strategies.spins)} spins · ${num(d.strategies.focus_minutes)} focus minutes`} />
                    {d.strategies.list
                      .slice()
                      .sort((x, y) => y.used + y.likes - (x.used + x.likes))
                      .slice(0, 4)
                      .map((x) => (
                        <Row key={x.id} title={x.name} right={<Text style={st.itemMeta}>{num(x.used)} used · {num(x.likes)} likes</Text>} />
                      ))}
                  </View>
                </>
              ) : null}

              {/* ---- engagement, money and content */}
              <Head title="Engagement, money and content" />
              <KpiGrid>
                {d.engagement ? (
                  <>
                    <Kpi label="EP earned" value={num(d.engagement.ep)} sub={`${num(d.engagement.badges)} badges unlocked`} />
                    <Kpi label="Messages sent" value={num(d.engagement.messages)} sub={`${num(d.engagement.streaks)} learners on a streak`} />
                  </>
                ) : null}
                {d.live ? (
                  <>
                    <Kpi label="Classes held" value={num(d.live.held)} sub={`${num(d.live.upcoming)} coming up · ${d.live.live_now ? `${d.live.live_now} live now` : 'none live now'}`} onPress={() => go('/admin/live')} />
                    <Kpi label="Private lessons" value={num(d.live.tutoring_active)} sub={`active · ${num(d.live.sessions)} sessions`} />
                  </>
                ) : null}
                {d.payments ? (
                  <>
                    <Kpi
                      label="Confirmed"
                      value={kes(d.payments.confirmed, d.payments.currency)}
                      sub={`${num(d.payments.confirmed_n)} plan payments${change(d.payments.confirmed, d.payments.confirmed_before) ? ` · ${change(d.payments.confirmed, d.payments.confirmed_before)?.text}` : ''}`}
                      onPress={() => go('/admin/payments')}
                    />
                    <Kpi
                      label="Waiting to confirm"
                      value={kes(d.payments.pending, d.payments.currency)}
                      sub={`${num(d.payments.pending_n)} payments`}
                      tone={d.payments.pending_n ? 'red' : undefined}
                      onPress={() => go('/admin/payments')}
                    />
                    <Kpi label="Lessons paid" value={kes(d.payments.tutoring, d.payments.currency)} sub={`${num(d.payments.tutoring_n)} payments`} />
                    <Kpi label="Pro plans ending" value={num(d.payments.ending_7d)} sub="in the next 7 days" />
                  </>
                ) : null}
                {d.resources ? (
                  <>
                    <Kpi label="Resources" value={num(d.resources.count)} sub={bytes(d.resources.storage)} onPress={() => go('/library')} />
                    <Kpi label="New viewers" value={num(d.resources.new_viewers)} sub={d.resources.attention ? `${num(d.resources.attention)} need attention` : 'Nothing needs attention'} tone={d.resources.attention ? 'amber' : undefined} />
                  </>
                ) : null}
              </KpiGrid>

              {/* ---- safety, support and recent activity */}
              <Head title="Safety, support and recent activity" />
              {d.support ? (
                <View style={a.card}>
                  <Row first icon="headphones" iconBg={palette.rose} title={`${num(d.support.open)} open tickets`} meta={`${num(d.support.urgent)} urgent · ${num(d.support.unanswered)} not answered yet`} onPress={() => go('/admin/support')} />
                  <Row title="Average reply time" right={<Text style={st.itemMeta}>{d.support.reply_hours === null ? 'no replies yet' : `${d.support.reply_hours} h`}</Text>} />
                  <Row title="Resolved" right={<Text style={st.itemMeta}>{num(d.support.resolved)}</Text>} />
                  <Row title="Parent–child links waiting" right={<Text style={st.itemMeta}>{num(d.support.links_waiting)} of {num(d.support.links)}</Text>} />
                  <Row title="Children paused by parents" right={<Text style={st.itemMeta}>{num(d.support.paused)}</Text>} />
                  <Row title="Suspended · deactivated" right={<Text style={st.itemMeta}>{num(d.support.suspended)} · {num(d.support.deactivated)}</Text>} />
                </View>
              ) : null}

              <Head title="Recent admin activity" right={<Pressable onPress={() => go('/admin/activity')} hitSlop={8} accessibilityRole="link"><Text style={st.link}>Full log</Text></Pressable>} />
              <View style={a.card}>
                <Row first icon="userPlus" iconBg={palette.mint} title={`${num(d.activity?.joined_today ?? 0)} new accounts today`} />
                {(d.activity?.log ?? []).slice(0, 6).map((x, i) => (
                  <Row key={`${x.at}-${i}`} title={`${x.who} · ${x.what}`} meta={[x.detail, ago(x.at, now)].filter(Boolean).join(' · ')} />
                ))}
              </View>

              <Head title="Newest accounts" right={<Pressable onPress={() => go('/people')} hitSlop={8} accessibilityRole="link"><Text style={st.link}>Manage users</Text></Pressable>} />
              <View style={a.card}>
                <View style={{ padding: 12, paddingBottom: 4 }}>
                  <TextInput
                    value={q}
                    onChangeText={setQ}
                    placeholder="Search name, email or ID…"
                    placeholderTextColor={palette.inkFaint}
                    style={st.search}
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel="Search accounts"
                  />
                </View>
                {(newest.data?.users ?? []).map((u, i) => (
                  <Row
                    key={u.id}
                    first={i === 0}
                    avatar={{ name: u.name, id: u.id }}
                    title={u.name}
                    meta={`${ROLE_WORD[u.role] ?? u.role} · ${u.email} · joined ${ago(u.joined, newest.now)}`}
                    onPress={() => go(`/admin/person/${u.id}`)}
                    testID={`newest-${u.id}`}
                  />
                ))}
                {newest.data && !newest.data.users.length ? <Text style={[a.muted, { padding: 14 }]}>No one matches.</Text> : null}
              </View>

              {d.system ? (
                <>
                  <Head title="System health" />
                  <View style={a.card}>
                    <Row first icon="layers" iconBg={palette.lilac} title="Database" right={<Text style={st.itemMeta}>{d.system.db === null ? '–' : bytes(d.system.db)}</Text>} />
                    <Row title="Uploaded files" right={<Text style={st.itemMeta}>{bytes(d.system.uploads)}</Text>} />
                    <Row title="Sign-ins in 24 hours" right={<Text style={st.itemMeta}>{num(d.system.signins_ok)} ok · {num(d.system.signins_failed)} failed</Text>} />
                    <Row title="Online payments" right={<Tag label={d.system.payments_ready ? 'Ready' : 'Not set up'} tone={d.system.payments_ready ? 'green' : 'amber'} />} />
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function sinceText(now = 0, before = 0, days: string) {
  const c = change(now, before);
  return `${num(now)} new in ${days} days${c && c.text !== 'new' ? ` · ${c.text}` : ''}`;
}
const shortDay = (iso?: string) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');

/** Sign-ups per day as soft bars. */
function Bars({ values, color, label }: { values: number[]; color: string; label: string }) {
  const [w, setW] = useState(0);
  const max = Math.max(1, ...values);
  const total = values.reduce((s, v) => s + v, 0);
  const bw = w / Math.max(values.length, 1);
  return (
    <View style={{ height: 120, marginTop: 12 }} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityLabel={`${label} per day: ${total} in total`}>
      {w ? (
        <Svg width={w} height={120}>
          {values.map((v, i) => {
            const h = Math.max(v ? 4 : 2, (v / max) * 112);
            return <Rect key={i} x={i * bw + bw * 0.18} y={120 - h} width={Math.max(1, bw * 0.64)} height={h} rx={Math.min(3, bw * 0.3)} fill={v ? color : palette.line} />;
          })}
        </Svg>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  hero: { paddingHorizontal: 24, paddingBottom: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  bell: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: 6, right: 5, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#FF5A4E',
    borderWidth: 2, borderColor: palette.surface, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontFamily: font.textHeavy, fontSize: 10, color: '#fff' },
  kicker: { fontFamily: font.textSemi, fontSize: 14, color: palette.inkMuted, marginTop: 22 },
  hello: { ...type.hero, fontSize: 30, lineHeight: 36, marginTop: 2 },
  lead: { ...type.body, fontSize: 15, lineHeight: 22, marginTop: 8 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  act_ok: { backgroundColor: palette.surface, borderColor: palette.line },
  act_red: { backgroundColor: '#FFF7F6', borderColor: 'rgba(217,83,74,0.22)' },
  act_amber: { backgroundColor: '#FFFBF0', borderColor: 'rgba(242,163,58,0.3)' },
  act_blue: { backgroundColor: '#F6F8FF', borderColor: 'rgba(61,110,245,0.2)' },
  actDot: { minWidth: 32, height: 32, borderRadius: 16, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  actN: { fontFamily: font.textHeavy, fontSize: 13.5, color: '#fff' },
  actText: { fontFamily: font.textBold, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  actSub: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, marginTop: 1 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkFaint },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemTitle: { flex: 1, fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  itemMeta: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkMuted },
  link: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  search: { height: 44, borderRadius: radii.field, backgroundColor: palette.paper, paddingHorizontal: 14, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
});

