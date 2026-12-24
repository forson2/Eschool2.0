import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AskSheet, Chips, Empty, Head, Kpi, KpiGrid, Loading, Problem, Row, SearchBox, Tag, s as a, type Ask } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { SettingsPage, useToast } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { ago, day, dayTime, kes, plural, useAdmin, useAdminSend } from '@/lib/admin';

type Summary = {
  currency: string; received: number; money_in_pending: number; held: number; held_lessons: number; owed: number; owed_teachers: number; next_pay_day: string;
  fee_due: number; share_pct: number; pay_day: number; auto: boolean; auto_ready: boolean; refunds_owed: number; refunds_count: number; missed: number;
  methods: { card: boolean; mpesa_code: boolean; mpesa_prompt: boolean; mpesa_payouts: boolean; stripe_payouts: boolean; webhook: boolean };
};
type MoneyItem = {
  kind: 'plan' | 'teaching'; id: number; payer: string; phone?: string; payer_email?: string; what: string; for: string; method?: string; amount: number;
  reference?: string; duplicate?: boolean; created_at: string; status: string; decided_by?: string; note?: string;
};
type Money = { items: MoneyItem[]; monthly: { month: string; plan: number; teaching: number }[] };
type Held = { id: number; parent: string; parent_id: number; teacher: string; teacher_id: number; learner: string; subject: string; price: number; paid: number; used: number; booked: number; left: number; held: number; status: string };
type PayoutTeacher = {
  teacher_id: number; name: string; subjects: string[]; taught: number; absent: number; waiting: number; gross: number; fee: number; net: number;
  phone: string | null; has_phone: boolean; stripe: boolean; stripe_started: boolean; can_auto: boolean; payouts: { status: string; net: number; reference?: string; note?: string }[];
};
type Payouts = { month: string; months: string[]; over: boolean; share_pct: number; auto_ready: boolean; currency: string; teachers: PayoutTeacher[] };
type Missed = { id: number; kind: 'check' | string; subject: string; starts_at: string; teacher: string; teacher_id: number; learner: string; parent: string; parent_id: number; price: number; why?: string; teacher_note?: string; parent_note?: string };
type Refund = { id: number; payer: string; payer_email: string; sessions: number; subject: string; teacher: string; learner: string; amount: number; created_at: string; status: string; note?: string; card?: boolean };
type TabKey = 'in' | 'held' | 'payouts' | 'missed' | 'refunds';

const monthName = (m: string) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? m : d.toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

/**
 * Payments (the old /admin-payments). Families pay Eschool; Eschool holds the money until each lesson happens, keeps
 * its share, and pays teachers each month. The money flow at the top, then the old page's tabs: money in (check an
 * M-Pesa code, confirm or reject), money held for lessons, teacher payouts (each lesson, mark paid with the code,
 * their M-Pesa number), missed lessons to decide, and refunds; and the payment settings.
 */
export default function Payments() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabKey>((['in', 'held', 'payouts', 'missed', 'refunds'].includes(params.tab ?? '') ? params.tab : 'in') as TabKey);
  const sum = useAdmin<Summary>('/api/admin/payouts/summary');
  const send = useAdminSend();
  const toast = useToast();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [n, setN] = useState(0);
  const s = sum.data;
  const cur = s?.currency ?? 'KES';
  const done = async (text: string) => {
    toast.show(text);
    await sum.load();
    setN((x) => x + 1);
  };

  return (
    <SettingsPage title="Payments" refreshing={sum.refreshing} onRefresh={() => { void sum.refresh(); setN((x) => x + 1); }}>
      {sum.error ? <Problem text={sum.error} onRetry={() => void sum.load()} /> : null}
      {s ? (
        <KpiGrid>
          <Kpi label="Money in" value={kes(s.received, cur)} sub={s.money_in_pending ? `${plural(s.money_in_pending, 'payment')} waiting to be checked` : 'All payments checked'} tone={s.money_in_pending ? 'red' : undefined} onPress={() => setTab('in')} selected={tab === 'in'} />
          <Kpi label="Held for lessons" value={kes(s.held, cur)} sub={`${plural(s.held_lessons, 'paid lesson')} still to happen`} onPress={() => setTab('held')} selected={tab === 'held'} />
          <Kpi label="Owed to teachers" value={kes(s.owed, cur)} sub={s.owed ? `${plural(s.owed_teachers, 'teacher')} · paid on ${day(s.next_pay_day)}` : 'Nothing owed right now'} onPress={() => setTab('payouts')} selected={tab === 'payouts'} />
          <Kpi label="Eschool’s share" value={kes(s.fee_due, cur)} sub={`${s.share_pct}% of taught lessons${s.refunds_owed ? ` · ${kes(s.refunds_owed, cur)} to refund` : ''}`} />
        </KpiGrid>
      ) : !sum.error ? <Loading /> : null}

      <View style={{ marginTop: 14 }}>
        <Chips
          testPrefix="pay"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'in', label: 'Money in', n: s?.money_in_pending || undefined },
            { key: 'held', label: 'Held for lessons' },
            { key: 'payouts', label: 'Teacher payouts' },
            { key: 'missed', label: 'Missed lessons', n: s?.missed || undefined, red: true },
            { key: 'refunds', label: 'Refunds', n: s?.refunds_count || undefined },
          ]}
        />
      </View>

      {tab === 'in' ? <MoneyIn key={`in${n}`} cur={cur} setAsk={setAsk} send={send} done={done} /> : null}
      {tab === 'held' ? <HeldTab key={`h${n}`} cur={cur} /> : null}
      {tab === 'payouts' ? <PayoutsTab key={`p${n}`} setAsk={setAsk} send={send} done={done} /> : null}
      {tab === 'missed' ? <MissedTab key={`m${n}`} cur={cur} setAsk={setAsk} send={send} done={done} /> : null}
      {tab === 'refunds' ? <RefundsTab key={`r${n}`} cur={cur} setAsk={setAsk} send={send} done={done} /> : null}

      {s ? (
        <>
          <Head title="Payment settings" />
          <View style={a.card}>
            <Row first title="Eschool’s share of each lesson" right={<Text style={st.val}>{s.share_pct}%</Text>} />
            <Row title="Teachers are paid on day" right={<Text style={st.val}>{s.pay_day} of each month</Text>} />
            <Row title="Send payouts automatically" right={<Tag label={s.auto ? (s.auto_ready ? 'On' : 'On, not set up') : 'Off'} tone={s.auto && s.auto_ready ? 'green' : 'grey'} />} />
            <Row
              title="Ways to pay"
              meta={`Card (Stripe) ${s.methods.card ? 'on' : 'off'}${s.methods.card && !s.methods.webhook ? ' (add STRIPE_WEBHOOK_SECRET)' : ''} · M-Pesa code ${s.methods.mpesa_code ? 'on' : 'off'} · M-Pesa prompt ${s.methods.mpesa_prompt ? 'on' : 'off'}`}
            />
          </View>
          <View style={{ alignItems: 'flex-start', marginTop: 10 }}>
            <PillButton
              testID="pay-settings"
              label="Change settings"
              tone="soft"
              onPress={() =>
                setAsk({
                  title: 'Payment settings',
                  message: 'New shares apply to payouts made from now on.',
                  fields: [
                    { key: 'share', kind: 'number', label: 'Eschool’s share (%)', value: String(s.share_pct), required: true },
                    { key: 'day', kind: 'number', label: 'Pay teachers on day (1 to 28)', value: String(s.pay_day), required: true },
                    { key: 'auto', kind: 'toggle', label: 'Send payouts automatically when it is set up', value: s.auto ? '1' : '' },
                  ],
                  confirm: 'Save',
                  run: async (v) => {
                    await send('/api/admin/payouts/settings', { share_pct: Number(v.share), pay_day: Number(v.day), auto: v.auto === '1' }, 'PUT');
                    await done('Saved.');
                  },
                })
              }
            />
          </View>
        </>
      ) : null}
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

type Send = ReturnType<typeof useAdminSend>;
type Common = { setAsk: (a: Ask) => void; send: Send; done: (t: string) => Promise<void> };

function MoneyIn({ cur, setAsk, send, done }: Common & { cur: string }) {
  const [status, setStatus] = useState('pending');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data: d, error, load, now } = useAdmin<Money>(`/api/admin/money?${new URLSearchParams({ status, kind, q: query })}`);
  const max = Math.max(1, ...(d?.monthly ?? []).map((m) => m.plan + m.teaching));
  return (
    <>
      <View style={{ gap: 10, marginTop: 12 }}>
        <Chips value={status} onChange={setStatus} items={[{ key: 'pending', label: 'Waiting to check' }, { key: 'confirmed', label: 'Confirmed' }, { key: 'rejected', label: 'Rejected' }, { key: 'all', label: 'All' }]} />
        <Chips value={kind} onChange={setKind} items={[{ key: '', label: 'Plans and lessons' }, { key: 'plan', label: 'Plans' }, { key: 'teaching', label: 'Lessons' }]} />
        <SearchBox value={q} onChange={setQ} placeholder="Search name, code or phone" />
      </View>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <View style={[a.card, { marginTop: 12 }]}>
          {d.items.length ? (
            d.items.map((it, i) => {
              const overdue = it.status === 'pending' && now - (new Date(it.created_at).getTime() || now) > 864e5;
              return (
                <View key={`${it.kind}-${it.id}`} style={[{ padding: 14, gap: 6 }, i > 0 && a.rule]} testID={`money-${it.kind}-${it.id}`}>
                  <View style={st.between}>
                    <Text style={[a.rowTitle, { flex: 1 }]}>{it.payer}</Text>
                    <Text style={st.amount}>{kes(it.amount, cur)}</Text>
                  </View>
                  <Text style={a.muted}>{it.what} · for {it.for}{it.method ? ` · ${it.method}` : ''}</Text>
                  <Text style={a.muted}>{[it.phone || it.payer_email, it.reference ? `code ${it.reference}` : '', dayTime(it.created_at)].filter(Boolean).join(' · ')}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <Tag label={it.status === 'pending' ? 'Waiting' : it.status === 'confirmed' ? 'Confirmed' : 'Rejected'} tone={it.status === 'pending' ? 'amber' : it.status === 'confirmed' ? 'green' : 'red'} />
                    {overdue ? <Tag label="Waiting more than a day" tone="red" /> : null}
                    {it.duplicate ? <Tag label="Code used twice" tone="red" /> : null}
                    {it.decided_by ? <Text style={a.muted}>by {it.decided_by}</Text> : null}
                  </View>
                  {it.note ? <Text style={a.muted}>{it.note}</Text> : null}
                  {it.status === 'pending' ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      <PillButton
                        testID={`confirm-${it.kind}-${it.id}`}
                        label="Confirm"
                        onPress={() =>
                          setAsk({
                            title: `Confirm ${kes(it.amount, cur)} from ${it.payer}?`,
                            message: `Check that code ${it.reference ?? ''} really arrived in the Eschool account first.`,
                            confirm: 'Yes, confirm',
                            run: async () => {
                              await send(`${it.kind === 'plan' ? '/api/admin/payments/' : '/api/admin/tutoring-payments/'}${it.id}`, { action: 'confirm', note: '' });
                              await done(`Confirmed. ${it.payer} has been told.`);
                            },
                          })
                        }
                      />
                      <PillButton
                        label="Reject"
                        tone="danger"
                        onPress={() =>
                          setAsk({
                            title: 'Reject this payment?',
                            message: `${it.payer} will see your reason.`,
                            fields: [{ key: 'reason', kind: 'multiline', label: 'Why (the family will see it)', required: true, max: 300 }],
                            confirm: 'Reject',
                            danger: true,
                            run: async (v) => {
                              await send(`${it.kind === 'plan' ? '/api/admin/payments/' : '/api/admin/tutoring-payments/'}${it.id}`, { action: 'reject', note: v.reason.trim() });
                              await done(`Rejected. ${it.payer} has been told.`);
                            },
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              );
            })
          ) : (
            <Empty icon="coins" text={status === 'pending' ? 'No payments waiting. When a family pays with an M-Pesa code, it shows here for you to check.' : 'No payments here.'} />
          )}
        </View>
      ) : null}
      {d?.monthly.length ? (
        <>
          <Head title="Confirmed each month" />
          <View style={[a.card, { padding: 14, gap: 10 }]}>
            {d.monthly.slice(-6).map((m) => (
              <View key={m.month} style={{ gap: 4 }}>
                <View style={st.between}>
                  <Text style={st.month}>{monthName(m.month)}</Text>
                  <Text style={st.amount}>{kes(m.plan + m.teaching, cur)}</Text>
                </View>
                <View style={st.track}>
                  <View style={{ width: `${(m.plan / max) * 100}%`, backgroundColor: palette.blue }} />
                  <View style={{ width: `${(m.teaching / max) * 100}%`, backgroundColor: palette.teal }} />
                </View>
              </View>
            ))}
            <Text style={a.muted}>Blue: plans · Green: lessons</Text>
          </View>
        </>
      ) : null}
    </>
  );
}

function HeldTab({ cur }: { cur: string }) {
  const { data: d, error, load } = useAdmin<{ held: Held[] }>('/api/admin/payouts/held');
  const total = (d?.held ?? []).reduce((s, h) => s + h.held, 0);
  return (
    <>
      <Text style={[a.muted, { marginTop: 12 }]}>Money families paid for lessons that haven’t happened yet. It is paid to the teacher as each lesson is taught.</Text>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <View style={[a.card, { marginTop: 12 }]}>
          {d.held.length ? (
            <>
              <Row first title="Held in total" right={<Text style={st.amount}>{kes(total, cur)}</Text>} />
              {d.held.map((h) => (
                <Row
                  key={h.id}
                  title={`${h.subject} · ${h.teacher}`}
                  meta={`${h.learner} · paid by ${h.parent} · ${h.paid} paid, ${h.used} done, ${h.booked} booked, ${h.left} still to happen`}
                  right={<Text style={st.amount}>{kes(h.held, cur)}</Text>}
                />
              ))}
            </>
          ) : (
            <Empty icon="lock" text="No money is held right now." />
          )}
        </View>
      ) : null}
    </>
  );
}

function payStatus(t: PayoutTeacher, over: boolean): { label: string; tone: 'green' | 'amber' | 'red' | 'blue' | 'grey' } {
  const last = (t.payouts ?? [])[(t.payouts ?? []).length - 1];
  if (t.net > 0) {
    if (last?.status === 'failed') return { label: 'Couldn’t send', tone: 'red' };
    if (!over) return { label: 'Month not over', tone: 'blue' };
    if (t.waiting) return { label: `${t.waiting} to decide`, tone: 'amber' };
    return t.can_auto || t.has_phone ? { label: 'Ready', tone: 'green' } : t.stripe_started ? { label: 'Stripe not finished', tone: 'amber' } : { label: 'No way to pay yet', tone: 'amber' };
  }
  if (last?.status === 'sending') return { label: 'Sending…', tone: 'blue' };
  if (last?.status === 'paid') return { label: `Paid${last.reference ? ` · ${last.reference}` : ''}`, tone: 'green' };
  if (t.waiting) return { label: `${t.waiting} to decide`, tone: 'amber' };
  return { label: 'Nothing due', tone: 'grey' };
}

function PayoutsTab({ setAsk, send, done }: Common) {
  const [month, setMonth] = useState('');
  const { data: d, error, load } = useAdmin<Payouts>(`/api/admin/payouts${month ? `?month=${month}` : ''}`);
  const cur = d?.currency ?? 'KES';
  const sumNet = (d?.teachers ?? []).reduce((s, t) => s + t.net, 0);
  const sumFee = (d?.teachers ?? []).reduce((s, t) => s + t.fee, 0);
  return (
    <>
      {d ? (
        <View style={{ marginTop: 12, gap: 10 }}>
          <Chips value={d.month} onChange={setMonth} items={d.months.slice().reverse().map((m) => ({ key: m, label: monthName(m) }))} />
          <Text style={a.muted}>To pay: {kes(sumNet, cur)} · Eschool keeps {kes(sumFee, cur)} ({d.share_pct}%)</Text>
          {!d.auto_ready ? <Text style={st.banner}>Automatic sending isn’t set up yet, so send each teacher’s money yourself (bank, M-Pesa or Stripe), then press Mark paid and type the transaction code. The teacher is told.</Text> : null}
          {!d.over ? <Text style={[st.banner, { backgroundColor: palette.blueSoft }]}>{monthName(d.month)} isn’t over yet. These numbers grow as lessons happen and are paid on pay day.</Text> : null}
        </View>
      ) : null}
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <View style={[a.card, { marginTop: 12 }]}>
          {d.teachers.length ? (
            d.teachers.map((t, i) => {
              const ps = payStatus(t, d.over);
              const can = d.over && t.net > 0;
              return (
                <View key={t.teacher_id} style={[{ padding: 14, gap: 6 }, i > 0 && a.rule]}>
                  <View style={st.between}>
                    <Text style={[a.rowTitle, { flex: 1 }]}>{t.name}</Text>
                    <Tag label={ps.label} tone={ps.tone} />
                  </View>
                  <Text style={a.muted}>{(t.subjects ?? []).join(', ')} · {plural(t.taught, 'lesson')} taught{t.absent ? ` · ${t.absent} learner absent` : ''}</Text>
                  <Text style={a.muted}>Earned {kes(t.gross, cur)} − Eschool {kes(t.fee, cur)} = <Text style={st.amount}>{kes(t.net, cur)}</Text></Text>
                  <Text style={a.muted}>Pay to: {t.stripe ? 'Stripe' : t.stripe_started ? 'Stripe not finished' : ''}{t.phone ? `${t.stripe ? ' · ' : ''}M-Pesa ${t.phone}` : t.stripe ? '' : 'no number yet'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                    <PillButton label={t.phone ? 'Change number' : 'Add M-Pesa number'} tone="quiet" onPress={() => setAsk({
                      title: `${t.name}’s M-Pesa number`,
                      fields: [{ key: 'phone', kind: 'text', label: 'Phone number', value: t.phone ?? '', placeholder: '07XX XXX XXX', required: true }],
                      confirm: 'Save number',
                      run: async (v) => {
                        await send(`/api/admin/payouts/teacher/${t.teacher_id}/number`, { phone: v.phone.trim() }, 'PUT');
                        await done('Number saved.');
                      },
                    })} />
                    {can && t.can_auto ? (
                      <PillButton label="Send" tone="soft" onPress={() => setAsk({
                        title: `Send ${kes(t.net, cur)} to ${t.name}?`,
                        message: t.stripe ? 'It goes through Stripe.' : `It goes by M-Pesa to ${t.phone}.`,
                        confirm: 'Send now',
                        run: async () => {
                          await send('/api/admin/payouts/pay', { month: d.month, teacher_id: t.teacher_id });
                          await done('Sending. The teacher is told when it arrives.');
                        },
                      })} />
                    ) : null}
                    {can ? (
                      <PillButton label="Mark paid" onPress={() => setAsk({
                        title: `Mark ${kes(t.net, cur)} to ${t.name} as paid?`,
                        message: 'Only after you sent it yourself. The teacher sees the code.',
                        fields: [{ key: 'code', kind: 'text', label: 'Transaction code', required: true, max: 60 }],
                        confirm: 'Mark paid',
                        run: async (v) => {
                          await send('/api/admin/payouts/pay', { month: d.month, teacher_id: t.teacher_id, reference: v.code.trim() });
                          await done('Marked as paid. The teacher has been told.');
                        },
                      })} />
                    ) : null}
                  </View>
                </View>
              );
            })
          ) : (
            <Empty icon="briefcase" text={`No lessons in ${monthName(d.month)}. Teachers show here once they teach a paid lesson.`} />
          )}
        </View>
      ) : null}
    </>
  );
}

const DEC: Record<string, [string, string, string, boolean]> = {
  moved: ['Move this lesson?', 'Everyone agreed to a new time. The lesson goes back to be booked again. No money moves.', 'Move it', false],
  refund: ['Refund the parent for this lesson?', 'The teacher missed it. The teacher isn’t paid for it and the parent is owed the money back (it shows under Refunds).', 'Refund parent', true],
  taught: ['Count it as taught?', 'The teacher is paid for this lesson on pay day.', 'Count as taught', false],
  learner_absent: ['Count it as learner absent?', 'The teacher waited, so the teacher is paid and the lesson is used up.', 'Count it', false],
};

function MissedTab({ cur, setAsk, send, done }: Common & { cur: string }) {
  const { data: d, error, load } = useAdmin<{ lessons: Missed[] }>('/api/admin/payouts/missed');
  const decide = (l: Missed, dec: string) => {
    const c = DEC[dec];
    setAsk({
      title: c[0],
      message: `${c[1]} The teacher and the parent are told.`,
      fields: [{ key: 'note', kind: 'text', label: 'Note for them (optional)', placeholder: 'e.g. Agreed on the phone with both', max: 300 }],
      confirm: c[2],
      danger: c[3],
      run: async (v) => {
        await send(`/api/admin/payouts/lessons/${l.id}/decide`, { decision: dec, note: v.note?.trim() ?? '' });
        await done(`Done. ${l.subject} on ${dayTime(l.starts_at)} is decided.`);
      },
    });
  };
  return (
    <>
      <Text style={[a.muted, { marginTop: 12 }]}>Lessons that didn’t go as booked. No money moves until you decide. Read what the teacher and the parent said.</Text>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        d.lessons.length ? (
          d.lessons.map((l) => {
            const teacherSide = l.kind === 'check';
            return (
              <View key={l.id} style={[a.card, { padding: 14, gap: 8, marginTop: 12 }]}>
                <View style={st.between}>
                  <Text style={[a.rowTitle, { flex: 1 }]}>{l.subject} · {dayTime(l.starts_at)}</Text>
                  <Tag label={teacherSide ? 'Teacher may have missed it' : 'Learner absent'} tone={teacherSide ? 'red' : 'amber'} />
                </View>
                <Text style={a.muted}>{l.teacher} with {l.learner} · paid by {l.parent} · {kes(l.price, cur)}</Text>
                <View style={st.says}><Text style={st.saysHead}>The teacher said</Text><Text style={a.body}>{l.why || l.teacher_note || 'Nothing yet.'}{l.why && l.teacher_note ? `\n${l.teacher_note}` : ''}</Text></View>
                <View style={st.says}><Text style={st.saysHead}>The parent said</Text><Text style={a.body}>{l.parent_note || 'Nothing yet.'}</Text></View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {teacherSide ? (
                    <>
                      <PillButton label="Agreed to move" tone="quiet" onPress={() => decide(l, 'moved')} />
                      <PillButton label="Teacher missed: refund" tone="danger" onPress={() => decide(l, 'refund')} />
                      <PillButton label="It was taught: pay teacher" tone="soft" onPress={() => decide(l, 'taught')} />
                    </>
                  ) : (
                    <>
                      <PillButton label="Learner absent: teacher is paid" tone="soft" onPress={() => decide(l, 'learner_absent')} />
                      <PillButton label="Agreed to move" tone="quiet" onPress={() => decide(l, 'moved')} />
                    </>
                  )}
                  <PillButton label="Ask the parent" tone="quiet" onPress={() => router.push(`/chat/${l.parent_id}` as never)} />
                  <PillButton label="Ask the teacher" tone="quiet" onPress={() => router.push(`/chat/${l.teacher_id}` as never)} />
                </View>
              </View>
            );
          })
        ) : (
          <View style={[a.card, { marginTop: 12 }]}><Empty icon="calendar" text="Nothing to decide. Every lesson went as booked." /></View>
        )
      ) : null}
    </>
  );
}

function RefundsTab({ cur, setAsk, send, done }: Common & { cur: string }) {
  const [status, setStatus] = useState('owed');
  const { data: d, error, load, now } = useAdmin<{ refunds: Refund[] }>(`/api/admin/refunds?status=${status}`);
  return (
    <>
      <View style={{ marginTop: 12, gap: 10 }}>
        <Chips value={status} onChange={setStatus} items={[{ key: 'owed', label: 'To send back' }, { key: 'refunded', label: 'Sent back' }, { key: 'all', label: 'All' }]} />
        <Text style={a.muted}>Money for lessons that weren’t taught. Paid by card: refund it to the card. Otherwise send it back yourself, then mark it sent.</Text>
      </View>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <View style={[a.card, { marginTop: 12 }]}>
          {d.refunds.length ? (
            d.refunds.map((r, i) => (
              <View key={r.id} style={[{ padding: 14, gap: 6 }, i > 0 && a.rule]}>
                <View style={st.between}>
                  <Text style={[a.rowTitle, { flex: 1 }]}>{r.payer}</Text>
                  <Text style={st.amount}>{kes(r.amount, cur)}</Text>
                </View>
                <Text style={a.muted}>{r.sessions} × {r.subject} · {r.teacher} with {r.learner} · {ago(r.created_at, now)}</Text>
                {r.status === 'owed' ? (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    {r.card ? (
                      <PillButton label="Refund to card" onPress={() => setAsk({
                        title: `Refund ${kes(r.amount, cur)} to ${r.payer}’s card?`,
                        message: 'Stripe sends it back to the card they paid with. Banks take 5 to 10 days to show it. The family is told now.',
                        confirm: 'Refund to card',
                        run: async () => {
                          await send(`/api/admin/refunds/${r.id}`, { method: 'card' });
                          await done('Refunded to the card.');
                        },
                      })} />
                    ) : null}
                    <PillButton label="Mark sent" tone={r.card ? 'quiet' : 'blue'} onPress={() => setAsk({
                      title: `Mark ${kes(r.amount, cur)} to ${r.payer} as sent?`,
                      message: 'Only after you sent it back yourself.',
                      fields: [{ key: 'code', kind: 'text', label: 'Transaction code (optional)', max: 60 }],
                      confirm: 'Mark sent',
                      run: async (v) => {
                        await send(`/api/admin/refunds/${r.id}`, { note: v.code?.trim() ?? '' });
                        await done('Marked as sent. The family has been told.');
                      },
                    })} />
                  </View>
                ) : (
                  <Text style={a.muted}>Sent{r.note ? ` · ${r.note}` : ''}</Text>
                )}
              </View>
            ))
          ) : (
            <Empty icon="refresh" text={status === 'owed' ? 'No refunds to send.' : 'No refunds here.'} />
          )}
        </View>
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  val: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkMuted },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  amount: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  month: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  track: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: palette.line },
  banner: { fontFamily: font.textSemi, fontSize: 13.5, lineHeight: 19, color: '#8A5A00', backgroundColor: palette.butter, padding: 12, borderRadius: 14 },
  says: { padding: 10, borderRadius: 12, backgroundColor: palette.paper, gap: 2 },
  saysHead: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkMuted },
});

