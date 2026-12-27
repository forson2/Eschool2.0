import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AskSheet, Empty, Head, Kpi, KpiGrid, Loading, Problem, Row, Tag, s as a, type Ask } from '@/components/admin/parts';
import { tap } from '@/components/auth/Buttons';
import { PillButton } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { FormField, Pill, SettingsPage, Sheet, ToggleRow, useToast, styles as kit } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { errText, num, useAdmin, useAdminSend } from '@/lib/admin';

type Day = { day: string; in_month: boolean; past: boolean; today: boolean; takers: number; avg: number | null; quiz: { title: string; status: string; n: number } | null };
type Career = { key: string; name: string; area: string; learners: number; last_featured: string | null };
type Week = { week: string; career: { key: string; name: string; area_label: string }; planned: boolean; note: string; learners: number; missions_planned: number };
type Setting = { on: boolean; at?: string; days?: number };
type Overview = {
  month: string; today: string; days: Day[]; careers: Career[]; queue: Week[];
  kpis: { learners: number; active: number; yesterday_takers: number; yesterday_pct: number; yesterday_avg: number | null; planned_30: number; gaps_30: number; next_gap: string | null; drafts_30: number; admin_questions: number; career_now: { name: string } };
  series: { day: string; takers: number; pct: number; planned: boolean }[];
  settings: Record<'remind_ready' | 'remind_evening' | 'remind_last' | 'remind_parents', Setting>;
};
type Question = { id?: number; question: string; options: string[]; correct: number; why: string; course?: string; module?: string; source?: string; by?: string; grade?: string; difficulty?: string };
type DayDetail = {
  day: string; quiz: { title: string; status: string; pass_pct: number; questions: Question[] } | null;
  results: { takers: number; passed: number; avg: number | null; per_question: { right: number | null; answers: number }[] } | null; all_takers: number; locked: boolean;
};

const addMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * The Learning planner (the old /admin-planner): the Daily Quiz for every day (a month calendar: planned, draft,
 * or left to the automatic quiz from each learner's courses; how many took it), planning a day from the questions
 * admins wrote (and writing new ones), publishing drafts, the career of each week, and the daily quiz reminders.
 * Picking questions from inside the course files needs the course pages, so that stays on the website.
 */
export default function Planner() {
  const [month, setMonth] = useState('');
  const { data: d, error, load, refresh, refreshing } = useAdmin<Overview>(`/api/admin/planner/overview${month ? `?month=${month}` : ''}`);
  const send = useAdminSend();
  const toast = useToast();
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const k = d?.kpis;
  const cur = d?.month ?? month;
  const done = async (t: string) => {
    toast.show(t);
    await load();
  };

  return (
    <SettingsPage title="Learning planner" refreshing={refreshing} onRefresh={refresh}>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {k && d ? (
        <>
          <KpiGrid>
            <Kpi label="Took yesterday’s quiz" value={`${k.yesterday_pct}%`} sub={`${num(k.yesterday_takers)} of ${num(k.learners)} learners${k.yesterday_avg !== null ? ` · ${k.yesterday_avg}% average` : ''}`} />
            <Kpi label="Planned, next 30 days" value={num(k.planned_30)} sub={`${num(k.gaps_30)} days automatic${k.drafts_30 ? ` · ${k.drafts_30} drafts` : ''}`} tone={k.drafts_30 ? 'amber' : undefined} />
            <Kpi label="Next automatic day" value={k.next_gap ? shortDay(k.next_gap) : '–'} sub="learners get a quiz from their own courses" />
            <Kpi label="Career this week" value={k.career_now?.name ?? '–'} sub={`${num(k.admin_questions)} questions written by admins`} />
          </KpiGrid>

          <View style={st.monthRow}>
            <Pressable onPress={() => setMonth(addMonth(cur, -1))} accessibilityRole="button" accessibilityLabel="Month before" style={st.nav}>
              <Icon name="chevronLeft" size={20} color={palette.ink} />
            </Pressable>
            <Text style={st.monthText}>{monthName(cur)}</Text>
            <Pressable onPress={() => setMonth(addMonth(cur, 1))} accessibilityRole="button" accessibilityLabel="Next month" style={st.nav}>
              <Icon name="chevronRight" size={20} color={palette.ink} />
            </Pressable>
          </View>
          <View style={[a.card, { padding: 10 }]}>
            <View style={st.week}>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <Text key={w} style={st.wd}>{w}</Text>)}
            </View>
            <View style={st.grid}>
              {d.days.map((x) => {
                const tone = x.quiz ? (x.quiz.status === 'draft' ? 'draft' : 'ready') : x.past ? 'past' : 'auto';
                return (
                  <Pressable
                    key={x.day}
                    testID={`pday-${x.day}`}
                    onPress={() => {
                      tap('light');
                      setOpenDay(x.day);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${dayName(x.day)}: ${x.quiz ? `${x.quiz.title}, ${x.quiz.status === 'draft' ? 'draft' : 'planned'}` : 'automatic quiz'}${x.takers ? `, ${x.takers} took it` : ''}`}
                    style={[st.cell, !x.in_month && { opacity: 0.35 }, st[`c_${tone}` as const], x.today && st.today]}
                  >
                    <Text style={[st.num, x.today && { color: palette.blue }]}>{Number(x.day.slice(8))}</Text>
                    <View style={[st.dot, { backgroundColor: tone === 'ready' ? palette.teal : tone === 'draft' ? palette.amber : 'transparent' }]} />
                    {x.takers ? <Text style={st.takers}>{x.takers}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
            <View style={st.legend}>
              <Legend color={palette.teal} label="Planned" />
              <Legend color={palette.amber} label="Draft" />
              <Legend color={palette.lineStrong} label="Automatic" />
              <Text style={a.muted}>Number: learners who took it</Text>
            </View>
          </View>
          {k.drafts_30 ? (
            <View style={{ alignItems: 'flex-start', marginTop: 10 }}>
              <PillButton label={`Publish ${k.drafts_30} ${k.drafts_30 === 1 ? 'draft' : 'drafts'}`} onPress={() => setAsk({
                title: 'Publish every draft from today on?',
                message: 'Learners get them on their days.',
                confirm: 'Publish',
                run: async () => {
                  await send('/api/admin/planner/publish', {});
                  await done('Published.');
                },
              })} />
            </View>
          ) : null}

          <Head title="Taking part, last 14 days" />
          <View style={[a.card, { padding: 14 }]}>
            <View style={st.bars}>
              {d.series.map((x) => (
                <View key={x.day} style={st.barCol} accessible accessibilityLabel={`${shortDay(x.day)}: ${x.pct}% took it`}>
                  <View style={[st.bar, { height: Math.max(3, x.pct * 0.9), backgroundColor: x.planned ? palette.teal : palette.blue }]} />
                </View>
              ))}
            </View>
            <View style={st.between}>
              <Text style={a.muted}>{d.series[0] ? shortDay(d.series[0].day) : ''}</Text>
              <Text style={a.muted}>Green: planned days</Text>
              <Text style={a.muted}>{d.series.length ? shortDay(d.series[d.series.length - 1].day) : ''}</Text>
            </View>
          </View>

          <Head title="Career of the week" />
          <View style={a.card}>
            {d.queue.map((w, i) => (
              <Row
                key={w.week}
                first={i === 0}
                testID={`pweek-${w.week}`}
                icon="briefcase"
                iconBg={palette.mint}
                title={w.career.name}
                meta={`Week of ${shortDay(w.week)} · ${w.career.area_label}${w.note ? ` · ${w.note}` : ''}`}
                right={<Tag label={w.planned ? 'Chosen' : 'Automatic'} tone={w.planned ? 'green' : 'grey'} />}
                onPress={() =>
                  setAsk({
                    title: `Career for the week of ${shortDay(w.week)}`,
                    message: 'Learners see it on their Career page all week.',
                    fields: [
                      { key: 'career', kind: 'choice', label: 'Career', value: w.career.key, options: d.careers.map((c) => ({ value: c.key, label: c.name })) },
                      { key: 'note', kind: 'text', label: 'A note for learners (optional)', value: w.note ?? '', max: 300 },
                    ],
                    confirm: 'Save',
                    run: async (v) => {
                      await send(`/api/admin/planner/week/${w.week}`, { career_key: v.career, note: v.note?.trim() ?? '' }, 'PUT');
                      await done('Career saved.');
                    },
                  })
                }
              />
            ))}
          </View>

          <Head title="Daily quiz reminders" />
          <Reminders settings={d.settings} onSave={async (body) => { try { await send('/api/admin/planner/settings', body, 'PUT'); await done('Reminders saved.'); } catch (e) { toast.show(errText(e, 'save the reminders'), true); } }} />
        </>
      ) : null}
      <DaySheet day={openDay} today={d?.today ?? ''} onClose={() => setOpenDay(null)} onChanged={(t) => void done(t)} />
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={a.muted}>{label}</Text>
    </View>
  );
}

function Reminders({ settings, onSave }: { settings: Overview['settings']; onSave: (b: Record<string, Setting>) => Promise<void> }) {
  const rows: { key: keyof Overview['settings']; title: string; desc: (s: Setting) => string }[] = [
    { key: 'remind_ready', title: 'Today’s quiz is ready', desc: (s) => `In the morning at ${s.at}` },
    { key: 'remind_evening', title: 'Evening reminder', desc: (s) => `At ${s.at} to learners who haven’t taken it` },
    { key: 'remind_last', title: 'Last chance', desc: (s) => `At ${s.at}, before the quiz closes` },
    { key: 'remind_parents', title: 'Tell parents', desc: (s) => `When their child missed ${s.days} days in a row` },
  ];
  return (
    <View style={[a.card, { paddingHorizontal: 14 }]}>
      {rows.map((r) => (
        <ToggleRow key={r.key} title={r.title} desc={r.desc(settings[r.key])} value={!!settings[r.key]?.on} onChange={(on) => void onSave({ [r.key]: { ...settings[r.key], on } })} />
      ))}
    </View>
  );
}

/** One day: its quiz and how learners did, and planning it. */
function DaySheet({ day, today, onClose, onChanged }: { day: string | null; today: string; onClose: () => void; onChanged: (t: string) => void }) {
  const { data, load } = useAdmin<DayDetail>(day ? `/api/admin/planner/day/${day}` : null);
  const send = useAdminSend();
  const [planning, setPlanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const q = data && data.day === day ? data.quiz : null;
  const future = !!day && day >= today;
  const after = async (t: string) => {
    onChanged(t);
    await load();
  };
  return (
    <>
      <Sheet visible={!!day && !planning} onClose={onClose} title={day ? dayName(day) : ''}>
        <ScrollView style={{ maxHeight: 460 }}>
          {!data || data.day !== day ? <Loading /> : q ? (
            <View style={{ gap: 8 }}>
              <View style={st.between}>
                <Text style={a.rowTitle}>{q.title}</Text>
                <Tag label={q.status === 'draft' ? 'Draft' : 'Planned'} tone={q.status === 'draft' ? 'amber' : 'green'} />
              </View>
              <Text style={a.muted}>{q.questions.length} questions · pass mark {q.pass_pct}%{data.results ? ` · ${data.results.takers} took it${data.results.avg !== null ? `, ${data.results.avg}% average` : ''}` : ''}</Text>
              {q.questions.map((x, i) => (
                <View key={i} style={st.q}>
                  <Text style={st.qText}>{i + 1}. {x.question}</Text>
                  <Text style={a.muted}>Answer: {x.options[x.correct]}{data.results?.per_question?.[i]?.right != null ? ` · ${data.results.per_question[i].right}% got it right` : ''}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={a.body}>Not planned. Each learner gets an automatic quiz from their own courses.{data.all_takers ? ` ${data.all_takers} took it.` : ''}</Text>
          )}
          {err ? <Text style={a.err}>{err}</Text> : null}
        </ScrollView>
        {future ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            <PillButton testID="pday-plan" label={q ? 'Change it' : 'Plan this day'} onPress={() => setPlanning(true)} />
            {q?.status === 'draft' ? (
              <PillButton label="Publish" tone="soft" onPress={async () => { try { await send('/api/admin/planner/publish', { days: [day] }); await after('Published.'); } catch (e) { setErr(errText(e, 'publish it')); } }} />
            ) : null}
            {q ? (
              <PillButton label="Back to automatic" tone="danger" onPress={async () => { try { await send(`/api/admin/planner/day/${day}`, undefined, 'DELETE'); await after('This day is automatic again.'); } catch (e) { setErr(errText(e, 'change it')); } }} />
            ) : null}
          </View>
        ) : null}
      </Sheet>
      {planning && day ? <PlanSheet day={day} quiz={q} onClose={() => setPlanning(false)} onSaved={async (t) => { setPlanning(false); await after(t); }} /> : null}
    </>
  );
}

/** Plan a day's quiz from the questions admins wrote, or write a new question. */
function PlanSheet({ day, quiz, onClose, onSaved }: { day: string; quiz: DayDetail['quiz']; onClose: () => void; onSaved: (t: string) => Promise<void> }) {
  const bank = useAdmin<{ questions: Question[] }>('/api/admin/planner/questions');
  const send = useAdminSend();
  const [title, setTitle] = useState(quiz?.title ?? 'Daily Quiz');
  const [pass, setPass] = useState(String(quiz?.pass_pct ?? 60));
  const [chosen, setChosen] = useState<Question[]>(quiz?.questions ?? []);
  const [draft, setDraft] = useState(false);
  const [writing, setWriting] = useState(false);
  const [nq, setNq] = useState({ question: '', options: ['', '', '', ''], correct: 0, why: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const has = (x: Question) => chosen.some((c) => c.question === x.question);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await send(`/api/admin/planner/day/${day}`, {
        title: title.trim(), pass_pct: Number(pass) || 60, status: draft ? 'draft' : 'ready', courses: [], grades: [], countries: [],
        questions: chosen.map((x) => ({ question: x.question, options: x.options, correct: x.correct, why: x.why, course: x.course ?? '', module: x.module ?? '', source: x.source ?? 'admin' })),
      }, 'PUT');
      await onSaved(draft ? 'Saved as a draft.' : 'Planned.');
    } catch (e) {
      setErr(errText(e, 'save the quiz'));
    }
    setBusy(false);
  };
  const addQuestion = async () => {
    setErr(null);
    const options = nq.options.map((o) => o.trim()).filter(Boolean);
    try {
      await send('/api/admin/planner/questions', { question: nq.question.trim(), options, correct: Math.min(nq.correct, options.length - 1), why: nq.why.trim() });
      setChosen((c) => [...c, { question: nq.question.trim(), options, correct: Math.min(nq.correct, options.length - 1), why: nq.why.trim(), source: 'admin' }]);
      setNq({ question: '', options: ['', '', '', ''], correct: 0, why: '' });
      setWriting(false);
      await bank.load();
    } catch (e) {
      setErr(errText(e, 'save the question'));
    }
  };

  return (
    <Sheet visible onClose={onClose} title={`Plan ${dayName(day)}`}>
      <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
        {writing ? (
          <>
            <FormField label="Question" value={nq.question} onChangeText={(t) => setNq({ ...nq, question: t })} multiline max={500} />
            {nq.options.map((o, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable onPress={() => setNq({ ...nq, correct: i })} accessibilityRole="radio" accessibilityState={{ checked: nq.correct === i }} accessibilityLabel={`Answer ${i + 1} is correct`} style={[st.radio, nq.correct === i && st.radioOn]}>
                  {nq.correct === i ? <Icon name="check" size={12} color="#fff" stroke={3} /> : null}
                </Pressable>
                <View style={{ flex: 1 }}>
                  <FormField label={`Answer ${i + 1}${nq.correct === i ? ' (correct)' : ''}`} value={o} onChangeText={(t) => setNq({ ...nq, options: nq.options.map((x, j) => (j === i ? t : x)) })} max={200} />
                </View>
              </View>
            ))}
            <FormField label="Why it’s right (optional)" value={nq.why} onChangeText={(t) => setNq({ ...nq, why: t })} max={300} />
            {err ? <Text style={a.err}>{err}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <PillButton label="Save question" disabled={nq.question.trim().length < 3 || nq.options.filter((o) => o.trim()).length < 2} onPress={() => void addQuestion()} />
              <PillButton label="Back" tone="quiet" onPress={() => setWriting(false)} />
            </View>
          </>
        ) : (
          <>
            <FormField label="Title" value={title} onChangeText={setTitle} max={80} />
            <FormField label="Pass mark (%)" value={pass} onChangeText={(t) => setPass(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" hint="Between 20 and 100." />
            <Text style={kit.fieldLabel}>Questions in this quiz · {chosen.length}</Text>
            {chosen.map((x, i) => (
              <View key={i} style={[st.q, { flexDirection: 'row', gap: 8 }]}>
                <Text style={[st.qText, { flex: 1 }]}>{i + 1}. {x.question}</Text>
                <Pressable onPress={() => setChosen((c) => c.filter((_, j) => j !== i))} hitSlop={8} accessibilityRole="button" accessibilityLabel="Take this question out">
                  <Icon name="x" size={16} color={palette.inkMuted} />
                </Pressable>
              </View>
            ))}
            {!chosen.length ? <Text style={a.muted}>Choose questions below or write a new one.</Text> : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, marginBottom: 6 }}>
              <Text style={kit.fieldLabel}>Questions admins wrote</Text>
              <PillButton testID="plan-write" label="Write one" tone="soft" onPress={() => setWriting(true)} />
            </View>
            {(bank.data?.questions ?? []).map((x) => (
              <Pressable
                key={x.id}
                onPress={() => setChosen((c) => (has(x) ? c.filter((y) => y.question !== x.question) : [...c, x]))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: has(x) }}
                style={[st.q, { flexDirection: 'row', gap: 10, alignItems: 'center' }]}
              >
                <View style={[a.box, has(x) && a.boxOn]}>{has(x) ? <Icon name="check" size={13} color="#fff" stroke={3} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={st.qText}>{x.question}</Text>
                  <Text style={a.muted}>Answer: {x.options[x.correct]}{x.by ? ` · by ${x.by}` : ''}</Text>
                </View>
              </Pressable>
            ))}
            {bank.data && !bank.data.questions.length ? <Empty icon="pen" text="No questions written yet." /> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Pill label="Ready for learners" selected={!draft} onPress={() => setDraft(false)} />
              <Pill label="Save as draft" selected={draft} onPress={() => setDraft(true)} />
            </View>
            {err ? <Text style={a.err}>{err}</Text> : null}
          </>
        )}
      </ScrollView>
      {!writing ? (
        <View style={{ gap: 10, marginTop: 12 }}>
          <Pressable testID="plan-save" onPress={save} disabled={busy || !chosen.length} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue }, (busy || !chosen.length) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
            <Text style={kit.sheetBtnText}>{draft ? 'Save draft' : 'Plan this day'}</Text>
          </Pressable>
          <Pressable onPress={onClose} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, kit.sheetBtnQuiet, pressed && { opacity: 0.8 }]}>
            <Text style={[kit.sheetBtnText, { color: palette.ink }]}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
    </Sheet>
  );
}

const st = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  monthText: { fontFamily: font.display, fontSize: 19, color: palette.ink },
  nav: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  wd: { flex: 1, textAlign: 'center', fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted, paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3, alignItems: 'center', justifyContent: 'center', borderRadius: 12, gap: 2 },
  c_ready: { backgroundColor: palette.mint },
  c_draft: { backgroundColor: palette.butter },
  c_past: {},
  c_auto: {},
  today: { borderWidth: 2, borderColor: palette.blue },
  num: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  dot: { width: 6, height: 6, borderRadius: 3 },
  takers: { fontFamily: font.textSemi, fontSize: 10, color: palette.inkMuted },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 8, alignItems: 'center' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 96, gap: 4, marginBottom: 6 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  bar: { width: '70%', borderRadius: 4 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  q: { padding: 12, borderRadius: 12, backgroundColor: palette.paper, marginBottom: 8 },
  qText: { fontFamily: font.textSemi, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  radioOn: { backgroundColor: palette.teal, borderColor: palette.teal },
});
