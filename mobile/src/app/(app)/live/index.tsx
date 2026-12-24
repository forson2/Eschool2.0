import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { ChoiceRow, Sheet, useToast } from '@/components/settings/kit';
import { font, motion, palette, radii, type } from '@/constants/theme';
import {
  LOCK_TITLE, type DayFilter, type LiveClass, type LiveList, type Tab, applyFilters, countdown, dayLabel, durationText, endOf,
  sortClasses, startOf, statusOf, statusText, subjectOf, timeOf, timeRange,
} from '@/lib/live';
import { useSession } from '@/lib/session';

const TABS: { value: Tab; label: string; icon: IconName }[] = [
  { value: 'live', label: 'Live now', icon: 'video' },
  { value: 'upcoming', label: 'Upcoming', icon: 'calendar' },
  { value: 'reminders', label: 'My reminders', icon: 'bell' },
  { value: 'recent', label: 'Recently ended', icon: 'clock' },
];
const DAYS: { value: DayFilter; label: string }[] = [
  { value: '', label: 'Any day' },
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'week', label: 'Next 7 days' },
];
const TONE = {
  live: { bg: palette.dangerSoft, fg: '#C4362D' },
  soon: { bg: palette.butter, fg: '#9A6A10' },
  later: { bg: palette.paper, fg: palette.inkSoft },
  ended: { bg: palette.paper, fg: palette.inkMuted },
};

/** Live Classes: what's live now, what's coming, your reminders and what just ended, as on the old page. */
export default function LiveScreen() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [data, setData] = useState<LiveList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [skew, setSkew] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [day, setDay] = useState<DayFilter>('');
  const [sheet, setSheet] = useState<'subject' | 'day' | null>(null);
  const [open, setOpen] = useState<LiveClass | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const alive = useRef(true);

  const load = useCallback(
    () =>
      api.old<LiveList>('/api/live-classes').then((d) => {
        if (!alive.current) return;
        setData(d);
        setSkew(Date.parse(d.server_time) - Date.now());
        setClock(Date.now());
        setError(null);
      }),
    [api],
  );

  // load when the screen opens or comes back, then every 30 s (10 s when a class starts within the hour)
  useFocusEffect(
    useCallback(() => {
      alive.current = true;
      let timer: ReturnType<typeof setTimeout>;
      const loop = () => {
        load()
          .catch((e) => alive.current && setError(e instanceof Error ? e.message : 'Couldn’t load live classes.'))
          .finally(() => {
            if (alive.current) timer = setTimeout(loop, 30000);
          });
      };
      loop();
      return () => {
        alive.current = false;
        clearTimeout(timer);
      };
    }, [load]),
  );
  // countdowns
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const now = clock + skew;
  const sorted = useMemo(() => sortClasses(data?.live_classes ?? [], now), [data, now]);
  // like the old page: start on "Live now" when something is live, otherwise "Upcoming", until you pick a tab
  const tab: Tab = chosen ?? (sorted.live.length || !sorted.upcoming.length ? 'live' : 'upcoming');
  const source = tab === 'live' ? sorted.live : tab === 'upcoming' ? sorted.upcoming : tab === 'reminders' ? sorted.reminded : sorted.ended;
  const list = applyFilters(source, { search, subject, day }, now, data?.subjects);
  const filtersOn = !!(search.trim() || subject || day);
  const todayCount = (data?.live_classes ?? []).filter((c) => dayLabel(startOf(c), now) === 'Today' && statusOf(c, now) !== 'ended').length;
  const next = sorted.live[0] ?? sorted.upcoming[0];
  const subjects = useMemo(() => {
    const keys = Object.keys(data?.subjects ?? {});
    for (const c of data?.live_classes ?? []) if (c.subject && !keys.includes(c.subject)) keys.push(c.subject);
    return keys;
  }, [data]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load live classes.');
    } finally {
      setRefreshing(false);
    }
  };

  const remind = async (c: LiveClass) => {
    setBusy(c.id);
    const on = !c.reminded;
    try {
      await api.old(`/api/live-classes/${c.id}/reminder`, { method: on ? 'POST' : 'DELETE' });
      setData((d) => (d ? { ...d, live_classes: d.live_classes.map((x) => (x.id === c.id ? { ...x, reminded: on } : x)) } : d));
      setOpen((o) => (o && o.id === c.id ? { ...o, reminded: on } : o));
      toast.show(on ? 'Reminder on. You’ll get a notification 10 minutes before it starts and when it goes live.' : 'Reminder off');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };

  const watch = (c: LiveClass) => {
    tap('light');
    setOpen(null);
    router.push({ pathname: '/live/[id]', params: { id: String(c.id) } });
  };

  const clear = () => {
    setSearch('');
    setSubject('');
    setDay('');
  };

  const empty = () => {
    if (filtersOn && source.length) return <Empty icon="search" title="No classes match" text="Try a different word or clear the filters." action="Clear filters" onAction={clear} />;
    if (tab === 'live')
      return (
        <Empty
          icon="video"
          title="Nothing is live right now"
          text={sorted.upcoming.length ? 'The next class is in the Upcoming tab. Tap “Remind me” and you’ll get a notification before it starts.' : 'When a teacher starts a class, it shows up here.'}
        />
      );
    if (tab === 'upcoming') return <Empty icon="calendar" title="No upcoming classes" text="Your teachers haven’t scheduled any classes yet. New ones appear here automatically." />;
    if (tab === 'reminders') return <Empty icon="bell" title="No reminders yet" text="Tap “Remind me” on an upcoming class. You’ll get a notification 10 minutes before it starts and when it goes live, on any device." />;
    return <Empty icon="clock" title="Nothing ended recently" text="Classes that finished in the last 24 hours appear here." />;
  };

  // grouped by day (not on "Live now")
  const groups: { label: string; items: LiveClass[] }[] = [];
  for (const c of list) {
    const label = tab === 'live' ? '' : dayLabel(startOf(c), now);
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push(c);
    else groups.push({ label, items: [c] });
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader title="Live classes" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.blue} />}
      >
        <View style={styles.hero} testID="live-hero">
          <View style={styles.heroIcon}>
            <Icon name="video" size={24} color="#C4362D" />
          </View>
          <Text style={styles.heroTitle}>Live Classes</Text>
          <Text style={styles.heroText}>Watch your teachers’ live classes right here, ask in the chat and raise your hand. Get reminded before the next ones start.</Text>
          <View style={styles.heroStats}>
            <Stat value={data ? sorted.live.length : undefined} label="live now" dot={sorted.live.length > 0} />
            <View style={styles.statLine} />
            <Stat value={data ? todayCount : undefined} label="today" />
            <View style={styles.statLine} />
            <Stat value={data ? sorted.reminded.length : undefined} label="reminders" />
          </View>
        </View>

        {next && !(tab === 'live' && sorted.live.length) ? (
          <NextUp c={next} now={now} busy={busy === next.id} onOpen={() => setOpen(next)} onJoin={() => watch(next)} onRemind={() => remind(next)} />
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => {
            const n = t.value === 'live' ? sorted.live.length : t.value === 'upcoming' ? sorted.upcoming.length : t.value === 'reminders' ? sorted.reminded.length : sorted.ended.length;
            const on = tab === t.value;
            return (
              <Pressable
                key={t.value}
                onPress={() => {
                  if (!on) tap('select');
                  setChosen(t.value);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                aria-selected={on}
                accessibilityLabel={t.label}
                style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && { transform: [{ scale: motion.pressScale }] }]}
              >
                <Icon name={t.icon} size={16} color={on ? '#fff' : palette.inkSoft} stroke={2} />
                <Text style={[styles.tabText, on && { color: '#fff' }]}>{t.label}</Text>
                <View style={[styles.tabCount, on && { backgroundColor: 'rgba(255,255,255,0.25)' }, t.value === 'live' && n > 0 && !on && { backgroundColor: palette.dangerSoft }]}>
                  <Text style={[styles.tabCountText, on && { color: '#fff' }, t.value === 'live' && n > 0 && !on && { color: '#C4362D' }]}>{n}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.search}>
          <Icon name="search" size={18} color={palette.inkMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search classes, teachers or topics"
            placeholderTextColor={palette.inkFaint}
            style={styles.searchInput}
            autoCorrect={false}
            accessibilityLabel="Search classes"
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="xCircle" size={18} color={palette.inkFaint} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.filters}>
          <FilterPill icon="book" label={subject ? subjectOf(subject, data?.subjects).label : 'All subjects'} on={!!subject} onPress={() => setSheet('subject')} />
          <FilterPill icon="calendar" label={DAYS.find((d) => d.value === day)?.label ?? 'Any day'} on={!!day} onPress={() => setSheet('day')} />
        </View>
        <View style={styles.resultBar}>
          <Text style={type.small}>
            {data ? `${list.length} ${list.length === 1 ? 'class' : 'classes'} ${{ live: 'live now', upcoming: 'upcoming', reminders: 'with a reminder', recent: 'ended in the last day' }[tab]}` : 'Loading classes…'}
          </Text>
          {filtersOn ? (
            <Pressable onPress={clear} hitSlop={8} accessibilityRole="button" style={styles.clear}>
              <Icon name="refresh" size={14} color={palette.blue} />
              <Text style={styles.clearText}>Clear filters</Text>
            </Pressable>
          ) : null}
        </View>

        {!data ? (
          error ? (
            <Empty icon="alert" title="Couldn’t load live classes" text="Check your connection and try again." action="Try again" onAction={refresh} />
          ) : (
            <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} />
          )
        ) : !list.length ? (
          empty()
        ) : (
          groups.map((g) => (
            <View key={g.label || 'live'}>
              {g.label ? <Text style={styles.day}>{g.label}</Text> : null}
              {g.items.map((c, i) => (
                <Animated.View key={c.id} entering={i < 6 ? FadeIn.duration(motion.fadeMs * 1.5).delay(i * 40) : undefined}>
                  <ClassCard c={c} now={now} names={data.subjects} busy={busy === c.id} onOpen={() => setOpen(c)} onJoin={() => watch(c)} onRemind={() => remind(c)} />
                </Animated.View>
              ))}
            </View>
          ))
        )}
      </ScrollView>

      <Sheet visible={sheet === 'subject'} onClose={() => setSheet(null)} title="Subject">
        <ChoiceRow title="All subjects" selected={!subject} onPress={() => { setSubject(''); setSheet(null); }} />
        {subjects.map((k) => (
          <ChoiceRow key={k} title={subjectOf(k, data?.subjects).label} selected={subject === k} onPress={() => { setSubject(k); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'day'} onClose={() => setSheet(null)} title="Day">
        {DAYS.map((d) => (
          <ChoiceRow key={d.value || 'any'} title={d.label} selected={day === d.value} onPress={() => { setDay(d.value); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={!!open} onClose={() => setOpen(null)}>
        {open ? <Details c={open} now={now} names={data?.subjects} busy={busy === open.id} onJoin={() => watch(open)} onRemind={() => remind(open)} /> : null}
      </Sheet>
    </View>
  );
}

function Stat({ value, label, dot }: { value?: number; label: string; dot?: boolean }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 64 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {dot ? <View style={styles.liveDot} /> : null}
        <Text style={styles.statValue}>{value ?? '–'}</Text>
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Chip({ text, bg, fg, icon }: { text: string; bg: string; fg: string; icon?: IconName }) {
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={12} color={fg} stroke={2.2} /> : null}
      <Text style={[styles.chipText, { color: fg }]}>{text}</Text>
    </View>
  );
}

function StatusChip({ c, now }: { c: LiveClass; now: number }) {
  const s = statusText(c, now);
  const tone = TONE[s.tone];
  return (
    <View style={[styles.chip, { backgroundColor: tone.bg }]}>
      {s.tone === 'live' ? <View style={styles.liveDotSmall} /> : <Icon name={s.tone === 'ended' ? 'flag' : 'clock'} size={12} color={tone.fg} stroke={2.2} />}
      <Text style={[styles.chipText, { color: tone.fg }]}>{s.text}</Text>
    </View>
  );
}

function Button({ title, icon, kind = 'primary', onPress, busy, grow, label }: {
  title?: string; icon?: IconName; kind?: 'primary' | 'live' | 'ghost'; onPress: () => void; busy?: boolean; grow?: boolean; label?: string;
}) {
  const bg = kind === 'primary' ? palette.blue : kind === 'live' ? '#D9483F' : palette.paper;
  const fg = kind === 'ghost' ? palette.ink : '#fff';
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg }, grow && { flex: 1 }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={16} color={fg} stroke={2} /> : null}
      {title ? <Text style={[styles.btnText, { color: fg }]}>{title}</Text> : null}
    </Pressable>
  );
}

function RemindButton({ c, busy, onPress }: { c: LiveClass; busy: boolean; onPress: () => void }) {
  return (
    <Button
      kind="ghost"
      icon="bell"
      title={c.reminded ? 'Reminder on' : 'Remind me'}
      label={c.reminded ? `Turn off reminder for ${c.title}` : `Remind me about ${c.title}`}
      busy={busy}
      onPress={onPress}
    />
  );
}

function ClassCard({ c, now, names, busy, onOpen, onJoin, onRemind }: {
  c: LiveClass; now: number; names?: Record<string, string>; busy: boolean; onOpen: () => void; onJoin: () => void; onRemind: () => void;
}) {
  const st = statusOf(c, now);
  const sub = subjectOf(c.subject, names);
  return (
    <View style={[styles.card, st === 'live' && { borderColor: 'rgba(217,72,63,0.35)' }, st === 'ended' && { opacity: 0.85 }]} testID="live-card">
      <View style={styles.chips}>
        <StatusChip c={c} now={now} />
        <Chip text={sub.label} bg={palette.blueSoft} fg={palette.blueInk} />
        {c.reminded && st !== 'ended' ? <Chip text="Reminder on" bg={palette.mint} fg="#1F8A6A" icon="bell" /> : null}
      </View>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Details for ${c.title}`} style={styles.cardTop}>
        <View style={styles.subIcon}>
          <Icon name={sub.icon} size={22} color={palette.blue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{c.title}</Text>
          <Text style={styles.teacher}>{c.teacher}{c.grade ? ` · ${c.grade}` : ''}</Text>
        </View>
      </Pressable>
      {c.description ? <Text style={styles.desc} numberOfLines={2}>{c.description}</Text> : null}
      <View style={styles.meta}>
        <View style={styles.metaRow}>
          <Icon name="calendar" size={15} color={palette.inkMuted} />
          <Text style={styles.metaText}>{dayLabel(startOf(c), now)} · {timeRange(c)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Icon name="video" size={15} color={palette.inkMuted} />
          <Text style={styles.metaText}>Eschool Live · {durationText(c.durationMin)}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        {st === 'live' ? (
          <Button kind="live" icon="play" title="Join now" grow onPress={onJoin} label={`Join ${c.title} now`} />
        ) : (
          <Button kind={st === 'upcoming' ? 'primary' : 'ghost'} icon="eye" title="Details" grow onPress={onOpen} label={`Details for ${c.title}`} />
        )}
        {st === 'upcoming' ? <RemindButton c={c} busy={busy} onPress={onRemind} /> : null}
      </View>
    </View>
  );
}

function NextUp({ c, now, busy, onOpen, onJoin, onRemind }: { c: LiveClass; now: number; busy: boolean; onOpen: () => void; onJoin: () => void; onRemind: () => void }) {
  const live = statusOf(c, now) === 'live';
  return (
    <View style={[styles.next, live && { backgroundColor: palette.dangerSoft }]} testID="live-next">
      <View style={[styles.nextIcon, live && { backgroundColor: '#fff' }]}>
        <Icon name={live ? 'video' : 'arrowRight'} size={18} color={live ? '#C4362D' : palette.blue} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.nextTitle} numberOfLines={2}>{live ? 'Live now: ' : 'Next up: '}{c.title}</Text>
        <Text style={type.small}>
          {live ? `${c.teacher} · ends ${timeOf(endOf(c))} EAT` : `${dayLabel(startOf(c), now)} at ${timeOf(startOf(c))} EAT · starts in ${countdown(startOf(c).getTime() - now)}`}
        </Text>
        <View style={[styles.actions, { marginTop: 10 }]}>
          {live ? <Button kind="live" icon="play" title="Join now" onPress={onJoin} label={`Join ${c.title} now`} /> : <Button kind="ghost" title="Details" onPress={onOpen} label={`Details for ${c.title}`} />}
          {!live ? <RemindButton c={c} busy={busy} onPress={onRemind} /> : null}
        </View>
      </View>
    </View>
  );
}

function Details({ c, now, names, busy, onJoin, onRemind }: { c: LiveClass; now: number; names?: Record<string, string>; busy: boolean; onJoin: () => void; onRemind: () => void }) {
  const st = statusOf(c, now);
  const sub = subjectOf(c.subject, names);
  return (
    <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 12, paddingBottom: 6 }} testID="live-details">
      <View style={styles.chips}>
        <StatusChip c={c} now={now} />
        <Chip text={sub.label} bg={palette.blueSoft} fg={palette.blueInk} />
      </View>
      <Text style={styles.sheetTitle}>{c.title}</Text>
      <Text style={styles.teacher}>{c.teacher}{c.grade ? ` · ${c.grade}` : ''}</Text>
      <View style={styles.meta}>
        <View style={styles.metaRow}>
          <Icon name="calendar" size={15} color={palette.inkMuted} />
          <Text style={styles.metaText}>{dayLabel(startOf(c), now)} · {timeRange(c)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Icon name="video" size={15} color={palette.inkMuted} />
          <Text style={styles.metaText}>Eschool Live · {durationText(c.durationMin)}</Text>
        </View>
      </View>
      {c.description ? <Text style={styles.body}>{c.description}</Text> : null}
      {c.topics?.length ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.h3}>What you’ll cover</Text>
          {c.topics.map((t, i) => (
            <View key={i} style={styles.topic}>
              <Text style={styles.topicNum}>{i + 1}</Text>
              <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {c.locked ? (
        <View style={styles.lock}>
          <Icon name="lock" size={16} color="#9A6A10" />
          <View style={{ flex: 1 }}>
            <Text style={styles.lockTitle}>{LOCK_TITLE[c.locked] ?? 'This class is not open to you'}</Text>
            <Text style={type.small}>{c.locked_message}</Text>
          </View>
        </View>
      ) : null}
      <View style={styles.actions}>
        {st === 'live' ? <Button kind="live" icon="play" title="Join now" grow onPress={onJoin} label={`Join ${c.title} now`} /> : null}
        {st === 'upcoming' ? <Button kind="primary" icon="video" title="Open the class" grow onPress={onJoin} /> : null}
        {st === 'ended' ? <Button kind="ghost" icon="star" title="Open the class" grow onPress={onJoin} /> : null}
        {st === 'upcoming' ? <RemindButton c={c} busy={busy} onPress={onRemind} /> : null}
      </View>
      {c.locked === 'plan' ? <Button kind="ghost" icon="crown" title="See plans" onPress={() => router.push('/plans')} /> : null}
    </ScrollView>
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
      <Text style={[styles.pillText, on && { color: palette.blue }]} numberOfLines={1}>{label}</Text>
      <Icon name="chevronRight" size={14} color={palette.inkFaint} />
    </Pressable>
  );
}

function Empty({ icon, title, text, action, onAction }: { icon: IconName; title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty} testID="live-empty">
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
  hero: { backgroundColor: palette.peach, borderRadius: 26, padding: 20, marginTop: 4 },
  heroIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: palette.ink, marginTop: 14 },
  heroText: { ...type.body, fontSize: 15, lineHeight: 22, marginTop: 4 },
  heroStats: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 6, marginTop: 16 },
  statLine: { width: 1, height: 28, backgroundColor: palette.lineStrong },
  statValue: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  statLabel: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#D9483F' },
  liveDotSmall: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D9483F' },
  next: { flexDirection: 'row', gap: 12, backgroundColor: palette.surface, borderRadius: 22, padding: 16, marginTop: 14, borderWidth: 1, borderColor: palette.line },
  nextIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  nextTitle: { fontFamily: font.textBold, fontSize: 15.5, lineHeight: 21, color: palette.ink, marginBottom: 2 },
  tabs: { gap: 8, paddingTop: 16, paddingBottom: 12 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: palette.inkSoft },
  tabCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  tabCountText: { fontFamily: font.textBold, fontSize: 11, color: palette.inkSoft },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.surface, borderRadius: radii.field, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 14, height: 50 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, color: palette.ink, height: '100%' },
  filters: { flexDirection: 'row', gap: 8, marginTop: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, flexShrink: 1 },
  pillText: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkSoft, flexShrink: 1 },
  resultBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, minHeight: 44 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  clearText: { fontFamily: font.textBold, fontSize: 13, color: palette.blue },
  day: { ...type.overline, marginTop: 6, marginBottom: 10, textTransform: 'uppercase' },
  card: { backgroundColor: palette.surface, borderRadius: 22, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: palette.line, gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: font.textBold, fontSize: 12 },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  subIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: font.textBold, fontSize: 17, lineHeight: 23, color: palette.ink },
  teacher: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkMuted, marginTop: 2 },
  desc: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  meta: { gap: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaText: { fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkSoft, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 44, paddingHorizontal: 16, borderRadius: radii.button },
  btnText: { fontFamily: font.textBold, fontSize: 14.5 },
  sheetTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: palette.ink },
  body: { ...type.body, fontSize: 15, lineHeight: 22 },
  h3: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  topic: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  topicNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: palette.blueSoft, color: palette.blue, fontFamily: font.textBold, fontSize: 12, textAlign: 'center', lineHeight: 22, overflow: 'hidden' },
  lock: { flexDirection: 'row', gap: 10, backgroundColor: palette.butter, borderRadius: 16, padding: 12 },
  lockTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: 2 },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, backgroundColor: palette.surface, borderRadius: 24, borderWidth: 1, borderColor: palette.line, borderStyle: 'dashed' },
  emptyIcon: { width: 56, height: 56, borderRadius: 20, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: font.textBold, fontSize: 17, color: palette.ink, marginTop: 14, textAlign: 'center' },
  emptyText: { ...type.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center', marginTop: 6, maxWidth: 320 },
  emptyBtn: { marginTop: 16, height: 42, paddingHorizontal: 20, borderRadius: radii.pill, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { fontFamily: font.textBold, fontSize: 14, color: '#fff' },
});
