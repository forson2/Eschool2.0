import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Line, Path, Polyline } from 'react-native-svg';

import { tap } from '@/components/auth/Buttons';
import { Bar, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { Toggle } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { bgc, fgc } from '@/lib/appearance';

type Range = '7' | '30' | '90' | '365' | 'all';
type Metric = 'earnings' | 'lessons' | 'hours' | 'requests' | 'lessons_paid' | 'live_viewers';
type Totals = Record<Metric, number>;
type Learner = { name: string; subject: string; since?: string; self_paid: boolean; paid: number; taught: number; booked: number; left: number; status: string };
type LiveClass = { title: string; start: string; minutes: number; state: string; viewers: number; peak: number; chat: number };
type Data = {
  period: { start: string; end: string; days: number }; unit: 'day' | 'week' | 'month'; labels: string[];
  totals: Totals; prev: Totals; series: Record<Metric, number[]>; prev_series: Record<Metric, number[]>; heatmap: number[][];
  teaching: {
    active_learners: number; requests: number; waiting_payment: number; pending_amount: number; attendance: number | null; sessions_missed: number;
    earned_total: number; learners: Learner[]; payers: { parents: number; learners: number };
    payments: { child: string; subject: string; family: string; sessions: number; at: string; amount: number; status: string }[];
  };
  live: { held_period: number; minutes_period: number; avg_viewers: number | null; classes: LiveClass[] };
  all_time: { best_peak: number };
  audience: { countries: { name: string; count: number }[]; grades: { name: string; count: number }[] };
  reviews: { avg: number; ratings: number; count: number; replied: number; period: number; dist: Record<string, number>; recent: { name: string; stars: number; role: string; at: string; replied: boolean; comment?: string }[] };
};

const METRICS: Record<Metric, { label: string; icon: IconName; unit: string; money?: boolean; tip: string }> = {
  earnings: { label: 'Earnings', icon: 'coins', unit: 'KES', money: true, tip: 'Confirmed payments for your lessons, from parents and learners' },
  lessons: { label: 'Lessons taught', icon: 'users', unit: 'lessons', tip: 'Private lessons the Eschool call shows you taught' },
  hours: { label: 'Hours taught', icon: 'clock', unit: 'hours', tip: 'Time spent in private lessons' },
  requests: { label: 'New requests', icon: 'mail', unit: 'requests', tip: 'Parents and learners who asked you for lessons' },
  lessons_paid: { label: 'Lessons paid for', icon: 'fileText', unit: 'lessons', tip: 'Lessons parents and learners paid for (confirmed)' },
  live_viewers: { label: 'Live viewers', icon: 'video', unit: 'learners', tip: 'Learners who joined your live classes' },
};
const KEYS = Object.keys(METRICS) as Metric[];
const RANGES: [Range, string][] = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '12 months'], ['all', 'All time']];
const RANGE_TEXT: Record<Range, string> = { 7: '7 days', 30: '30 days', 90: '90 days', 365: '12 months', all: 'all time' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const fmt = (n: number, money?: boolean) => {
  const v = Number(n) || 0;
  if (money) return `KES ${v.toLocaleString('en-KE')}`;
  if (Math.abs(v) >= 10000) return `${(v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return v.toLocaleString('en-KE');
};
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
function delta(cur: number, prev: number): { tone: 'up' | 'down' | 'flat'; text: string } {
  if (!prev && !cur) return { tone: 'flat', text: 'No change' };
  if (!prev) return { tone: 'up', text: 'New' };
  const d = Math.round(((cur - prev) / prev) * 100);
  if (d === 0) return { tone: 'flat', text: '0%' };
  return { tone: d > 0 ? 'up' : 'down', text: `${d > 0 ? '+' : ''}${d}%` };
}
const pdate = (s: string) => { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
function dlabel(s: string, unit: Data['unit'], long?: boolean) {
  const d = pdate(s);
  if (unit === 'month') return MONTHS[d.getMonth()] + (long || d.getMonth() === 0 ? ` ${d.getFullYear()}` : '');
  const t = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (unit === 'week') return long ? `Week of ${t} ${d.getFullYear()}` : t;
  return long ? `${DAYS[(d.getDay() + 6) % 7]} ${t} ${d.getFullYear()}` : t;
}
const when = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};
const TONE = { up: { color: fgc('#047857'), backgroundColor: bgc('#ECFDF5') }, down: { color: fgc('#B91C1C'), backgroundColor: bgc('#FEF2F2') }, flat: { color: palette.inkSoft, backgroundColor: palette.paper } };
const go = (key: string) => { tap('light'); const to = pageByKey(key)?.to ?? '/'; if (to === '/requests') router.navigate('/requests'); else router.push(to as never); };

/**
 * Progress & earnings (the old /teacher-progress, from /api/teacher/analytics?range=): the number cards, one number over
 * time against the period before, highlights, the learners you teach, when you teach, who pays you, where learners are and
 * their grades, live classes, reviews and payments. "Export" shares the numbers as CSV, as the old page downloaded them.
 */
export default function TeacherProgress({ tab: asTab }: { tab?: boolean } = {}) {
  const { api } = useSession();
  const [range, setRange] = useState<Range>('30');
  const [metric, setMetric] = useState<Metric>('earnings');
  const [compare, setCompare] = useState(true);
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (r: Range) => {
      setLoading(true);
      return api.old<Data>(`/api/teacher/analytics?range=${r}`)
        .then((x) => { setD(x); setError(null); })
        .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load your numbers.'))
        .finally(() => setLoading(false));
    },
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load(range);
    }, [load, range]),
  );
  const cmp = range !== 'all' && range !== '365';

  const exportCsv = () => {
    if (!d) return;
    const cell = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows: unknown[][] = [['Number', 'This period', 'Period before']];
    KEYS.forEach((k) => rows.push([METRICS[k].label + (METRICS[k].money ? ' (KES)' : ''), d.totals[k], d.prev[k]]));
    rows.push([]);
    rows.push([d.unit === 'day' ? 'Day' : d.unit === 'week' ? 'Week starting' : 'Month', ...KEYS.map((k) => METRICS[k].label)]);
    d.labels.forEach((l, i) => rows.push([l, ...KEYS.map((k) => d.series[k][i])]));
    rows.push([]);
    rows.push(['Learner', 'Subject', 'Paid by', 'Paid for', 'Taught', 'Booked', 'Left to book', 'Status']);
    d.teaching.learners.forEach((l) => rows.push([l.name, l.subject, l.self_paid ? 'Learner' : 'Parent', l.paid, l.taught, l.booked, l.left, l.status]));
    void Share.share({ title: `Eschool progress ${d.period.start} to ${d.period.end}`, message: rows.map((r) => r.map(cell).join(',')).join('\n') });
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Progress & earnings" back={!asTab} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(range); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        <Text style={styles.lead}>You earn from private lessons that families hire you for: a parent, or a learner paying for themselves. Here is how your lessons, learners and earnings are doing.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24 }} contentContainerStyle={styles.chipsRow} accessibilityLabel="Time range">
          {RANGES.map(([k, l]) => (
            <Pressable key={k} testID={`range-${k}`} disabled={loading} onPress={() => { tap('select'); setRange(k); }} accessibilityRole="button" accessibilityState={{ selected: range === k }} style={[styles.chip, range === k && styles.chipOn]}>
              <Text style={[styles.chipText, range === k && { color: fgc('#fff') }]}>{l}</Text>
            </Pressable>
          ))}
          <Pressable onPress={exportCsv} disabled={!d} accessibilityRole="button" accessibilityLabel="Export as CSV" style={[styles.chip, { flexDirection: 'row', gap: 6, alignItems: 'center' }]}>
            <Icon name="download" size={15} color={palette.inkSoft} />
            <Text style={styles.chipText}>Export</Text>
          </Pressable>
        </ScrollView>

        {!d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load(range)} />
          </View>
        ) : null}

        {d ? (
          <Animated.View key={range} entering={FadeIn.duration(180)} style={loading && { opacity: 0.6 }}>
            <Text style={styles.meta}>
              {dlabel(d.period.start, 'day', true).replace(/^\w+ /, '')} – {dlabel(d.period.end, 'day', true).replace(/^\w+ /, '')} · {d.period.days} day{d.period.days === 1 ? '' : 's'}, one point per {d.unit}
              {cmp ? ` · compared with the ${d.period.days} days before` : ''}
            </Text>
            <Kpis d={d} range={range} cmp={cmp} metric={metric} onMetric={setMetric} />
            <Trend d={d} range={range} metric={metric} onMetric={setMetric} compare={compare && cmp} canCompare={cmp} setCompare={setCompare} />
            <Highlights d={d} range={range} cmp={cmp} />
            <Learners d={d} />
            <Heat d={d} />
            <Audience d={d} />
            <Live d={d} range={range} />
            <Reviews d={d} />
            <Payments d={d} range={range} />
            <View style={styles.foot}>
              <Icon name="bulb" size={15} color={palette.inkMuted} />
              <Text style={[styles.meta, { flex: 1 }]}>Days run from midnight East Africa Time. Earnings are payments for your private lessons, from parents or from learners paying for themselves, once Eschool has confirmed them. A lesson counts as taught when the Eschool call shows it happened.</Text>
            </View>
          </Animated.View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Kpis({ d, range, cmp, metric, onMetric }: { d: Data; range: Range; cmp: boolean; metric: Metric; onMetric: (m: Metric) => void }) {
  const tc = d.teaching;
  const rv = d.reviews;
  const fixed: [IconName, string, string, string][] = [
    ['user', 'Learners', `${tc.active_learners} active`, `${tc.requests ? `${tc.requests} request${tc.requests === 1 ? '' : 's'} waiting` : 'No requests waiting'}${tc.waiting_payment ? ` · ${tc.waiting_payment} to pay` : ''}`],
    ['clock', 'Being checked', fmt(tc.pending_amount, true), 'Paid, waiting for Eschool to confirm'],
    ['checkCircle', 'Attendance', tc.attendance != null ? `${tc.attendance}%` : '–', tc.sessions_missed ? `${tc.sessions_missed} missed in ${RANGE_TEXT[range]}` : 'Learners present at lessons'],
    ['star', 'Rating', `${Number(rv.avg || 0).toFixed(1)} / 5`, `${rv.ratings ? `${rv.ratings} rating${rv.ratings === 1 ? '' : 's'}` : 'No ratings yet'}${rv.period ? `, ${rv.period} new review${rv.period === 1 ? '' : 's'}` : ''}`],
  ];
  return (
    <View style={styles.kpis}>
      {(['earnings', 'lessons', 'hours', 'requests'] as Metric[]).map((k) => {
        const m = METRICS[k];
        const dl = delta(d.totals[k], d.prev[k]);
        const on = metric === k;
        return (
          <Pressable key={k} testID={`kpi-${k}`} onPress={() => { tap('select'); onMetric(k); }} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.kpi, on && styles.kpiOn]}>
            <View style={styles.kpiHead}><Icon name={m.icon} size={15} color={palette.blue} /><Text style={styles.kpiLabel}>{m.label}</Text></View>
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{fmt(d.totals[k], m.money)}</Text>
            {cmp ? (
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Text style={[styles.delta, TONE[dl.tone]]}>{dl.text}</Text>
                <Text style={styles.meta}>vs {fmt(d.prev[k], m.money)} before</Text>
              </View>
            ) : <Text style={styles.meta}>In {RANGE_TEXT[range]}</Text>}
          </Pressable>
        );
      })}
      {fixed.map(([icon, l, v, sub]) => (
        <View key={l} style={styles.kpi}>
          <View style={styles.kpiHead}><Icon name={icon} size={15} color={palette.inkSoft} /><Text style={styles.kpiLabel}>{l}</Text></View>
          <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
          <Text style={styles.meta}>{sub}</Text>
        </View>
      ))}
    </View>
  );
}

function Trend({ d, range, metric, onMetric, compare, canCompare, setCompare }: {
  d: Data; range: Range; metric: Metric; onMetric: (m: Metric) => void; compare: boolean; canCompare: boolean; setCompare: (v: boolean) => void;
}) {
  const [w, setW] = useState(0);
  const m = METRICS[metric];
  const vals = d.series[metric] || [];
  const prev = d.prev_series[metric] || [];
  const total = d.totals[metric];
  const dl = delta(total, d.prev[metric]);
  const best = vals.indexOf(Math.max(...vals, 0));
  const H = 180;
  const max = Math.max(1, ...vals, ...(compare ? prev : []));
  const n = vals.length;
  const x = (i: number) => (n <= 1 ? w / 2 : (i / (n - 1)) * (w - 8) + 4);
  const y = (v: number) => H - 8 - (v / max) * (H - 24);
  const pts = (a: number[]) => a.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = n ? `M${x(0)},${H - 8} L${pts(vals).replace(/ /g, ' L')} L${x(n - 1)},${H - 8} Z` : '';
  const empty = !vals.some(Boolean) && !(compare && prev.some(Boolean));
  return (
    <>
      <SectionTitle title={`${m.label} over time`} />
      <Surface style={{ padding: 14, gap: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {KEYS.map((k) => (
            <Pressable key={k} onPress={() => { tap('select'); onMetric(k); }} accessibilityRole="button" accessibilityState={{ selected: k === metric }} style={[styles.mchip, k === metric && styles.mchipOn]}>
              <Text style={[styles.chipText, k === metric && { color: palette.blue }]}>{METRICS[k].label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.meta}>{m.tip}.</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <Text style={styles.big} testID="trend-total">{fmt(total, m.money)}</Text>
          <Text style={styles.meta}>{m.money ? '' : `${m.unit} `}in {RANGE_TEXT[range]}</Text>
          {canCompare ? <Text style={[styles.delta, TONE[dl.tone]]}>{dl.text}</Text> : null}
        </View>
        {total ? <Text style={styles.meta}>Best {d.unit}: <Text style={styles.metaBold}>{dlabel(d.labels[best], d.unit)}</Text> ({fmt(vals[best], m.money)})</Text> : null}
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }} accessible accessibilityLabel={`${m.label} over ${RANGE_TEXT[range]}: ${fmt(total, m.money)} in all`}>
          {w ? (
            <Svg width={w} height={H}>
              {[0, 0.5, 1].map((g) => <Line key={g} x1={0} x2={w} y1={y(max * g)} y2={y(max * g)} stroke={palette.line} strokeWidth={1} />)}
              {compare ? <Polyline points={pts(prev)} fill="none" stroke={palette.inkFaint} strokeWidth={1.6} strokeDasharray="4 4" /> : null}
              <Path d={area} fill={palette.blue} opacity={0.1} />
              <Polyline points={pts(vals)} fill="none" stroke={palette.blue} strokeWidth={2.2} strokeLinejoin="round" />
            </Svg>
          ) : null}
          {empty ? (
            <View style={styles.chartEmpty} pointerEvents="none">
              <Icon name="chart" size={22} color={palette.inkFaint} />
              <Text style={styles.meta}>Nothing yet in {RANGE_TEXT[range]}. Try a longer time range.</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.axis}>{d.labels[0] ? dlabel(d.labels[0], d.unit) : ''}</Text>
          <Text style={styles.axis}>{d.labels[n - 1] ? dlabel(d.labels[n - 1], d.unit) : ''}</Text>
        </View>
        {canCompare ? (
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <View style={styles.legend}><View style={[styles.legLine, { backgroundColor: palette.blue }]} /><Text style={styles.meta}>This period</Text></View>
              {compare ? <View style={styles.legend}><View style={[styles.legLine, { backgroundColor: palette.inkFaint }]} /><Text style={styles.meta}>Period before</Text></View> : null}
            </View>
            <Toggle value={compare} onChange={setCompare} label="Compare with the period before" />
          </View>
        ) : null}
      </Surface>
    </>
  );
}

function Highlights({ d, range, cmp }: { d: Data; range: Range; cmp: boolean }) {
  const t = d.totals;
  const pv = d.prev;
  const tc = d.teaching;
  const period = range === 'all' ? 'all time' : `the last ${RANGE_TEXT[range]}`;
  const out: { tone: 'good' | 'warn' | ''; icon: IconName; text: string; act?: [string, string] }[] = [];
  if (t.earnings || pv.earnings) {
    const de = delta(t.earnings, pv.earnings);
    out.push(t.earnings
      ? { tone: 'good', icon: 'coins', text: `You earned ${fmt(t.earnings, true)} from lessons in ${period}${cmp && pv.earnings ? `, ${de.tone === 'up' ? 'up' : de.tone === 'down' ? 'down' : 'level at'} ${de.text.replace(/^[+-]/, '')} on the period before.` : '.'}` }
      : { tone: 'warn', icon: 'coins', text: `No confirmed payments in ${period}.` });
  }
  if (tc.pending_amount) out.push({ tone: 'warn', icon: 'clock', text: `${fmt(tc.pending_amount, true)} in payments is waiting for Eschool to confirm.` });
  if (tc.requests) out.push({ tone: 'warn', icon: 'mail', text: `${tc.requests} lesson request${tc.requests === 1 ? ' is' : 's are'} waiting for your answer. Families choose teachers who reply fast.`, act: ['Answer now', 'teacher-requests'] });
  if (t.lessons) out.push({ tone: 'good', icon: 'users', text: `You taught ${t.lessons} lesson${t.lessons === 1 ? '' : 's'} (${t.hours} h) in ${period}.` });
  const noneLeft = tc.learners.filter((l) => l.status === 'active' && !l.left && !l.booked);
  if (noneLeft.length) out.push({ tone: 'warn', icon: 'fileText', text: `${noneLeft.length} learner${noneLeft.length === 1 ? ' has' : 's have'} no paid lessons left: ${noneLeft.slice(0, 3).map((l) => l.name).join(', ')}. They need to pay for more before you can book.` });
  const toBook = tc.learners.reduce((a, l) => a + (l.status === 'active' ? l.left : 0), 0);
  if (toBook) out.push({ tone: '', icon: 'calendar', text: `${toBook} paid lesson${toBook === 1 ? ' is' : 's are'} not booked yet. Book ${toBook === 1 ? 'it' : 'them'} so you can teach and get paid.`, act: ['Book', 'teacher-requests'] });
  if (tc.waiting_payment) out.push({ tone: '', icon: 'coins', text: `${tc.waiting_payment} famil${tc.waiting_payment === 1 ? 'y has' : 'ies have'} accepted lessons but not paid yet.` });
  if (tc.sessions_missed) out.push({ tone: 'warn', icon: 'xCircle', text: `${tc.sessions_missed} lesson${tc.sessions_missed === 1 ? ' was' : 's were'} missed in ${period}. Missed lessons are not paid.` });
  let hb = -1, hd = 0, hh = 0;
  d.heatmap.forEach((row, di) => row.forEach((v, h) => { if (v > hb) { hb = v; hd = di; hh = h; } }));
  if (hb > 0) out.push({ tone: '', icon: 'clock', text: `You teach most on ${['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'][hd]} around ${String(hh).padStart(2, '0')}:00.` });
  const unreplied = d.reviews.count - d.reviews.replied;
  if (unreplied > 0) out.push({ tone: 'warn', icon: 'message', text: `${unreplied} review${unreplied === 1 ? ' has' : 's have'} no reply yet. Reply to build trust with families.`, act: ['Reply', 'teacher-profile'] });
  if (d.live.held_period) out.push({ tone: '', icon: 'video', text: `${d.live.held_period} live class${d.live.held_period === 1 ? '' : 'es'} held, about ${d.live.avg_viewers || 0} learners each.` });
  if (!tc.learners.length && !tc.requests) out.push({ tone: 'warn', icon: 'user', text: 'No one has hired you yet. Complete your teaching profile (subjects, price and times) so parents and learners can find you.', act: ['Teaching profile', 'teacher-profile'] });
  const BG = { good: palette.mint, warn: palette.butter, '': palette.paper };
  return (
    <>
      <SectionTitle title="Highlights" />
      <Surface style={{ padding: 12, gap: 8 }}>
        {out.length ? out.slice(0, 8).map((h, i) => (
          <View key={i} style={[styles.hl, { backgroundColor: BG[h.tone] }]} testID="highlight">
            <Icon name={h.icon} size={17} color={palette.ink} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.hlText}>{h.text}</Text>
              {h.act ? <Text style={styles.link} onPress={() => go(h.act![1])} accessibilityRole="link">{h.act[0]}</Text> : null}
            </View>
          </View>
        )) : <Text style={styles.meta}>Not much activity yet. When parents or learners hire you and you teach lessons, your highlights will appear here.</Text>}
      </Surface>
    </>
  );
}

function Learners({ d }: { d: Data }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const ql = q.trim().toLowerCase();
  const rows = d.teaching.learners.filter((l) => !ql || `${l.name} ${l.subject}`.toLowerCase().includes(ql)).sort((a, b) => b.left - a.left || b.taught - a.taught);
  const shown = all ? rows : rows.slice(0, 8);
  const ST: Record<string, [string, string]> = { active: ['Active', '#047857'], accepted: ['Waiting to pay', '#B45309'], ended: ['Ended', palette.inkMuted] };
  return (
    <>
      <SectionTitle title="Learners you teach" action="Lessons & requests" onAction={() => go('teacher-requests')} />
      <Text style={[styles.meta, { marginBottom: 8 }]}>Everyone who hired you, how many lessons they paid for, and how many are left to book.</Text>
      <View style={styles.search}>
        <Icon name="search" size={17} color={palette.inkMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search by name or subject" placeholderTextColor={palette.inkFaint} style={styles.searchInput} accessibilityLabel="Search learners" />
      </View>
      <Surface>
        {shown.length ? shown.map((l, i) => {
          const [label, color] = ST[l.status] ?? [l.status, palette.inkMuted];
          return (
            <View key={`${l.name}-${i}`} style={[styles.row, i > 0 && styles.divider]}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.title} numberOfLines={1}>{l.name}</Text>
                <Text style={styles.meta}>{l.subject}{l.since ? ` · since ${when(l.since)}` : ''} · {l.self_paid ? 'The learner pays' : 'Their parent pays'}</Text>
                <Text style={styles.meta}>Paid for {l.paid} · taught {l.taught} · booked {l.booked} · {l.status === 'active' && !l.left && !l.booked ? '0 left: needs to pay' : `${l.left} left to book`}</Text>
              </View>
              <Text style={[styles.status, { color }]}>{label}</Text>
            </View>
          );
        }) : <Text style={[styles.meta, { padding: 16 }]}>{ql ? `No learners match "${q.trim()}".` : 'No learners yet. When a parent or a learner hires you, they show here.'}</Text>}
      </Surface>
      {rows.length > 8 ? <View style={{ flexDirection: 'row', marginTop: 8 }}><PillButton label={all ? 'Show 8' : `Show all ${rows.length} learners`} tone="quiet" onPress={() => setAll(!all)} /></View> : null}
    </>
  );
}

function Heat({ d }: { d: Data }) {
  const blocks = d.heatmap.map((row) => Array.from({ length: 12 }, (_, i) => (row[i * 2] || 0) + (row[i * 2 + 1] || 0)));
  const max = Math.max(1, ...blocks.flat());
  return (
    <>
      <SectionTitle title="When you teach" />
      <Surface style={{ padding: 14, gap: 4 }}>
        <Text style={[styles.meta, { marginBottom: 6 }]}>Lessons taught and booked in this period, by day and time (East Africa Time).</Text>
        <View style={{ flexDirection: 'row', paddingLeft: 36 }}>
          {Array.from({ length: 12 }, (_, i) => <Text key={i} style={styles.hh}>{i % 2 ? '' : String(i * 2).padStart(2, '0')}</Text>)}
        </View>
        {blocks.map((row, di) => (
          <View key={di} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Text style={styles.hd}>{DAYS[di]}</Text>
            {row.map((v, i) => (
              <View key={i} style={[styles.cell, v ? { backgroundColor: palette.blue, opacity: 0.18 + (v / max) * 0.82 } : null]}
                accessibilityLabel={`${DAYS[di]} ${String(i * 2).padStart(2, '0')}:00: ${v} lesson${v === 1 ? '' : 's'}`} />
            ))}
          </View>
        ))}
      </Surface>
    </>
  );
}

function BarList({ list, showPct }: { list: { name: string; count: number }[]; showPct?: boolean }) {
  const max = Math.max(1, ...list.map((x) => x.count));
  const sum = list.reduce((s, x) => s + x.count, 0);
  return (
    <View style={{ gap: 8 }}>
      {list.map((x) => (
        <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[styles.meta, { width: 90 }]} numberOfLines={1}>{x.name}</Text>
          <View style={{ flex: 1 }}><Bar value={(x.count / max) * 100} /></View>
          <Text style={styles.metaBold}>{x.count}{showPct ? ` · ${pct(x.count, sum)}%` : ''}</Text>
        </View>
      ))}
    </View>
  );
}

function Audience({ d }: { d: Data }) {
  const py = d.teaching.payers;
  const total = py.parents + py.learners;
  const a = d.audience;
  return (
    <>
      <SectionTitle title="Who pays you" />
      <Surface style={{ padding: 14, gap: 10 }}>
        <Text style={styles.meta}>Confirmed payments, all time.</Text>
        {total ? (
          <>
            <View style={styles.split}>
              {py.parents ? <View style={{ flex: py.parents, backgroundColor: palette.blue }} /> : null}
              {py.learners ? <View style={{ flex: py.learners, backgroundColor: palette.teal }} /> : null}
            </View>
            {py.parents ? <Text style={styles.meta}><Text style={{ color: palette.blue }}>●</Text> Parents <Text style={styles.metaBold}>{fmt(py.parents, true)}</Text> ({pct(py.parents, total)}%)</Text> : null}
            {py.learners ? <Text style={styles.meta}><Text style={{ color: palette.teal }}>●</Text> Learners paying for themselves <Text style={styles.metaBold}>{fmt(py.learners, true)}</Text> ({pct(py.learners, total)}%)</Text> : null}
          </>
        ) : <Text style={styles.meta}>No confirmed payments yet.</Text>}
        <Text style={[styles.metaBold, { marginTop: 6 }]}>Where your learners are</Text>
        {a.countries.length ? <BarList list={a.countries} /> : <Text style={styles.meta}>No learners yet.</Text>}
      </Surface>
      <SectionTitle title="Learners by grade" />
      <Surface style={{ padding: 14, gap: 10 }}>
        <Text style={styles.meta}>From the grade your learners set on their profile.</Text>
        {a.grades.length ? <BarList list={a.grades} showPct /> : <Text style={styles.meta}>No grades yet.</Text>}
      </Surface>
    </>
  );
}

function Live({ d, range }: { d: Data; range: Range }) {
  const lv = d.live;
  const ended = lv.classes.filter((c) => c.state === 'ended').slice(0, 10).reverse();
  const max = Math.max(1, ...ended.map((c) => c.viewers));
  return (
    <>
      <SectionTitle title="Live classes" action="Live classes" onAction={() => go('teacher-live')} />
      <View style={styles.strip}>
        {([[String(lv.held_period), `Classes in ${RANGE_TEXT[range]}`], [lv.minutes_period >= 60 ? `${(lv.minutes_period / 60).toFixed(1)} h` : `${lv.minutes_period} min`, 'Time live'],
          [lv.avg_viewers != null ? String(lv.avg_viewers) : '–', 'Learners per class'], [String(d.all_time.best_peak), 'Most at once, ever']] as const).map(([v, l]) => (
          <View key={l} style={styles.stripItem}><Text style={styles.stripNum}>{v}</Text><Text style={styles.meta}>{l}</Text></View>
        ))}
      </View>
      <Surface style={{ padding: 14, gap: 10, marginTop: 10 }}>
        <Text style={styles.metaBold}>Learners per class · your last ten classes</Text>
        {ended.length ? (
          <View style={styles.cols}>
            {ended.map((c, i) => (
              <View key={i} style={styles.colWrap} accessible accessibilityLabel={`${c.title}: ${c.viewers} learners`}>
                <Text style={styles.colVal}>{c.viewers}</Text>
                <View style={[styles.col, { height: `${Math.max(4, (c.viewers / max) * 100)}%` }]} />
              </View>
            ))}
          </View>
        ) : <Text style={styles.meta}>No finished live classes yet.</Text>}
        <Text style={[styles.metaBold, { marginTop: 6 }]}>Class history</Text>
        {lv.classes.length ? lv.classes.slice(0, 8).map((c, i) => (
          <View key={i} style={[styles.rowTight, i > 0 && styles.divider]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>{c.title}</Text>
              <Text style={styles.meta}>{when(c.start)}{c.minutes ? ` · ${c.minutes} min` : ''}{c.state === 'live' ? ' · Live now' : c.state === 'ended' ? '' : ' · Upcoming'}</Text>
            </View>
            <Text style={styles.meta}><Text style={styles.metaBold}>{c.viewers}</Text> joined · {c.peak} at once · {c.chat} chat</Text>
          </View>
        )) : <Text style={styles.meta}>No live classes yet.</Text>}
      </Surface>
    </>
  );
}

function Reviews({ d }: { d: Data }) {
  const r = d.reviews;
  const max = Math.max(1, ...Object.values(r.dist || {}));
  return (
    <>
      <SectionTitle title="Reviews" action="Reply to reviews" onAction={() => go('teacher-profile')} />
      <Surface style={{ padding: 14, gap: 10 }}>
        {!r.ratings ? (
          <Text style={styles.meta}>No ratings yet: 0.0 out of 5. Parents and learners rate you on your profile, after live classes and after private lessons.</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
              <View style={{ alignItems: 'center', width: 90 }}>
                <Text style={styles.big}>{r.avg.toFixed(1)}</Text>
                <Text style={styles.meta}>{r.ratings} rating{r.ratings === 1 ? '' : 's'}{r.count ? ` · ${pct(r.replied, r.count)}% replied` : ''}</Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                {[5, 4, 3, 2, 1].map((s) => (
                  <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[styles.meta, { width: 28 }]}>{s} ★</Text>
                    <View style={{ flex: 1 }}><Bar value={((r.dist[s] || 0) / max) * 100} color="#f59e0b" /></View>
                    <Text style={styles.metaBold}>{r.dist[s] || 0}</Text>
                  </View>
                ))}
              </View>
            </View>
            {r.recent.map((v, i) => (
              <View key={i} style={[styles.rowTight, styles.divider, { flexDirection: 'column', alignItems: 'stretch', gap: 2 }]}>
                <Text style={styles.title}>{v.name} <Text style={{ color: fgc('#f59e0b') }}>{'★'.repeat(v.stars)}</Text></Text>
                <Text style={styles.meta}>{v.role === 'parent' ? 'Parent' : 'Learner'} · {when(v.at)} · {v.replied ? 'Replied' : 'No reply'}</Text>
                {v.comment ? <Text style={styles.body}>{v.comment}</Text> : null}
              </View>
            ))}
          </>
        )}
      </Surface>
    </>
  );
}

function Payments({ d, range }: { d: Data; range: Range }) {
  const t = d.teaching;
  const ST: Record<string, [string, string]> = { confirmed: ['Confirmed', '#047857'], pending: ['Being checked', '#B45309'], rejected: ['Not confirmed', '#B91C1C'], cancelled: ['Cancelled', palette.inkMuted] };
  return (
    <>
      <SectionTitle title="Payments for your lessons" action="Your price" onAction={() => go('teacher-settings')} />
      <Text style={[styles.meta, { marginBottom: 8 }]}>What parents and learners paid for lessons with you. Eschool checks each payment before it counts.</Text>
      <View style={styles.strip}>
        {([[fmt(d.totals.earnings, true), `Earned in ${RANGE_TEXT[range]}`], [fmt(t.earned_total, true), 'Earned all time'], [fmt(t.pending_amount, true), 'Being checked'], [String(d.totals.lessons_paid), `Lessons paid for in ${RANGE_TEXT[range]}`]] as const).map(([v, l]) => (
          <View key={l} style={styles.stripItem}><Text style={styles.stripNum} numberOfLines={1} adjustsFontSizeToFit>{v}</Text><Text style={styles.meta}>{l}</Text></View>
        ))}
      </View>
      <Surface style={{ marginTop: 10 }}>
        {t.payments.length ? t.payments.map((p, i) => {
          const [label, color] = ST[p.status] ?? [p.status, palette.inkMuted];
          return (
            <View key={i} style={[styles.row, i > 0 && styles.divider]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title} numberOfLines={1}>{p.child} · {p.subject}</Text>
                <Text style={styles.meta}>{p.family} · {p.sessions} session{p.sessions === 1 ? '' : 's'} · {when(p.at)}</Text>
                <Text style={[styles.status, { color, alignSelf: 'flex-start' }]}>{label}</Text>
              </View>
              <Text style={styles.metaBold}>{fmt(p.amount, true)}</Text>
            </View>
          );
        }) : <Text style={[styles.meta, { padding: 16 }]}>No payments yet. When a parent or a learner pays for lessons with you, it shows here.</Text>}
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  chipsRow: { paddingHorizontal: 24, gap: 6, paddingVertical: 14 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  chipText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  mchip: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.paper, justifyContent: 'center' },
  mchipOn: { backgroundColor: palette.blueSoft },
  title: { fontFamily: font.textBold, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  metaBold: { fontFamily: font.textBold, fontSize: 13, lineHeight: 18, color: palette.ink },
  body: { ...type.body, fontSize: 14, lineHeight: 20 },
  link: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  big: { fontFamily: font.textHeavy, fontSize: 26, color: palette.ink },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  kpi: { width: '47%', flexGrow: 1, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 4 },
  kpiOn: { borderColor: palette.blue, backgroundColor: '#F7F9FF' },
  kpiHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kpiLabel: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted, flex: 1 },
  kpiValue: { fontFamily: font.textHeavy, fontSize: 20, color: palette.ink },
  delta: { fontFamily: font.textBold, fontSize: 12, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  chartEmpty: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 24 },
  axis: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legLine: { width: 16, height: 3, borderRadius: 2 },
  hl: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, alignItems: 'flex-start' },
  hlText: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong, marginBottom: 10 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowTight: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  status: { fontFamily: font.textBold, fontSize: 12.5 },
  hh: { flex: 1, fontFamily: font.textSemi, fontSize: 10, color: palette.inkMuted },
  hd: { width: 33, fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  cell: { flex: 1, aspectRatio: 1, borderRadius: 4, backgroundColor: palette.paper },
  split: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: palette.paper },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stripItem: { width: '47%', flexGrow: 1, padding: 12, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  stripNum: { fontFamily: font.textHeavy, fontSize: 18, color: palette.ink },
  cols: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 110 },
  colWrap: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 3 },
  colVal: { fontFamily: font.textBold, fontSize: 11, color: palette.inkSoft },
  col: { width: '80%', borderRadius: 6, backgroundColor: palette.blue },
  foot: { flexDirection: 'row', gap: 8, marginTop: 20, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
});
