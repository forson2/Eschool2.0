import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Segmented, tint } from '@/components/courses/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa } from '@/components/Icon';
import { FormField, PageState, Pill, Sheet, styles as kit, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { ApiError } from '@eschool/shared';
import { nairobiDateKey } from '@/lib/learner';
import {
  addDays,
  blankEvent,
  eventBody,
  dayNum,
  formFrom,
  lengthText,
  loadSchedule,
  longDay,
  mondayOf,
  MONTHS,
  REPEATS,
  timeRange,
  WEEKDAYS,
  type EventForm,
  type Goal,
  type Goals,
  type Item,
  type Schedule,
} from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { Tap } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

type Tab = 'calendar' | 'goals';

/**
 * Schedule: your week (or month) with everything on it, events you add, marked days, plans, and your goals.
 * A teacher's (the old /teacher-schedule): their own event types, a subject, grade and link on an event, sharing it with
 * the learners they teach, and "Did these happen?"; teachers have no study plans or goals.
 */
export default function ScheduleScreen() {
  const { api, user } = useSession();
  const teacher = user?.role === 'teacher';
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const today = nairobiDateKey();
  const params = useLocalSearchParams<{ tab?: string; day?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'goals' ? 'goals' : 'calendar');
  const [view, setView] = useState<'week' | 'month'>('week');
  // a day tapped on the Dashboard's calendar opens here
  const [picked, setPicked] = useState(params.day && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : today);
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [plan, setPlan] = useState<number | 'all'>('all');
  const [form, setForm] = useState<{ edit: Item | null; v: EventForm } | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [markOpen, setMarkOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [goals, setGoals] = useState<Goals | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();

  // the range shown: the picked month, with a week on each side
  const monthStart = picked.slice(0, 8) + '01';
  const from = addDays(mondayOf(monthStart), -7);
  const to = addDays(monthStart, 45);

  const fetchAll = useCallback(async () => {
    const [s, g] = await Promise.all([loadSchedule(api, from, to), teacher ? null : api.old<Goals>('/api/learner/goals').catch(() => null)]);
    return { s, g };
  }, [api, from, to, teacher]);

  useEffect(() => {
    let alive = true;
    fetchAll()
      .then(({ s, g }) => {
        if (!alive) return;
        setData(s);
        if (g) setGoals(g);
        setError(null);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Your schedule could not be loaded.'));
    return () => {
      alive = false;
    };
  }, [fetchAll]);

  const reload = useCallback(async () => {
    try {
      const { s, g } = await fetchAll();
      setData(s);
      if (g) setGoals(g);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your schedule could not be loaded.');
    }
  }, [fetchAll]);

  const items = useMemo(() => (data?.items ?? []).filter((i) => plan === 'all' || i.plan_id === plan), [data, plan]);
  const byDay = useMemo(() => {
    const out: Record<string, Item[]> = {};
    for (const i of items) (out[i.day] ??= []).push(i);
    return out;
  }, [items]);
  const marksOn = (key: string) => (data?.marks ?? []).filter((m) => m.day === key || (m.yearly && m.day.slice(5) === key.slice(5)));
  const dayItems = byDay[picked] ?? [];

  const setStatus = async (it: Item, status: 'done' | 'missed' | '') => {
    try {
      await api.old(`/api/teacher/events/${it.id}/status`, { method: 'POST', body: { day: it.day, status } });
      setOpen(null);
      toast.show(status === 'done' ? 'Marked done' : status === 'missed' ? 'Marked missed' : 'Cleared');
      reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  const remove = async (it: Item) => {
    const repeating = (it.repeat ?? 'none') !== 'none';
    const a = await confirm({
      title: repeating ? `Remove "${it.title}" from ${longDay(it.day, today).toLowerCase()}?` : `Delete "${it.title}"?`,
      message: repeating ? 'Only this day is removed. The other days stay. To delete every day, edit the event and delete it there.' : 'This removes it from your schedule.',
      confirm: repeating ? 'Remove this day' : 'Delete',
      danger: true,
    });
    if (!a.ok) return;
    try {
      const r = await api.old<{ message: string }>(`/api/teacher/events/${it.id}${repeating ? `?scope=one&day=${it.day}` : ''}`, { method: 'DELETE' });
      setOpen(null);
      toast.show(r.message || 'Deleted');
      reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader
        title="Schedule"
        right={
          <Pressable
            testID="add-event"
            onPress={() => {
              tap('light');
              if (tab === 'goals') setGoalOpen(true);
              else setForm({ edit: null, v: blankEvent(picked < today ? today : picked, teacher) });
            }}
            accessibilityRole="button"
            accessibilityLabel={tab === 'goals' ? 'Set a goal' : 'Add an event'}
            style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}
          >
            <Icon name="plus" size={22} color="#fff" stroke={2.6} />
          </Pressable>
        }
      />
      {!data ? (
        <PageState loading={!error} error={error} onRetry={reload} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 + fabRoom }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={palette.blue}
              onRefresh={async () => {
                setRefreshing(true);
                await reload();
                setRefreshing(false);
              }}
            />
          }
        >
          {teacher ? null : (
            <Segmented<Tab>
              value={tab}
              onChange={setTab}
              options={[
                { value: 'calendar', label: 'Calendar' },
                { value: 'goals', label: `Goals${goals?.goals.filter((g) => g.status === 'active').length ? ` · ${goals.goals.filter((g) => g.status === 'active').length}` : ''}` },
              ]}
            />
          )}

          {tab === 'calendar' ? (
            <Animated.View entering={FadeIn.duration(200)}>
              {teacher ? <Needs items={data.items} today={today} onOpen={setOpen} onStatus={setStatus} /> : null}
              {/* study plans */}
              {teacher ? null : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, marginTop: 14 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
                <Pill label="Everything" selected={plan === 'all'} onPress={() => setPlan('all')} />
                {(data.plans ?? []).map((p) => (
                  <Pill key={p.id} label={p.name} selected={plan === p.id} onPress={() => setPlan(plan === p.id ? 'all' : p.id)} />
                ))}
                <Pressable onPress={() => setPlanOpen(true)} accessibilityRole="button" accessibilityLabel="New study plan" style={({ pressed }) => [styles.newPlan, pressed && { opacity: 0.7 }]}>
                  <Text style={styles.newPlanText}>+ Plan</Text>
                </Pressable>
              </ScrollView>}

              <Calendar
                view={view}
                setView={setView}
                picked={picked}
                setPicked={setPicked}
                today={today}
                byDay={byDay}
                marksOn={marksOn}
              />

              <View style={styles.dayHead}>
                <Text style={styles.dayTitle} accessibilityRole="header">{longDay(picked, today)}</Text>
                <Pressable onPress={() => setMarkOpen(true)} accessibilityRole="button" style={({ pressed }) => [styles.markBtn, pressed && { opacity: 0.7 }]}>
                  <Icon name="flag" size={14} color={palette.blueInk} />
                  <Text style={styles.markBtnText}>Mark this day</Text>
                </Pressable>
              </View>
              {marksOn(picked).map((m) => (
                <View key={String(m.id)} style={[styles.mark, { backgroundColor: tint(m.color, 0.12) }]}>
                  <View style={[styles.markDot, { backgroundColor: m.color }]} />
                  <Text style={styles.markText}>{m.label}{m.yearly ? ' · every year' : ''}</Text>
                  {!m.goal ? (
                    <Pressable
                      onPress={async () => {
                        try {
                          await api.old(`/api/teacher/marks/${m.id}`, { method: 'DELETE' });
                          reload();
                        } catch {
                          toast.show('That could not be removed.', true);
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove the mark ${m.label}`}
                      hitSlop={8}
                    >
                      <Icon name="x" size={15} color={palette.inkMuted} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {dayItems.length ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                  {dayItems.map((it, i) => (
                    <Animated.View key={`${it.type}-${it.id}-${it.day}`} entering={FadeInDown.delay(i * 40).springify().dampingRatio(1)}>
                      <EventCard it={it} onPress={() => setOpen(it)} />
                    </Animated.View>
                  ))}
                </View>
              ) : (
                <View style={styles.empty}>
                  <Icon name="calendar" size={26} color={palette.inkFaint} />
                  <Text style={styles.emptyText}>{picked < today ? 'Nothing was planned on this day.' : teacher ? 'Nothing planned yet. Add a class, a meeting or marking time.' : 'Nothing planned yet. Add a study session, a class or an exam.'}</Text>
                  {picked >= today ? (
                    <Pressable onPress={() => setForm({ edit: null, v: blankEvent(picked, teacher) })} accessibilityRole="button" style={styles.primarySmall}>
                      <Text style={styles.primarySmallText}>Add an event</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </Animated.View>
          ) : (
            <GoalsTab goals={goals} onAdd={() => setGoalOpen(true)} onRemoved={reload} toast={toast} confirm={confirm} />
          )}
        </ScrollView>
      )}

      {/* one event: what it is, done/missed, edit, delete */}
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.title}>
        {open ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <View style={[styles.kindTag, { backgroundColor: tint(open.color, 0.14) }]}>
                <Text style={[styles.kindTagText, { color: open.color }]}>{open.kind_label}</Text>
              </View>
              <Text style={styles.meta}>{longDay(open.day, today)} · {timeRange(open)} · {lengthText(open.minutes)}</Text>
            </View>
            {open.repeat && open.repeat !== 'none' ? <Text style={styles.meta}>Repeats {REPEATS.find((r) => r[0] === open.repeat)?.[1].toLowerCase()} until {open.repeat_until}</Text> : null}
            {open.location ? <Text style={styles.meta}>Where: {open.location}</Text> : null}
            {open.teacher ? <Text style={styles.meta}>Teacher: {open.teacher}</Text> : null}
            {teacher && (open.subject || open.grade) ? <Text style={styles.meta}>{[open.subject, open.grade].filter(Boolean).join(' · ')}</Text> : null}
            {open.link ? <Text style={[styles.meta, { color: palette.blue }]} onPress={() => /^https?:\/\//i.test(open.link ?? '') && void Linking.openURL(open.link!)} numberOfLines={1}>{open.link}</Text> : null}
            {teacher && open.type === 'event' ? (
              <Text style={styles.meta}>
                Shared with: {(open.shared_with ?? []).length ? `${open.shared_with!.map((id) => data?.learners?.find((l) => l.id === id)?.name ?? 'A former learner').join(', ')} and their parents` : 'Only you'}
              </Text>
            ) : null}
            {open.notes ? <Text style={[type.body, { fontSize: 14.5 }]}>{open.notes}</Text> : null}
            {open.type === 'event' ? (
              <>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <StatusBtn label="Done" icon="checkCircle" on={open.status === 'done'} color={palette.teal} onPress={() => setStatus(open, open.status === 'done' ? '' : 'done')} />
                  <StatusBtn label="Missed" icon="xCircle" on={open.status === 'missed'} color={palette.danger} onPress={() => setStatus(open, open.status === 'missed' ? '' : 'missed')} />
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable
                    onPress={() => {
                      const it = open;
                      setOpen(null);
                      setForm({ edit: it, v: formFrom(it) });
                    }}
                    accessibilityRole="button"
                    style={[kit.sheetBtn, kit.sheetBtnQuiet, { flex: 1 }]}
                  >
                    <Text style={[kit.sheetBtnText, { color: palette.ink }]}>Edit</Text>
                  </Pressable>
                  <Pressable onPress={() => remove(open)} accessibilityRole="button" style={[kit.sheetBtn, kit.sheetBtnQuiet, { flex: 1, borderColor: bgc('rgba(217,83,74,0.3)') }]}>
                    <Text style={[kit.sheetBtnText, { color: palette.danger }]}>{(open.repeat ?? 'none') !== 'none' ? 'Remove this day' : 'Delete'}</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <Text style={styles.meta}>{open.type === 'goal' ? 'This is study time from one of your goals. Change it on the website under Schedule → Goals.' : 'This comes from your teacher or a live class, so it can’t be changed here.'}</Text>
            )}
          </View>
        ) : null}
      </Sheet>

      <EventSheet
        state={form}
        plans={data?.plans ?? []}
        kinds={data?.kinds ?? {}}
        teacher={teacher ? { subjects: data?.subjects ?? [], learners: data?.learners ?? [] } : null}
        today={today}
        onClose={() => setForm(null)}
        onSaved={(m, day) => {
          setForm(null);
          setPicked(day);
          toast.show(m);
          reload();
        }}
        onDeleteAll={async (it) => {
          const a = await confirm({ title: `Delete "${it.title}"?`, message: 'Every day of it is removed from your schedule.', confirm: 'Delete every day', danger: true });
          if (!a.ok) return;
          try {
            await api.old(`/api/teacher/events/${it.id}`, { method: 'DELETE' });
            setForm(null);
            toast.show('Event deleted');
            reload();
          } catch (e) {
            toast.show(e instanceof Error ? e.message : 'Please try again.', true);
          }
        }}
      />
      <MarkSheet open={markOpen} day={picked} colors={data?.mark_colors ?? []} onClose={() => setMarkOpen(false)} onSaved={() => { setMarkOpen(false); toast.show('Day marked'); reload(); }} />
      <PlanSheet open={planOpen} colors={data?.plan_colors ?? []} onClose={() => setPlanOpen(false)} onSaved={() => { setPlanOpen(false); toast.show('Plan made'); reload(); }} />
      <GoalSheet open={goalOpen} goals={goals} onClose={() => setGoalOpen(false)} onSaved={(g) => { setGoals(g); setGoalOpen(false); setTab('goals'); toast.show('Goal set'); reload(); }} />
      {confirmSheet}
      {toast.element}
    </View>
  );
}

// ---------------------------------------------------------------- the calendar

function Calendar({ view, setView, picked, setPicked, today, byDay, marksOn }: {
  view: 'week' | 'month'; setView: (v: 'week' | 'month') => void; picked: string; setPicked: (d: string) => void; today: string;
  byDay: Record<string, Item[]>; marksOn: (d: string) => { color: string }[];
}) {
  const monday = mondayOf(picked);
  const first = picked.slice(0, 8) + '01';
  const [y, m] = first.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] =
    view === 'week'
      ? Array.from({ length: 7 }, (_, i) => addDays(monday, i))
      : [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const step = (n: number) => {
    tap('select');
    if (view === 'week') setPicked(addDays(picked, 7 * n));
    else {
      const d = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
      setPicked(d.slice(0, 7) === today.slice(0, 7) ? today : d);
    }
  };
  return (
    <View style={styles.cal}>
      <View style={styles.calHead}>
        <Pressable onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={view === 'week' ? 'Last week' : 'Last month'} hitSlop={8} style={styles.calNav}>
          <Icon name="chevronLeft" size={18} color={palette.ink} />
        </Pressable>
        <Text style={styles.calTitle}>{MONTHS[m - 1]} {y}</Text>
        <Pressable onPress={() => step(1)} accessibilityRole="button" accessibilityLabel={view === 'week' ? 'Next week' : 'Next month'} hitSlop={8} style={styles.calNav}>
          <Icon name="chevronRight" size={18} color={palette.ink} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {picked !== today ? (
          <Pressable onPress={() => setPicked(today)} accessibilityRole="button" style={styles.todayBtn}>
            <Text style={styles.todayText}>Today</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => {
            tap('select');
            setView(view === 'week' ? 'month' : 'week');
          }}
          accessibilityRole="button"
          accessibilityLabel={view === 'week' ? 'Show the month' : 'Show the week'}
          style={styles.todayBtn}
        >
          <Text style={styles.todayText}>{view === 'week' ? 'Month' : 'Week'}</Text>
        </Pressable>
      </View>
      <View style={styles.calRow}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={styles.calWeekday}>{d}</Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={styles.calRow}>
          {cells.slice(r * 7, r * 7 + 7).map((key, i) => {
            if (!key) return <View key={i} style={styles.calCell} />;
            const its = byDay[key] ?? [];
            const marks = marksOn(key);
            const on = key === picked;
            const isToday = key === today;
            return (
              <Pressable
                key={key}
                testID={`day-${key}`}
                onPress={() => {
                  tap('select');
                  setPicked(key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${longDay(key, today)}${its.length ? `, ${its.length} planned` : ''}${marks.length ? ', marked' : ''}`}
                style={[styles.calCell, view === 'week' && { height: 64 }]}
              >
                <View style={[styles.calDay, isToday && styles.calToday, on && styles.calPicked, marks.length && !on ? { backgroundColor: tint(marks[0].color, 0.16) } : null]}>
                  <Text style={[styles.calNum, isToday && { color: palette.blue, fontFamily: font.textBold }, on && { color: fgc('#fff') }, key < today && !on && { color: palette.inkFaint }]}>{dayNum(key)}</Text>
                </View>
                <View style={styles.dots}>
                  {its.slice(0, 3).map((it, k) => (
                    <View key={k} style={[styles.dot, { backgroundColor: it.status === 'done' ? palette.teal : it.status === 'missed' ? palette.danger : it.color }]} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** "Did these happen?": your own events of the last two weeks that are over and not marked done or missed. */
function Needs({ items, today, onOpen, onStatus }: { items: Item[]; today: string; onOpen: (it: Item) => void; onStatus: (it: Item, s: 'done' | 'missed') => void }) {
  const [now] = useState(() => Date.now());
  const list = items
    .filter((x) => x.type === 'event' && !x.status && x.day >= addDays(today, -14) && new Date(x.start).getTime() + x.minutes * 60000 <= now)
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  if (!list.length) return null;
  return (
    <View style={styles.needs} testID="needs">
      <Text style={styles.needsTitle}>Did these happen? <Text style={styles.meta}>{list.length}</Text></Text>
      {list.slice(0, 6).map((x) => (
        <View key={`${x.id}-${x.day}`} style={styles.needRow}>
          <View style={[styles.needBar, { backgroundColor: x.color }]} />
          <Pressable onPress={() => onOpen(x)} accessibilityRole="button" style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.needName} numberOfLines={1}>{x.title}</Text>
            <Text style={styles.meta}>{longDay(x.day, today)} · {x.time}</Text>
          </Pressable>
          <Pressable onPress={() => onStatus(x, 'done')} accessibilityRole="button" accessibilityLabel={`Mark ${x.title} done`} hitSlop={6} style={[styles.needBtn, { backgroundColor: palette.tealSoft }]}>
            <Icon name="check" size={16} color={palette.teal} stroke={2.4} />
          </Pressable>
          <Pressable onPress={() => onStatus(x, 'missed')} accessibilityRole="button" accessibilityLabel={`Mark ${x.title} missed`} hitSlop={6} style={[styles.needBtn, { backgroundColor: palette.dangerSoft }]}>
            <Icon name="x" size={16} color={palette.danger} stroke={2.4} />
          </Pressable>
        </View>
      ))}
      {list.length > 6 ? <Text style={styles.meta}>+ {list.length - 6} more on the calendar.</Text> : null}
    </View>
  );
}

function EventCard({ it, onPress }: { it: Item; onPress: () => void }) {
  const done = it.status === 'done';
  const missed = it.status === 'missed';
  return (
    <Tap scaleTo={0.99}
      testID="event"
      onPress={() => {
        tap('light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${it.title}, ${timeRange(it)}, ${it.kind_label}${done ? ', done' : missed ? ', missed' : ''}`}
      style={({ pressed }) => [styles.event]}
    >
      <View style={[styles.eventBar, { backgroundColor: it.color }]} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.eventTitle, done && { textDecorationLine: 'line-through', color: palette.inkMuted }]} numberOfLines={1}>{it.title}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {timeRange(it)} · {it.kind_label}{it.location ? ` · ${it.location}` : ''}{it.repeat && it.repeat !== 'none' ? ' · repeats' : ''}
        </Text>
      </View>
      {done ? <Icon name="checkCircle" size={20} color={palette.teal} /> : missed ? <Icon name="xCircle" size={20} color={palette.danger} /> : null}
    </Tap>
  );
}

function StatusBtn({ label, icon, on, color, onPress }: { label: string; icon: 'checkCircle' | 'xCircle'; on: boolean; color: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        tap(on ? 'select' : 'success');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.statusBtn, { borderColor: tint(color, 0.4) }, on && { backgroundColor: tint(color, 0.14) }]}
    >
      <Icon name={icon} size={18} color={color} />
      <Text style={[styles.statusText, { color }]}>{on ? `${label} ✓` : `Mark ${label.toLowerCase()}`}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- sheets

const MINUTES = [15, 30, 45, 60, 90, 120];
const TIMES = ['06:00', '08:00', '10:00', '14:00', '16:00', '18:00', '19:30', '21:00'];

function EventSheet({ state, plans, kinds, teacher, today, onClose, onSaved, onDeleteAll }: {
  state: { edit: Item | null; v: EventForm } | null; plans: { id: number; name: string }[]; kinds: Record<string, { label: string; color: string }>;
  teacher: { subjects: string[]; learners: { id: number; name: string }[] } | null;
  today: string; onClose: () => void; onSaved: (msg: string, day: string) => void; onDeleteAll: (it: Item) => void;
}) {
  const { api } = useSession();
  const [v, setV] = useState<EventForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [lastKey, setLastKey] = useState<string | null>(null);
  // a new form each time the sheet opens for something else
  const key = state ? `${state.edit?.id ?? 'new'}-${state.v.day}` : null;
  if (key !== lastKey) {
    setLastKey(key);
    setV(state?.v ?? null);
    setErrors({});
  }
  if (!state || !v) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const set = <K extends keyof EventForm>(k: K, val: EventForm[K]) => setV({ ...v, [k]: val });
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      if (teacher && v.link.trim() && !/^https?:\/\//i.test(v.link.trim())) {
        setErrors({ link: 'Paste a full link starting with https://' });
        return;
      }
      const body = eventBody(v, !!teacher);
      if (state.edit) await api.old(`/api/teacher/events/${state.edit.id}`, { method: 'PATCH', body });
      else await api.old('/api/teacher/events', { method: 'POST', body });
      onSaved(`${state.edit ? 'Event saved' : 'Added to your schedule'}${teacher && v.share_with.length ? '. The learners you shared it with and their parents have been told.' : ''}`, v.day);
    } catch (e) {
      const errs = e instanceof ApiError ? ((e.body as { errors?: Record<string, string> } | null)?.errors ?? {}) : {};
      setErrors(Object.keys(errs).length ? errs : { title: e instanceof Error ? e.message : 'Please try again.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible onClose={onClose} title={state.edit ? 'Edit event' : 'Add an event'}>
      <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <FormField label="What is it?" value={v.title} onChangeText={(t) => set('title', t)} placeholder="e.g. Maths revision" max={120} error={errors.title} />
        <Text style={kit.fieldLabel}>Type</Text>
        <View style={styles.pills}>
          {Object.entries(kinds).map(([k, kd]) => (
            <Pill key={k} label={kd.label} selected={v.kind === k} onPress={() => set('kind', k)} />
          ))}
        </View>
        <Text style={kit.fieldLabel}>Day</Text>
        <View style={styles.pills}>
          {[0, 1, 2, 7].map((n) => {
            const d = addDays(today, n);
            return <Pill key={n} label={longDay(d, today)} selected={v.day === d} onPress={() => set('day', d)} />;
          })}
        </View>
        <FormField label="Or type a date" value={v.day} onChangeText={(t) => set('day', t.replace(/[^\d-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" error={errors.day} />
        <Text style={kit.fieldLabel}>Starts at</Text>
        <View style={styles.pills}>
          {TIMES.map((t) => (
            <Pill key={t} label={t} selected={v.start_time === t} onPress={() => set('start_time', t)} />
          ))}
        </View>
        <FormField label="Or type a time" value={v.start_time} onChangeText={(t) => set('start_time', t.replace(/[^\d:]/g, '').slice(0, 5))} placeholder="HH:MM" keyboardType="numbers-and-punctuation" error={errors.start_time} />
        <Text style={kit.fieldLabel}>How long</Text>
        <View style={styles.pills}>
          {MINUTES.map((n) => (
            <Pill key={n} label={lengthText(n)} selected={v.minutes === n} onPress={() => set('minutes', n)} />
          ))}
        </View>
        {errors.minutes ? <Text style={kit.fieldError}>{errors.minutes}</Text> : null}
        <Text style={kit.fieldLabel}>Repeat</Text>
        <View style={styles.pills}>
          {REPEATS.map(([k, label]) => (
            <Pill key={k} label={label} selected={v.repeat === k} onPress={() => set('repeat', k)} />
          ))}
        </View>
        {v.repeat !== 'none' ? (
          <FormField label="Last day it repeats" value={v.repeat_until} onChangeText={(t) => set('repeat_until', t.replace(/[^\d-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" error={errors.repeat_until} />
        ) : null}
        <FormField label="Where (optional)" value={v.location} onChangeText={(t) => set('location', t)} placeholder={teacher ? 'e.g. Room 12, Lab 2, Staffroom' : 'e.g. Library, Room 4'} max={80} />
        {teacher ? (
          <>
            <FormField label="Online link (optional)" value={v.link} onChangeText={(t) => set('link', t)} placeholder="https://" autoCapitalize="none" keyboardType="url" max={300} error={errors.link} />
            <Text style={kit.fieldLabel}>Subject</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hPills}>
              <Pill label="None" selected={!v.subject} onPress={() => set('subject', '')} />
              {[...new Set([...teacher.subjects, ...(v.subject ? [v.subject] : [])])].map((x) => (
                <Pill key={x} label={x} selected={v.subject === x} onPress={() => set('subject', x)} />
              ))}
            </ScrollView>
            <Text style={kit.fieldLabel}>Grade</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hPills}>
              <Pill label="None" selected={!v.grade} onPress={() => set('grade', '')} />
              {Array.from({ length: 11 }, (_, i) => `Grade ${i + 1}`).map((g) => (
                <Pill key={g} label={g} selected={v.grade === g} onPress={() => set('grade', g)} />
              ))}
            </ScrollView>
            <Text style={kit.fieldLabel}>Share with learners</Text>
            {teacher.learners.length || v.share_with.length ? (
              <>
                <View style={styles.pills}>
                  {[...teacher.learners, ...v.share_with.filter((id) => !teacher.learners.some((l) => l.id === id)).map((id) => ({ id, name: 'A former learner' }))].map((l) => {
                    const on = v.share_with.includes(l.id);
                    return <Pill key={l.id} label={l.name} selected={on} onPress={() => set('share_with', on ? v.share_with.filter((x) => x !== l.id) : [...v.share_with, l.id])} />;
                  })}
                </View>
                <Text style={[type.small, { marginBottom: 14 }]}>The learners you pick and their parents get a notification and see it on their timetable: the title, time, place, link and notes. Leave all unticked to keep it to yourself.</Text>
              </>
            ) : (
              <Text style={[type.small, { marginTop: 6, marginBottom: 14 }]}>Once you teach a learner privately, you can put an event on their schedule and their parent’s timetable from here.</Text>
            )}
          </>
        ) : null}
        <FormField label="Notes (optional)" value={v.notes} onChangeText={(t) => set('notes', t)} multiline max={1000} />
        {plans.length ? (
          <>
            <Text style={kit.fieldLabel}>Study plan</Text>
            <View style={styles.pills}>
              <Pill label="None" selected={!v.plan_id} onPress={() => set('plan_id', null)} />
              {plans.map((p) => (
                <Pill key={p.id} label={p.name} selected={v.plan_id === p.id} onPress={() => set('plan_id', p.id)} />
              ))}
            </View>
          </>
        ) : null}
        <Pressable onPress={save} disabled={busy} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue, marginTop: 6 }, (pressed || busy) && { opacity: 0.85 }]}>
          <Text style={kit.sheetBtnText}>{busy ? 'Saving…' : state.edit ? 'Save changes' : 'Add to my schedule'}</Text>
        </Pressable>
        {state.edit ? (
          <Pressable onPress={() => onDeleteAll(state.edit!)} accessibilityRole="button" style={[kit.sheetBtn, { marginTop: 10 }]}>
            <Text style={[kit.sheetBtnText, { color: palette.danger }]}>Delete the event</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

function MarkSheet({ open, day, colors, onClose, onSaved }: { open: boolean; day: string; colors: string[]; onClose: () => void; onSaved: () => void }) {
  const { api } = useSession();
  const [label, setLabel] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [yearly, setYearly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet visible={open} onClose={onClose} title={`Mark ${longDay(day).toLowerCase() === 'today' ? 'today' : longDay(day)}`}>
      <FormField label="Name for the day" value={label} onChangeText={setLabel} placeholder="e.g. Sports day, Half term" max={60} error={error} />
      <Text style={kit.fieldLabel}>Colour</Text>
      <View style={[styles.pills, { gap: 12 }]}>
        {colors.map((c) => (
          <Pressable key={c} onPress={() => setColor(c)} accessibilityRole="radio" accessibilityState={{ checked: (color ?? colors[0]) === c }} accessibilityLabel={`Colour ${c}`} style={[styles.swatch, { backgroundColor: c }, (color ?? colors[0]) === c && styles.swatchOn]} />
        ))}
      </View>
      <View style={[styles.pills, { marginBottom: 16 }]}>
        <Pill label="Every year" selected={yearly} onPress={() => setYearly(!yearly)} />
      </View>
      <Pressable
        onPress={async () => {
          setError(null);
          try {
            await api.old('/api/teacher/marks', { method: 'POST', body: { day, label, color: color ?? colors[0], yearly } });
            setLabel('');
            onSaved();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Please try again.');
          }
        }}
        accessibilityRole="button"
        style={[kit.sheetBtn, { backgroundColor: palette.blue }]}
      >
        <Text style={kit.sheetBtnText}>Mark the day</Text>
      </Pressable>
    </Sheet>
  );
}

function PlanSheet({ open, colors, onClose, onSaved }: { open: boolean; colors: string[]; onClose: () => void; onSaved: () => void }) {
  const { api } = useSession();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet visible={open} onClose={onClose} title="New study plan">
      <Text style={[type.small, { marginBottom: 12 }]}>Group events and goals into a plan, like “Exam prep”, then show just that plan.</Text>
      <FormField label="Plan name" value={name} onChangeText={setName} placeholder="e.g. Exam prep" max={50} error={error} />
      <Text style={kit.fieldLabel}>Colour</Text>
      <View style={[styles.pills, { gap: 12, marginBottom: 16 }]}>
        {colors.map((c) => (
          <Pressable key={c} onPress={() => setColor(c)} accessibilityRole="radio" accessibilityState={{ checked: (color ?? colors[0]) === c }} accessibilityLabel={`Colour ${c}`} style={[styles.swatch, { backgroundColor: c }, (color ?? colors[0]) === c && styles.swatchOn]} />
        ))}
      </View>
      <Pressable
        onPress={async () => {
          setError(null);
          try {
            await api.old('/api/learner/plans', { method: 'POST', body: { name, color: color ?? colors[0] } });
            setName('');
            onSaved();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Please try again.');
          }
        }}
        accessibilityRole="button"
        style={[kit.sheetBtn, { backgroundColor: palette.blue }]}
      >
        <Text style={kit.sheetBtnText}>Make the plan</Text>
      </Pressable>
    </Sheet>
  );
}

// ---------------------------------------------------------------- goals

function GoalsTab({ goals, onAdd, onRemoved, toast, confirm }: {
  goals: Goals | null; onAdd: () => void; onRemoved: () => void;
  toast: { show: (t: string, bad?: boolean) => void }; confirm: ReturnType<typeof useConfirm>['confirm'];
}) {
  const { api } = useSession();
  if (!goals) return <PageState loading error={null} onRetry={() => {}} />;
  const active = goals.goals.filter((g) => g.status === 'active');
  const done = goals.goals.filter((g) => g.status !== 'active');
  const remove = async (g: Goal) => {
    const a = await confirm({ title: `Remove "${g.title}"?`, message: 'The goal and its progress are removed.', confirm: 'Remove goal', danger: true });
    if (!a.ok) return;
    try {
      await api.old(`/api/learner/goals/${g.id}`, { method: 'DELETE' });
      toast.show('Goal removed');
      onRemoved();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ marginTop: 16, gap: 12 }}>
      {active.length ? (
        active.map((g) => <GoalCard key={g.id} g={g} onRemove={() => remove(g)} />)
      ) : (
        <View style={styles.empty}>
          <Icon name="target" size={28} color={palette.inkFaint} />
          <Text style={styles.emptyText}>A goal gives your studying a target: EP to earn, quizzes to pass or a course to finish, by a date you choose.</Text>
          <Pressable onPress={onAdd} accessibilityRole="button" style={styles.primarySmall}>
            <Text style={styles.primarySmallText}>Set a goal</Text>
          </Pressable>
        </View>
      )}
      {done.length ? (
        <>
          <Text style={[styles.dayTitle, { marginTop: 10 }]}>Finished</Text>
          {done.slice(0, 10).map((g) => <GoalCard key={g.id} g={g} />)}
        </>
      ) : null}
    </Animated.View>
  );
}

function GoalCard({ g, onRemove }: { g: Goal; onRemove?: () => void }) {
  const color = g.status === 'achieved' ? palette.teal : g.status === 'missed' ? palette.danger : palette.blue;
  return (
    <View style={styles.goal} testID="goal">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.goalIcon, { backgroundColor: tint(color, 0.12) }]}>
          <Icon name={fromFa(g.icon)} size={20} color={color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.eventTitle}>{g.title}</Text>
          <Text style={styles.meta}>
            {g.status === 'active' ? `${g.days_left} day${g.days_left === 1 ? '' : 's'} left · ends ${longDay(g.due_day).toLowerCase() === 'today' ? 'today' : longDay(g.due_day)}` : g.status === 'achieved' ? 'Reached' : g.status === 'missed' ? 'Missed' : 'Removed'}
          </Text>
        </View>
        <Text style={[styles.goalPct, { color }]}>{g.pct}%</Text>
      </View>
      <View style={styles.goalTrack}>
        <View style={[styles.goalFill, { width: `${Math.min(100, g.pct)}%`, backgroundColor: color }]} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={styles.meta}>{g.progress_text || g.value_text}</Text>
        {onRemove ? (
          <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove the goal ${g.title}`} hitSlop={8}>
            <Text style={[styles.meta, { color: palette.danger, fontFamily: font.textBold }]}>Remove</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function GoalSheet({ open, goals, onClose, onSaved }: { open: boolean; goals: Goals | null; onClose: () => void; onSaved: (g: Goals) => void }) {
  const { api } = useSession();
  const [typeKey, setTypeKey] = useState('points');
  const [target, setTarget] = useState('');
  const [course, setCourse] = useState<string | null>(null);
  const [days, setDays] = useState(14);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = goals?.types.find((x) => x.key === typeKey);
  const today = goals?.today ?? nairobiDateKey();
  const easy = (goals?.types ?? []).filter((x) => ['points', 'quizzes', 'modules', 'course', 'active_days', 'quiz_streak'].includes(x.key));
  return (
    <Sheet visible={open} onClose={onClose} title="Set a goal">
      <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={kit.fieldLabel}>What do you want to do?</Text>
        <View style={styles.pills}>
          {easy.map((x) => (
            <Pill
              key={x.key}
              label={x.label}
              selected={typeKey === x.key}
              onPress={() => {
                setTypeKey(x.key);
                setTarget('');
                setCourse(null);
              }}
            />
          ))}
        </View>
        {t ? <Text style={[styles.meta, { marginBottom: 12 }]}>{t.help}</Text> : null}
        {t && t.key !== 'course' ? (
          <FormField
            label={`How many ${t.unit}?`}
            value={target}
            onChangeText={(x) => setTarget(x.replace(/\D/g, '').slice(0, 5))}
            placeholder={String(t.default || t.min)}
            keyboardType="number-pad"
            hint={`Between ${t.min} and ${t.max}.`}
          />
        ) : null}
        {t && t.course !== 'none' && goals ? (
          <>
            <Text style={kit.fieldLabel}>{t.course === 'required' ? 'Which course?' : 'In one course (optional)'}</Text>
            <View style={styles.pills}>
              {t.course === 'optional' ? <Pill label="Any course" selected={!course} onPress={() => setCourse(null)} /> : null}
              {goals.courses.slice(0, 24).map((c) => (
                <Pill key={c.key} label={c.name} selected={course === c.key} onPress={() => setCourse(c.key)} />
              ))}
            </View>
          </>
        ) : null}
        <Text style={kit.fieldLabel}>By when?</Text>
        <View style={styles.pills}>
          {[7, 14, 30, 60].map((n) => (
            <Pill key={n} label={n === 7 ? 'In a week' : n === 14 ? 'In 2 weeks' : n === 30 ? 'In a month' : 'In 2 months'} selected={days === n} onPress={() => setDays(n)} />
          ))}
        </View>
        <Text style={[styles.meta, { marginBottom: 14 }]}>Ends {longDay(addDays(today, days))}</Text>
        {error ? <Text style={[kit.fieldError, { marginBottom: 10 }]}>{error}</Text> : null}
        <Pressable
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              const body: Record<string, unknown> = { type: typeKey, due: addDays(today, days) };
              if (typeKey !== 'course') body.target = Number(target || t?.default || t?.min || 1);
              if (course) body.course = course;
              const g = await api.old<Goals>('/api/learner/goals', { method: 'POST', body });
              setTarget('');
              onSaved(g);
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Please try again.');
            } finally {
              setBusy(false);
            }
          }}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue }, (pressed || busy) && { opacity: 0.85 }]}
        >
          <Text style={kit.sheetBtnText}>{busy ? 'Setting…' : 'Set the goal'}</Text>
        </Pressable>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  meta: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, lineHeight: 17 },
  addBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.blue },
  newPlan: { paddingHorizontal: 14, height: 38, borderRadius: radii.pill, borderWidth: 1, borderStyle: 'dashed', borderColor: palette.lineStrong, justifyContent: 'center' },
  newPlanText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  cal: { marginTop: 14, padding: 12, borderRadius: 22, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  calHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  calNav: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper },
  calTitle: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink, marginHorizontal: 4 },
  todayBtn: { paddingHorizontal: 11, height: 30, borderRadius: radii.pill, backgroundColor: palette.blueSoft, justifyContent: 'center' },
  todayText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blueInk },
  calRow: { flexDirection: 'row' },
  calWeekday: { flex: 1, textAlign: 'center', fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted, paddingVertical: 6 },
  calCell: { flex: 1, alignItems: 'center', height: 50 },
  calDay: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  calToday: { borderWidth: 2, borderColor: palette.blue },
  calPicked: { backgroundColor: palette.blue, borderColor: palette.blue },
  calNum: { fontFamily: font.textSemi, fontSize: 14.5, color: palette.ink },
  dots: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3 },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 8 },
  dayTitle: { fontFamily: font.display, fontSize: 19, color: palette.ink },
  markBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 30, borderRadius: radii.pill, backgroundColor: palette.blueSoft },
  markBtnText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blueInk },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, marginBottom: 6 },
  markDot: { width: 9, height: 9, borderRadius: 5 },
  markText: { flex: 1, fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  event: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingLeft: 12, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  eventBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  eventTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  kindTag: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  kindTagText: { fontFamily: font.textBold, fontSize: 12 },
  statusBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderRadius: radii.button, borderWidth: 1.5 },
  statusText: { fontFamily: font.textBold, fontSize: 14.5 },
  empty: { alignItems: 'center', gap: 10, padding: 22, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, marginTop: 6 },
  emptyText: { ...type.small, textAlign: 'center', lineHeight: 19 },
  primarySmall: { paddingHorizontal: 16, height: 40, borderRadius: radii.pill, backgroundColor: palette.blue, justifyContent: 'center' },
  primarySmallText: { fontFamily: font.textBold, fontSize: 14, color: '#fff' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  hPills: { gap: 8, paddingTop: 8, paddingBottom: 14 },
  needs: { marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: palette.butter, gap: 10 },
  needsTitle: { fontFamily: font.textBold, fontSize: 15, color: '#6B4A0B' },
  needRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  needBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  needName: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  needBtn: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 34, height: 34, borderRadius: 17 },
  swatchOn: { borderWidth: 3, borderColor: palette.surface, boxShadow: `0px 0px 0px 2px ${palette.ink}` },
  goal: { padding: 16, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, gap: 10 },
  goalIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  goalPct: { fontFamily: font.textHeavy, fontSize: 18 },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: palette.paper, overflow: 'hidden' },
  goalFill: { height: 8, borderRadius: 4 },
});
