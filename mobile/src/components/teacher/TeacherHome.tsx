import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polygon, Polyline } from 'react-native-svg';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { useEntrance } from '@/components/auth/useEntrance';
import { Wordmark } from '@/components/brand/Logo';
import { MenuButton } from '@/components/shell/MenuDrawer';
import { Tag } from '@/components/kit';
import { Avatar, Bar, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { useToast } from '@/components/settings/kit';
import { TeacherForms, type Form } from '@/components/teacher/sheets';
import { font, isDark, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { addDays, mondayOf } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import {
  ago, allEvents, dayKey, dt, evColor, evTitle, fmt, hm, isOn, loadDashboard, money, plural, scoreWord, trend, until,
  type Dashboard, type Ev, type Todo,
} from '@/lib/teacher';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

const go = (to: string) => {
  tap('light');
  if (['/', '/requests', '/progress', '/messages', '/menu'].includes(to.split('?')[0])) router.navigate(to as never);
  else router.push(to as never);
};
const page = (key: string) => pageByKey(key)?.to ?? '/';

/** The teacher's home: the old teacher dashboard's sections in its order, from the same data (/api/teacher/dashboard). */
export function TeacherHome() {
  const insets = useSafeAreaInsets();
  const { api, user } = useSession();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [unreadNotes, setUnreadNotes] = useState(0);
  const [form, setForm] = useState<Form | null>(null);
  const [now, setNow] = useState(0);
  const toast = useToast();
  const first = useRef(true);

  const load = useCallback(
    () =>
      Promise.all([loadDashboard(api), api.old<{ read: boolean }[]>('/api/notifications').catch(() => [])])
        .then(([dash, notes]) => {
          setD(dash);
          setNow(Date.now());
          setUnreadNotes(Array.isArray(notes) ? notes.filter((n) => !n.read).length : 0);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? `Couldn't load your dashboard: ${e.message}` : 'Couldn’t load your dashboard. Pull down to try again.')),
    [api],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void load();
    }, [load]),
  );
  // keep it current, as the old page did every minute (not while a form is open)
  useEffect(() => {
    if (form) return;
    const t = setInterval(() => void load(), 60000);
    return () => clearInterval(t);
  }, [form, load]);

  const hero = useEntrance(0);
  const sheet = useEntrance(1, 24);
  const name = user?.firstname || '';
  const unread = d?.kpis.unread.value ?? 0;

  return (
    <View style={styles.screen}>
      <StatusBar style={statusBar} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={palette.blue}
            progressViewOffset={insets.top}
          />
        }
      >
        <Animated.View style={[styles.hero, { paddingTop: insets.top + 12 }, hero]}>
          <View style={styles.topRow}>
            <MenuButton bare />
            <Wordmark size={22} color={palette.ink} style={{ marginLeft: 2, flex: 1 }} />
            <Pressable
              onPress={() => go('/notifications')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={unreadNotes ? `Notifications, ${unreadNotes} unread` : 'Notifications'}
              style={({ pressed }) => [styles.bell, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="bell" size={22} color={palette.ink} />
              {unreadNotes ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadNotes > 9 ? '9+' : unreadNotes}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => go('/menu')} hitSlop={6} accessibilityRole="button" accessibilityLabel="Your account and menu" style={({ pressed }) => pressed && { opacity: 0.8 }}>
              <Avatar url={user?.id ? `/teacher-dp/${user.id}.svg` : null} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={36} />
            </Pressable>
          </View>
          <Text style={styles.hello} accessibilityRole="header" numberOfLines={2}>
            Hello{name ? `, ${name}` : ''}
          </Text>
          <Text style={styles.lead}>{d ? summary(d, now) : error ? '' : 'Loading your day…'}</Text>
          {d ? <NextUp d={d} now={now} /> : null}
          <View style={styles.quickRow}>
            <QuickBtn icon="video" label="Create live" onPress={() => go(page('teacher-live'))} />
            <QuickBtn icon="calendar" label="Schedule" onPress={() => go(page('teacher-schedule'))} />
            <QuickBtn icon="message" label="Messages" count={unread} onPress={() => go('/messages')} />
          </View>
        </Animated.View>

        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 32 }, sheet]}>
          {!d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.errorText}>{error}</Text>
              <PillButton label="Try again" tone="soft" onPress={() => void load()} />
            </View>
          ) : null}
          {d ? (
            <>
              <Kpis d={d} />
              <Week d={d} now={now} />
              <ToDo d={d} setD={setD} onForm={setForm} onError={(m) => toast.show(m, true)} />
              <Score d={d} />
              <Learners d={d} onForm={setForm} />
              <Feed d={d} />
              <Earnings d={d} />
              <Ratings d={d} />
            </>
          ) : null}
        </Animated.View>
      </ScrollView>
      <TeacherForms
        form={form}
        profile={d?.tutoring.profile}
        onClose={() => setForm(null)}
        onDone={(msg) => {
          setForm(null);
          toast.show(msg);
          void load();
        }}
      />
      {toast.element}
    </View>
  );
}

/** The old header line: what's left today, or the next thing booked. */
function summary(d: Dashboard, now: number): string {
  const ends = (x: Ev) => (dt(x.start)?.getTime() ?? 0) + x.minutes * 60000;
  const left = d.todays.filter((x) => ends(x) > now && isOn(x));
  const next = (d.upcoming || []).find((x) => ends(x) > now && isOn(x));
  const what = (x: Ev) => (x.type === 'live' ? `the live class "${x.title}"` : x.type === 'lesson' ? `${x.subject} with ${x.student}` : x.title);
  if (left.length) return `${plural(left.length, 'thing')} left today. Next: ${what(left[0])} at ${hm(left[0].start)}.`;
  if (next) return `Nothing left today. Your next one is ${what(next)} on ${fmt(next.start, { weekday: 'long', day: 'numeric', month: 'short' })} at ${hm(next.start)}.`;
  return 'Nothing is booked yet.';
}

function QuickBtn({ icon, label, count, onPress }: { icon: IconName; label: string; count?: number; onPress: () => void }) {
  return (
    <Tap scaleTo={0.97}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} unread` : label}
      style={styles.quick}
    >
      <View style={styles.quickIcon}>
        <Icon name={icon} size={20} color={palette.blueDeep} />
        {count ? (
          <View style={styles.count}>
            <Text style={styles.countText}>{count > 9 ? '9+' : count}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.quickText} numberOfLines={1}>{label}</Text>
    </Tap>
  );
}

/** The navy "Next up" card: the next live class or lesson, with the way into it. Lessons only happen in Eschool calls. */
function NextUp({ d, now }: { d: Dashboard; now: number }) {
  const next = (d.upcoming || []).find((x) => (dt(x.start)?.getTime() ?? 0) + x.minutes * 60000 > now && isOn(x));
  if (!next) return null;
  const started = (dt(next.start)?.getTime() ?? 0) <= now;
  const kind = next.type === 'live' ? 'Live class' : next.type === 'lesson' ? 'Private lesson' : 'Class';
  const today = dayKey(next.start) === d.today;
  return (
    <View style={styles.nextCard} testID="next-up">
      <Text style={styles.nextKicker}>Next up · {started ? 'now' : until(next.start)}</Text>
      <Text style={styles.nextTitle} numberOfLines={2}>
        {next.type === 'lesson' ? `${next.subject} with ${next.student}` : next.title}
      </Text>
      <Text style={styles.nextMeta}>
        {kind} · {today ? '' : `${fmt(next.start, { weekday: 'short', day: 'numeric', month: 'short' })}, `}{hm(next.start)} · {next.minutes} min
      </Text>
      {next.type === 'live' || next.type === 'lesson' ? (
        <Tap scaleTo={0.97} onPress={() => go(next.type === 'live' ? page('teacher-live') : '/requests?tab=lessons')} accessibilityRole="button" style={styles.nextBtn}>
          <Text style={styles.nextBtnText}>{next.type === 'live' ? 'Open studio' : 'See the lesson'}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- number cards

function Spark({ values, color }: { values: number[]; color: string }) {
  const v = values.length ? values : [0, 0];
  const max = Math.max(...v);
  const n = Math.max(1, v.length - 1);
  const pts = v.map((y, i) => `${((i / n) * 100).toFixed(1)},${(max ? 27 - (y / max) * 22 : 24).toFixed(1)}`).join(' ');
  return (
    <Svg width="100%" height={26} viewBox="0 0 100 30" preserveAspectRatio="none">
      <Polygon points={`0,30 ${pts} 100,30`} fill={color} opacity={0.1} />
      <Polyline points={pts} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

function Kpis({ d }: { d: Dashboard }) {
  const k = d.kpis;
  const c = d.chart;
  const lastMonth = (d.months || []).slice(-2)[0];
  const earn = (d.months || []).length > 1 ? trend(k.earned.month, lastMonth?.amount ?? 0) : null;
  const les = trend(k.lessons.month, k.lessons.last);
  const sc = d.score?.score;
  const cards: { key: string; icon: IconName; color: string; bg: string; label: string; value: string; sub: { text: string; tone?: 'up' | 'down' }[]; spark: number[]; to?: string }[] = [
    { key: 'earn', icon: 'coins', color: fgc('#16a34a'), bg: palette.mint, label: 'Earned this month', value: money(k.earned.month), sub: earn ? [earn] : [], spark: c.earnings, to: page('teacher-settings') },
    { key: 'les', icon: 'users', color: fgc('#0ea5e9'), bg: palette.sky, label: 'Lessons this month', value: String(k.lessons.month), sub: [les], spark: c.lessons },
    {
      key: 'lrn', icon: 'user', color: fgc('#8b5cf6'), bg: palette.lilac, label: 'Active learners', value: String(k.learners.value),
      sub: [
        k.to_book.value ? { text: `${plural(k.to_book.value, 'lesson')} to book`, tone: 'down' as const } : { text: 'All lessons booked' },
        ...(k.learners.requests ? [{ text: plural(k.learners.requests, 'new request') }] : []),
      ],
      spark: c.requests, to: '/requests',
    },
    {
      key: 'sc', icon: 'star', color: fgc('#f59e0b'), bg: palette.butter, label: 'Eschool score', value: sc != null ? `${sc} / 10` : '–',
      sub: [{ text: `★ ${Number(k.rating.value || 0).toFixed(1)} / 5 · ${k.rating.count ? plural(k.rating.count, 'rating') : 'no ratings yet'}` },
        ...(k.rating.new7 ? [{ text: `${k.rating.new7} new this week`, tone: 'up' as const }] : [])],
      spark: c.days.map((day) => (d.ratings.latest || []).filter((r) => dayKey(r.at) === day).length),
    },
  ];
  return (
    <View style={styles.kpis}>
      {cards.map((x) => (
        <Pressable
          key={x.key}
          testID={`kpi-${x.key}`}
          disabled={!x.to}
          onPress={() => x.to && go(x.to)}
          accessibilityRole={x.to ? 'button' : 'summary'}
          style={({ pressed }) => [styles.kpi, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.kpiHead}>
            <Text style={styles.kpiLabel} numberOfLines={2}>{x.label}</Text>
          </View>
          <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
          {x.sub.map((s, i) => (
            <Text key={i} style={[styles.kpiSub, s.tone === 'up' && { color: fgc('#14713A') }, s.tone === 'down' && { color: isDark ? '#F9B233' : '#7A4B00' }]} numberOfLines={2}>{s.text}</Text>
          ))}
          <View style={{ marginTop: 'auto', paddingTop: 6 }}>
            <Spark values={x.spark} color={palette.blue} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- your week

const LEGEND: { label: string; color: string }[] = [
  { label: 'Private lesson', color: '#0F766E' },
  { label: 'Live class', color: '#B3261E' },
  { label: 'Done', color: '#14713A' },
  { label: 'Missed or being checked', color: '#B45309' },
];

function Week({ d }: { d: Dashboard; now: number }) {
  const [off, setOff] = useState(0);
  const [pick, setPick] = useState(d.today);
  const ev = allEvents(d);
  const mon = addDays(mondayOf(d.today), off * 7);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
  const short = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const label = off === 0 ? 'This week' : off === 1 ? 'Next week' : off === -1 ? 'Last week' : `${short(days[0])} – ${short(days[6])}`;
  const sel = days.includes(pick) ? pick : days[0];
  const items = ev.filter((x) => dayKey(x.start) === sel);
  const move = (n: number) => {
    setOff(n);
    const m = addDays(mondayOf(d.today), n * 7);
    setPick(n === 0 ? d.today : m);
  };
  return (
    <>
      <SectionTitle title="Your week" action="Full schedule" onAction={() => go(page('teacher-schedule'))} />
      <Surface style={{ padding: 16 }}>
        <View style={styles.weekNav}>
          <NavBtn icon="chevronLeft" label="Previous week" disabled={off <= -4} onPress={() => move(off - 1)} />
          <Text style={styles.weekLabel}>{label}</Text>
          <NavBtn icon="chevronRight" label="Next week" disabled={off >= 8} onPress={() => move(off + 1)} />
        </View>
        <View style={styles.strip}>
          {days.map((k) => {
            const its = ev.filter((x) => dayKey(x.start) === k);
            const isToday = k === d.today;
            const on = k === sel;
            return (
              <Pressable
                key={k}
                onPress={() => {
                  tap('select');
                  setPick(k);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${plural(its.length, 'thing')}`}
                style={[styles.stripDay, on && styles.stripOn, isToday && !on && { borderColor: palette.blue }]}
              >
                <Text style={[styles.dayName, on && { color: '#FFFFFF' }]}>{new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'narrow', timeZone: 'UTC' })}</Text>
                <Text style={[styles.dayNum, on && { color: '#FFFFFF' }]}>{Number(k.slice(8))}</Text>
                <View style={styles.chips}>
                  {its.slice(0, 3).map((x) => (
                    <View key={x.type + x.id} style={[styles.chipDot, { backgroundColor: evColor(x) }, on && { borderColor: '#FFFFFF', borderWidth: 1 }]} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={{ gap: 8, marginTop: 16 }}>
          {items.length ? items.map((x) => (
            <View key={x.type + x.id} style={[styles.ev, { borderLeftColor: evColor(x) }]}>
              <Text style={[styles.evTitle, x.status === 'completed' && { color: palette.inkSoft }]} numberOfLines={1}>{evTitle(x)}</Text>
              <Text style={styles.meta}>
                {hm(x.start)} · {x.minutes} min{x.status === 'completed' ? ' · Done' : x.status === 'missed' ? ' · Missed or being checked' : ''}
              </Text>
            </View>
          )) : <Text style={styles.muted}>Nothing on this day.</Text>}
        </View>
        <View style={styles.legend}>
          {LEGEND.map((l) => (
            <View key={l.label} style={styles.legendItem}>
              <View style={[styles.chipDot, { backgroundColor: l.color }]} />
              <Text style={styles.legendText}>{l.label}</Text>
            </View>
          ))}
        </View>
      </Surface>
    </>
  );
}

function NavBtn({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        tap('select');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.navBtn, disabled && { opacity: 0.35 }, pressed && { backgroundColor: palette.blueSoft }]}
    >
      <Icon name={icon} size={18} color={palette.ink} />
    </Pressable>
  );
}

// ---------------------------------------------------------------- to do

type Job = { key: string; color: string; bg: string; icon: IconName; title: string; text: string; acts: { label: string; primary?: boolean; danger?: boolean; go: () => void }[] };

function ToDo({ d, setD, onForm, onError }: { d: Dashboard; setD: (d: Dashboard) => void; onForm: (f: Form) => void; onError: (m: string) => void }) {
  const { api } = useSession();
  const [text, setText] = useState('');
  const [due, setDue] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const t = d.tutoring;
  const k = d.kpis;
  const jobs: Job[] = [];
  for (const r of t.pending)
    jobs.push({
      key: `req-${r.id}`, color: fgc('#10b981'), bg: palette.mint, icon: 'userPlus', title: `Lesson request: ${r.subject} for ${r.child.name}`,
      text: `${r.self_paid ? 'The learner is asking and will pay' : `From ${r.parent.name}`} · ${plural(r.sessions_per_week, 'lesson')} a week · ${r.mode_label}`,
      acts: [{ label: 'Accept…', primary: true, go: () => onForm({ kind: 'accept', eng: r }) }, { label: 'Decline', danger: true, go: () => onForm({ kind: 'decline', eng: r }) }],
    });
  (d.attention || []).filter((a) => a.icon === 'fa-video').forEach((a, n) =>
    jobs.push({ key: `live-${n}`, color: fgc('#ef4444'), bg: palette.rose, icon: 'video', title: a.title, text: `${a.text}${a.start ? ` · starts ${hm(a.start)}` : ''}`,
      acts: [{ label: 'Open studio', primary: true, go: () => go(page('teacher-live')) }] }));
  for (const r of t.engagements.filter((e) => e.status === 'active' && e.sessions_left > 0))
    jobs.push({ key: `book-${r.id}`, color: fgc('#0284c7'), bg: palette.sky, icon: 'calendar', title: `Book ${plural(r.sessions_left, `paid ${r.subject} lesson`)} for ${r.child.name}`,
      text: 'Already paid. Pick the dates so you can teach and get paid.', acts: [{ label: 'Book', primary: true, go: () => onForm({ kind: 'book', eng: r }) }] });
  for (const l of t.to_record || [])
    jobs.push({ key: `rec-${l.id}`, color: fgc('#d97706'), bg: palette.butter, icon: 'checkCircle', title: `Add notes: ${l.subject} with ${l.student}`,
      text: `${fmt(l.start, { weekday: 'short', day: 'numeric', month: 'short' })} · ${l.outcome_label || ''}`,
      acts: [{ label: 'Add notes', go: () => onForm({ kind: 'notes', id: l.id, title: `${l.subject} with ${l.student}` }) }] });
  if (k.unread.value)
    jobs.push({ key: 'msg', color: fgc('#4361ee'), bg: palette.blueSoft, icon: 'mail', title: plural(k.unread.value, 'unread message'),
      text: `From ${plural(k.unread.people, 'person', 'people')}`, acts: [{ label: 'Open', go: () => go('/messages') }] });

  const todos = d.todos || [];
  const change = (p: Promise<{ todos: Todo[] }>) =>
    p.then((r) => setD({ ...d, todos: r.todos })).catch((e) => onError(e instanceof Error ? e.message : 'Please try again.'));
  const add = () => {
    const v = text.trim();
    if (!v) return;
    tap('light');
    api.old<{ todos: Todo[] }>('/api/teacher/todos', { method: 'POST', body: { text: v, due } })
      .then((r) => {
        setD({ ...d, todos: r.todos });
        setText('');
        setDue(null);
        setNote(null);
      })
      .catch((e) => setNote(e instanceof Error ? e.message : 'Please try again.'));
  };
  const dueLabel = (x: Todo) => {
    if (!x.due) return null;
    const late = !x.done && x.due < d.today;
    return { text: `${late ? 'Late · ' : ''}${x.due === d.today ? 'Today' : new Date(`${x.due}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}`, late, today: x.due === d.today };
  };
  return (
    <>
      <SectionTitle title="Needs your attention" />
      <Surface>
        {jobs.length ? jobs.map((j, i) => (
          <View key={j.key} style={[styles.job, i > 0 && styles.divider]}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.icTile, { backgroundColor: j.bg }]}>
                <Icon name={j.icon} size={18} color={j.color} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.itemTitle}>{j.title}</Text>
                <Text style={styles.meta}>{j.text}</Text>
              </View>
            </View>
            <View style={styles.acts}>
              {j.acts.map((a) => (
                <PillButton key={a.label} label={a.label} tone={a.primary ? 'blue' : a.danger ? 'danger' : 'soft'} onPress={a.go} testID={`job-${j.key}-${a.label}`} />
              ))}
            </View>
          </View>
        )) : <Text style={[styles.muted, { padding: 16 }]}>You are all caught up.</Text>}
      </Surface>

      <SectionTitle
        title="My tasks"
        action={todos.some((x) => x.done) ? 'Clear finished' : undefined}
        onAction={() => change(api.old('/api/teacher/todos/0', { method: 'DELETE' }))}
      />
      <Surface>
        <View style={styles.todos}>
          <View testID="todos">
            {todos.map((x) => {
              const due = dueLabel(x);
              return (
                <View key={x.id} style={styles.todo}>
                  <Pressable
                    onPress={() => {
                      tap('select');
                      change(api.old(`/api/teacher/todos/${x.id}`, { method: 'PATCH', body: { done: !x.done } }));
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: x.done }}
                    accessibilityLabel={`Done: ${x.text}`}
                    hitSlop={6}
                    style={[styles.check, x.done && styles.checkOn]}
                  >
                    {x.done ? <Icon name="check" size={14} color="#fff" stroke={2.6} /> : null}
                  </Pressable>
                  <Text style={[styles.todoText, x.done && styles.todoDone]}>{x.text}</Text>
                  {due ? <Text style={[styles.due, due.late && styles.dueLate, due.today && styles.dueToday]}>{due.text}</Text> : null}
                  <Pressable onPress={() => change(api.old(`/api/teacher/todos/${x.id}`, { method: 'DELETE' }))} accessibilityRole="button" accessibilityLabel={`Delete: ${x.text}`} hitSlop={8}>
                    <Icon name="x" size={16} color={palette.inkFaint} />
                  </Pressable>
                </View>
              );
            })}
          </View>
          <View style={styles.addRow}>
            <TextInput
              testID="todo-text"
              value={text}
              onChangeText={setText}
              onSubmitEditing={add}
              placeholder="Add a task…"
              placeholderTextColor={palette.inkFaint}
              maxLength={160}
              returnKeyType="done"
              style={styles.input}
              accessibilityLabel="New task"
            />
            <Pressable testID="todo-add" onPress={add} accessibilityRole="button" accessibilityLabel="Add task" style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}>
              <Icon name="plus" size={20} color="#fff" />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 8 }}>
            {([[null, 'No date'], [d.today, 'Today'], [addDays(d.today, 1), 'Tomorrow'], [addDays(d.today, 7), 'Next week']] as [string | null, string][]).map(([v, l]) => (
              <Pressable key={l} onPress={() => setDue(v)} accessibilityRole="button" accessibilityState={{ selected: due === v }} style={[styles.chip, due === v && styles.chipOn]}>
                <Text style={[styles.chipText, due === v && { color: palette.blue }]}>{l}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {note ? <Text style={styles.bad}>{note}</Text> : null}
        </View>
      </Surface>
    </>
  );
}

// ---------------------------------------------------------------- Eschool score

function Score({ d }: { d: Dashboard }) {
  const sc = d.score;
  const p = sc?.score_parts || {};
  const parts: [string, number | undefined, string][] = [['Quality', p.quality, '#10b981'], ['Reliability', p.reliability, '#0ea5e9'], ['Ratings', p.ratings, '#f59e0b'], ['Experience', p.experience, '#8b5cf6']];
  return (
    <>
      <SectionTitle title="Eschool score" action="Rankings" onAction={() => go(page('teacher-rankings'))} />
      <View style={styles.scoreCard}>
        {!sc || sc.score == null ? (
          <Text style={styles.scoreText}>Your score shows once you start teaching.</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              <Text style={styles.scoreNum}>{sc.score}</Text>
              <Text style={[styles.scoreText, { marginBottom: 8 }]}>out of 10 · {scoreWord(sc.score)}</Text>
            </View>
            <Text style={styles.scoreText}>
              This is what families see on your profile.{sc.experience_label ? (/^new/i.test(sc.experience_label) ? ` ${sc.experience_label} on Eschool.` : ` On Eschool for ${sc.experience_label}.`) : ''}
            </Text>
            <View style={{ gap: 12, marginTop: 16 }}>
              {parts.filter((x) => x[1] != null).map(([n, v]) => (
                <View key={n} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.scorePart}>{n}</Text>
                    <Text style={styles.scorePart}>{Number(v).toFixed(1)}</Text>
                  </View>
                  <View style={styles.scoreTrack}>
                    <View style={[styles.scoreFill, { width: `${Math.max(2, Math.min(100, (v ?? 0) * 10))}%` }]} />
                  </View>
                </View>
              ))}
            </View>
            {(sc.score_reasons || []).length ? <Text style={[styles.scoreText, { marginTop: 12, fontSize: 12, lineHeight: 16 }]}>{sc.score_reasons!.join(' · ')}</Text> : null}
          </>
        )}
      </View>
    </>
  );
}

// ---------------------------------------------------------------- my learners

function Learners({ d, onForm }: { d: Dashboard; onForm: (f: Form) => void }) {
  const rows = d.tutoring.engagements;
  const nextFor = (id: number) => (d.upcoming || []).find((x) => x.type === 'lesson' && x.tutoring_id === id && isOn(x));
  return (
    <>
      <SectionTitle title={`My learners${rows.length ? ` · ${rows.length}` : ''}`} action="Lesson requests" onAction={() => go('/requests')} />
      <Surface>
        {!rows.length ? (
          <View style={{ padding: 16, gap: 10 }}>
            <Text style={styles.muted}>No learners yet. When a family hires you, they show up here.</Text>
            {d.tutoring.profile?.exists ? null : <PillButton label="Set up your teaching profile" tone="soft" onPress={() => go(page('teacher-settings'))} />}
          </View>
        ) : rows.map((r, i) => {
          const nx = nextFor(r.id);
          const paid = r.sessions_paid || 0;
          return (
            <View key={r.id} style={[styles.learner, i > 0 && styles.divider]}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Avatar url={r.child.avatar_url} initials={r.child.name.split(' ').map((w) => w[0]).join('').slice(0, 2)} id={r.child.id} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.itemTitle} numberOfLines={1}>{r.child.name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>{r.subject} · {r.self_paid ? 'pays for themselves' : `paid by ${r.parent.name}`}</Text>
                </View>
                {r.status === 'active' && r.sessions_left ? <PillButton label="Book" tone="blue" onPress={() => onForm({ kind: 'book', eng: r })} /> : null}
              </View>
              {r.status === 'accepted' ? (
                <View style={{ flexDirection: 'row' }}><Tag label="Waiting to pay" kind="warn" /></View>
              ) : r.status !== 'active' || !paid ? (
                <Text style={styles.meta}>{r.status === 'ended' ? 'Finished' : 'Not active'} · {plural(r.sessions_used || 0, 'lesson')} taught</Text>
              ) : (
                <View style={{ gap: 6 }}>
                  {r.sessions_left ? <View style={{ flexDirection: 'row' }}><Tag label={`${r.sessions_left} to book`} kind="info" /></View> : null}
                  <Bar value={Math.min(100, (r.sessions_used / paid) * 100)} color={palette.blue} />
                  <Text style={styles.meta}>
                    {r.sessions_used} of {paid} taught{r.sessions_left ? ` · ${r.sessions_left} to book` : ''} · Next: {nx ? `${fmt(nx.start, { weekday: 'short', day: 'numeric', month: 'short' })}, ${hm(nx.start)}` : r.sessions_left ? 'Not booked' : '—'}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </Surface>
    </>
  );
}

// ---------------------------------------------------------------- recent activity

function Feed({ d }: { d: Dashboard }) {
  const f = (d.feed || []).slice(0, 6);
  return (
    <>
      <SectionTitle title="Recent activity" />
      <Surface style={{ padding: f.length ? 6 : 16 }}>
        {f.length ? f.map((x, i) => (
          <View key={i} style={styles.act}>
            <View style={[styles.icTile, { backgroundColor: `${x.color || '#64748b'}1F` }]}>
              <Icon name={fromFa(x.icon)} size={17} color={x.color || '#64748b'} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.actText}>{x.text}</Text>
              <Text style={styles.meta}>{ago(x.at)}</Text>
            </View>
          </View>
        )) : <Text style={styles.muted}>Nothing yet. Requests, payments, lessons and reviews show here.</Text>}
      </Surface>
    </>
  );
}

// ---------------------------------------------------------------- earnings

function Earnings({ d }: { d: Dashboard }) {
  const k = d.kpis;
  const m = d.months || [];
  const max = Math.max(1, ...m.map((x) => x.amount));
  return (
    <>
      <SectionTitle title="Earnings" />
      <Surface style={{ padding: 16 }}>
        <Text style={styles.big}>{money(k.earned.month)} <Text style={styles.bigSub}>this month</Text></Text>
        <View style={styles.bars} accessible accessibilityLabel="Earnings for the last 6 months" accessibilityRole="image">
          {m.map((x, i) => (
            <View key={x.month} style={styles.barCol}>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { height: `${Math.max(2, (x.amount / max) * 100)}%` }, i === m.length - 1 && { backgroundColor: palette.blue }]} />
              </View>
              <Text style={styles.barLabel}>{new Date(`${x.month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</Text>
            </View>
          ))}
        </View>
        <View style={styles.split}>
          <Split label="All time" value={money(k.earned.total)} />
          <Split label="6-month total" value={money(m.reduce((s, x) => s + x.amount, 0))} />
          {k.pending.value ? <Split label="Being checked" value={money(k.pending.value)} /> : <Split label="This week" value={money(k.earned.this)} />}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
          <Tag label="Confirmed by Eschool" kind="good" />
          {k.pending.value ? <Tag label={`${money(k.pending.value)} being checked by Eschool`} kind="warn" /> : null}
        </View>
        <Text style={[styles.meta, { marginTop: 12 }]}>
          KES, payments Eschool confirmed. Eschool keeps 15% of each lesson and pays the rest to your M-Pesa on the 1st of each month.
        </Text>
        <Text style={[styles.itemTitle, { marginTop: 8 }]} testID="pay-day">Next pay day: 1 {nextPayMonth()}</Text>
      </Surface>
    </>
  );
}
/** Eschool pays teachers on the 1st, so the next pay day is the 1st of next month (Nairobi time). */
function nextPayMonth(): string {
  const n = new Date(Date.now() + 3 * 3600 * 1000);
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1, 12)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
}

const Split = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.splitItem}>
    <Text style={styles.meta}>{label}</Text>
    <Text style={styles.splitValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
  </View>
);

// ---------------------------------------------------------------- ratings

const Stars = ({ n }: { n: number }) => (
  <Text style={styles.stars} accessibilityLabel={`${Math.round(n || 0)} out of 5 stars`}>
    {[0, 1, 2, 3, 4].map((i) => (
      <Text key={i} style={i < Math.round(n || 0) ? null : { color: palette.line }}>★</Text>
    ))}
  </Text>
);

function Ratings({ d }: { d: Dashboard }) {
  const r = d.ratings;
  const dist = r.dist || [0, 0, 0, 0, 0];
  const most = Math.max(1, ...dist);
  return (
    <>
      <SectionTitle title="Ratings" />
      <Surface style={{ padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
          <View style={{ alignItems: 'center', width: 86 }}>
            <Text style={styles.big}>{Number(r.avg || 0).toFixed(1)}</Text>
            <Stars n={r.avg} />
            <Text style={styles.meta}>{r.count ? plural(r.count, 'rating') : 'No ratings yet'}</Text>
          </View>
          {r.count ? (
            <View style={{ flex: 1, gap: 5 }}>
              {dist.map((n, i) => (
                <View key={i} style={styles.part}>
                  <Text style={styles.distLabel}>{5 - i} ★</Text>
                  <View style={{ flex: 1 }}><Bar value={(n / most) * 100} color="#f59e0b" /></View>
                  <Text style={styles.distNum}>{n}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.body, { flex: 1 }]}>Families and learners rate you after lessons and live classes. Your ratings show here.</Text>
          )}
        </View>
        {(r.latest || []).slice(0, 2).map((v, i) => (
          <View key={i} style={styles.review}>
            <View style={styles.rowBetween}>
              <Text style={styles.itemTitle}>{v.name}</Text>
              <Stars n={v.stars} />
            </View>
            {v.comment ? <Text style={styles.body}>“{v.comment}”</Text> : null}
            <Text style={styles.meta}>{ago(v.at)}</Text>
          </View>
        ))}
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  hero: { paddingHorizontal: 24, paddingBottom: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  bell: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: 6, right: 5, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#FF5A4E',
    borderWidth: 2, borderColor: palette.surface, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontFamily: font.textHeavy, fontSize: 10, color: '#fff' },
  date: { fontFamily: font.textSemi, fontSize: 14, color: palette.inkMuted, marginTop: 22 },
  hello: { ...type.hero, marginTop: 24 },
  lead: { fontFamily: font.text, fontSize: 16, lineHeight: 24, color: palette.inkSoft, marginTop: 4 },
  nextCard: { marginTop: 24, padding: 20, borderRadius: 16, backgroundColor: isDark ? '#232B52' : '#14193B', gap: 4 },
  nextTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: '#FFFFFF' },
  nextMeta: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: '#C3CAEB' },
  nextBtn: { marginTop: 16, height: 48, borderRadius: 12, backgroundColor: '#F9B233', alignItems: 'center', justifyContent: 'center' },
  nextBtnText: { fontFamily: font.textSemi, fontSize: 16, color: '#14193B' },
  quickRow: { flexDirection: 'row', gap: 12, marginTop: 16 },
  quick: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 16, paddingHorizontal: 6, borderRadius: 16, backgroundColor: palette.surface },
  quickIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  quickText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  count: { position: 'absolute', top: -6, right: -8, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: '#C42B2B', alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: font.textHeavy, fontSize: 11, color: '#fff' },
  sheet: { flex: 1, paddingHorizontal: 24, paddingTop: 8 },
  errorBox: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  kpi: { width: '47%', flexGrow: 1, minHeight: 150, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  kpiHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kpiIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  kpiLabel: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  kpiValue: { fontFamily: font.display, fontSize: 24, lineHeight: 30, color: palette.ink, marginTop: 8 },
  kpiSub: { fontFamily: font.textSemi, fontSize: 12, lineHeight: 16, color: palette.inkMuted, marginTop: 2 },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  weekLabel: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  navBtn: { width: 36, height: 36, borderRadius: 12, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  day: { flexDirection: 'row', gap: 12, paddingVertical: 7 },
  dayHead: { width: 46, height: 46, borderRadius: 12, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  dayToday: { backgroundColor: palette.blue },
  dayName: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkSoft },
  dayNum: { fontFamily: font.display, fontSize: 16, color: palette.ink, lineHeight: 20 },
  strip: { flexDirection: 'row', gap: 4, marginTop: 8 },
  stripDay: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: palette.fill },
  stripOn: { backgroundColor: palette.blue },
  chips: { flexDirection: 'row', gap: 2, height: 10, alignItems: 'center', marginTop: 2 },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: palette.line },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: font.text, fontSize: 12, color: palette.inkSoft },
  dayEmpty: { fontFamily: font.textMedium, fontSize: 14, color: palette.inkFaint },
  ev: { borderLeftWidth: 3, paddingLeft: 10, paddingVertical: 2 },
  evTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  next: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 10, padding: 12, borderRadius: 16, backgroundColor: palette.paper },
  nextKicker: { fontFamily: font.textSemi, fontSize: 12, lineHeight: 16, color: '#F9B233' },
  nextWhen: { fontFamily: font.textBold, fontSize: 13, color: palette.blue },
  icTile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  muted: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted },
  job: { padding: 16, gap: 12 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 50 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  todos: { padding: 16 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  subHead: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.8, color: palette.inkMuted, textTransform: 'uppercase' },
  link: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  todo: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  todoText: { flex: 1, fontFamily: font.textSemi, fontSize: 15, lineHeight: 20, color: palette.ink },
  todoDone: { color: palette.inkFaint, textDecorationLine: 'line-through' },
  due: { fontFamily: font.textBold, fontSize: 12, color: palette.inkMuted, backgroundColor: palette.paper, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  dueLate: { color: palette.danger, backgroundColor: palette.dangerSoft },
  dueToday: { color: palette.blue, backgroundColor: palette.blueSoft },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  input: { flex: 1, height: 48, borderRadius: 12, paddingHorizontal: 14, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.line, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  addBtn: { width: 48, height: 48, borderRadius: 12, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  chip: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.paper, justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blueSoft },
  chipText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  bad: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.danger, marginTop: 8 },
  scoreCard: { padding: 20, borderRadius: 16, backgroundColor: isDark ? '#232B52' : '#14193B', gap: 4 },
  scoreNum: { fontFamily: font.display, fontSize: 48, lineHeight: 52, color: '#FFFFFF' },
  scoreText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: '#C3CAEB' },
  scorePart: { fontFamily: font.textSemi, fontSize: 14, color: '#FFFFFF' },
  scoreTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.14)', overflow: 'hidden' },
  scoreFill: { height: 8, borderRadius: 4, backgroundColor: '#F9B233' },
  ringNum: { fontFamily: font.textHeavy, fontSize: 22, color: palette.ink, lineHeight: 26 },
  ringSub: { fontFamily: font.textSemi, fontSize: 10.5, color: palette.inkMuted },
  part: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  partName: { width: 82, fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
  partNum: { width: 30, textAlign: 'right', fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  learner: { padding: 14, gap: 10 },
  pillWarn: { alignSelf: 'flex-start', fontFamily: font.textBold, fontSize: 12.5, color: '#9A6A10', backgroundColor: palette.butter, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  act: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10 },
  actText: { fontFamily: font.textSemi, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  big: { fontFamily: font.textHeavy, fontSize: 26, color: palette.ink },
  bigSub: { fontFamily: font.textSemi, fontSize: 14, color: palette.inkMuted },
  bars: { flexDirection: 'row', gap: 8, height: 120, marginTop: 14 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { flex: 1, width: '72%', borderRadius: 8, backgroundColor: palette.paper, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 8, backgroundColor: palette.blueSoft },
  barLabel: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  split: { flexDirection: 'row', gap: 8, marginTop: 14 },
  splitItem: { flex: 1, backgroundColor: palette.paper, borderRadius: 12, padding: 10, gap: 2 },
  splitValue: { fontFamily: font.textHeavy, fontSize: 14.5, color: palette.ink },
  stars: { fontSize: 15, color: '#f59e0b', letterSpacing: 1 },
  distLabel: { width: 30, fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkSoft },
  distNum: { width: 22, textAlign: 'right', fontFamily: font.textBold, fontSize: 12.5, color: palette.ink },
  review: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: palette.paper, gap: 4 },
});

