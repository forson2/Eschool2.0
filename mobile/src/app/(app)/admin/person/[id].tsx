import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AskSheet, Chips, Empty, Head, Kpi, KpiGrid, Loading, Problem, Row, Tag, s as a, type Ask } from '@/components/admin/parts';
import { Avatar, PillButton } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { Sheet, SettingsPage, useToast, styles as kit } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { ROLE_WORD, ago, day, initials, kes, num, plural, useAdmin, useAdminSend } from '@/lib/admin';

type Tl = { at: string; cat: string; level: string; text: string };
type Pay = { id: number; amount: number; status: string; created_at: string; subject?: string; sessions?: number; plan?: string; days?: number; learner?: string; payer?: string; teacher?: string };
type Report = { id: number; by: string; by_id: number; reason: string; status: string; at: string; messages: { from: string; text: string; at?: string }[] };
type FileData = {
  me: number;
  person: {
    id: number; name: string; firstname: string; email: string; role: string; avatar_url: string | null; country_name: string; google: boolean;
    joined: string; last_active: string | null; device: string; plan: string; plan_active: boolean; plan_expires_at: string | null; status: string;
    suspension: { reason: string; until: string | null } | null; details: Record<string, string>;
  };
  attention: string[];
  timeline: Tl[];
  money: { currency: string; plan: string; plan_active: boolean; plan_expires_at: string | null; plans_paid: number; plans_for_them: number; tutoring_paid: number; tutoring_earned: number; tutoring_for_them: number; pending: number; plan_payments: Pay[]; tutoring_payments: Pay[] };
  safety: {
    about: Report[]; made: { id: number; about: string; reason: string; status: string; at: string }[]; tips: { id: number; text: string; reports: number; hidden: boolean; at: string }[];
    blocked_by: { id: number; name: string; at: string }[]; blocked: { id: number; name: string; at: string }[]; removed: { class: string; teacher: string; at: string }[];
    warnings: { class: string; note: string; at: string }[]; muted_by: number;
  };
  support: { id: number; subject: string; status: string; priority: string; created_at: string }[];
  family: { links: { id: number; name: string; role: string; relationship: string; status: string; plan: string; since: string }[]; access: { text?: string; at?: string }[]; controls: { text?: string; at?: string }[] };
  learning: Record<string, number | string | unknown[]>;
  account: { devices: { label: string; kind: string; first: string; last: string; ended: boolean }[]; events: { at: string; kind: string; text: string }[]; failed_30: number; signins_30: number; password_set: string | null; backup_email: boolean; backup_verified: boolean; google: boolean };
  admin_history: { action: string; detail: string; at: string }[];
};
type Tab = 'overview' | 'timeline' | 'money' | 'safety' | 'support' | 'family' | 'account';
const CAT_ICON: Record<string, IconName> = { money: 'coins', family: 'family', reports: 'flag', admin: 'shield', learning: 'book', account: 'key', support: 'headphones', live: 'video' };
const ROLE_TONE = { student: 'blue', teacher: 'green', parent: 'amber', admin: 'red' } as const;

/**
 * One person (the old Users page's person file, /api/admin/people/<id>/file): who they are, their activity, money,
 * reports and safety, support tickets, family links and sign-ins, with what an admin can do: message them, send a
 * notice, change their plan or account type, reset their password, sign them out everywhere, suspend or lift it,
 * and delete the account (typing their email first, as on the old page).
 */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, error, load, refresh, refreshing, now } = useAdmin<FileData>(`/api/admin/people/${id}/file`);
  const send = useAdminSend();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('overview');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [temp, setTemp] = useState<string | null>(null);
  const p = d?.person;
  const me = !!p && p.id === d?.me;
  const url = `/api/admin/people/${id}`;

  const act = (a: Ask, done: string) =>
    setAsk({
      ...a,
      run: async (v) => {
        await a.run(v);
        toast.show(done);
        await load();
      },
    });

  return (
    <SettingsPage title={p?.name ?? 'Person'} refreshing={refreshing} onRefresh={refresh}>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {p && d ? (
        <>
          <View style={[a.card, { padding: 16, gap: 12 }]}>
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              <Avatar url={p.avatar_url} initials={initials(p.name)} id={p.id} size={58} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={st.name}>{p.name}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Tag label={ROLE_WORD[p.role] ?? p.role} tone={ROLE_TONE[p.role as keyof typeof ROLE_TONE] ?? 'grey'} />
                  {p.role === 'student' ? <Tag label={p.plan_active ? `${p.plan === 'pro' ? 'Pro' : 'Basic'} plan${p.plan_expires_at ? ` · ends ${day(p.plan_expires_at)}` : ''}` : 'Free plan'} tone={p.plan_active ? 'lilac' : 'grey'} /> : null}
                  {p.suspension ? <Tag label={`Suspended ${p.suspension.until ? `until ${day(p.suspension.until)}` : 'until lifted'}`} tone="red" /> : p.status === 'deactivated' ? <Tag label="Deactivated by them" /> : <Tag label="Active" tone="green" />}
                </View>
              </View>
            </View>
            <Text style={a.muted}>
              {[`#${p.id}`, `${p.email}${p.google ? ' (Google sign-in)' : ''}`, p.details?.phone, [p.country_name, p.details?.city].filter(Boolean).join(', '),
                p.details?.grade_level ? (/^grade/i.test(p.details.grade_level) ? p.details.grade_level : `Grade ${p.details.grade_level}`) : '', p.details?.school,
                p.joined ? `joined ${day(p.joined)}` : '', p.last_active ? `last active ${ago(p.last_active, now)}${p.device ? ` on ${p.device}` : ''}` : 'never active'].filter(Boolean).join(' · ')}
            </Text>
            {p.suspension?.reason ? <Text style={st.reason}>Suspension reason: {p.suspension.reason}</Text> : null}
            <View style={st.acts}>
              {me ? (
                <PillButton label="My settings" tone="soft" onPress={() => router.push('/admin/settings' as never)} />
              ) : (
                <>
                  <PillButton testID="p-message" label="Message" tone="soft" onPress={() => router.push(`/chat/${p.id}` as never)} />
                  <PillButton label="Send notice" tone="quiet" onPress={() => router.push(`/admin/announcements?to=${p.id}` as never)} />
                  {p.role === 'student' ? (
                    <PillButton
                      testID="p-plan"
                      label="Plan"
                      tone="quiet"
                      onPress={() =>
                        act({
                          title: `Plan for ${p.firstname}`,
                          message: 'Give or change a plan by hand, for example after a payment made outside the app.',
                          fields: [
                            { key: 'plan', kind: 'choice', label: 'Plan', value: p.plan_active ? p.plan : 'basic', options: [{ value: 'free', label: 'Free' }, { value: 'basic', label: 'Basic' }, { value: 'pro', label: 'Pro' }] },
                            { key: 'days', kind: 'number', label: 'For how many days', value: '30', hint: 'Ignored for Free.' },
                          ],
                          confirm: 'Save the plan',
                          run: (v) => send(`${url}/plan`, { plan: v.plan, days: Number(v.days) || 30 }),
                        }, 'Plan updated.')
                      }
                    />
                  ) : null}
                  <PillButton
                    testID="p-role"
                    label="Change type"
                    tone="quiet"
                    onPress={() =>
                      act({
                        title: 'Change account type',
                        message: `${p.firstname} is signed out and sees their new pages when they sign in again.`,
                        fields: [{ key: 'role', kind: 'choice', label: 'Account type', value: p.role, options: Object.entries(ROLE_WORD).map(([value, label]) => ({ value, label })) }],
                        confirm: 'Change it',
                        run: (v) => send(`${url}/action`, { action: 'role', role: v.role }),
                      }, 'Account type changed.')
                    }
                  />
                  {p.role !== 'admin' && !p.google ? (
                    <PillButton
                      label="Reset password"
                      tone="quiet"
                      onPress={() =>
                        setAsk({
                          title: `Reset ${p.firstname}’s password?`,
                          message: 'They get a temporary password to sign in with, and are signed out everywhere. Only do this when they asked you to.',
                          confirm: 'Reset password',
                          danger: true,
                          run: async () => {
                            const r = await send<{ temp_password?: string }>(`${url}/action`, { action: 'reset_password' });
                            setTemp(r.temp_password ?? null);
                            await load();
                          },
                        })
                      }
                    />
                  ) : null}
                  <PillButton
                    label="Sign out everywhere"
                    tone="quiet"
                    onPress={() =>
                      act({ title: 'Sign out on every device?', message: `${p.firstname} has to sign in again on each phone and computer.`, confirm: 'Sign them out', run: () => send(`${url}/action`, { action: 'sign_out' }) }, 'Signed out on every device.')
                    }
                  />
                  {p.role !== 'admin' ? (
                    p.suspension ? (
                      <PillButton testID="p-unsuspend" label="Lift suspension" tone="soft" onPress={() => act({ title: 'Lift the suspension?', message: `${p.firstname} can sign in again straight away.`, confirm: 'Lift it', run: () => send(`${url}/action`, { action: 'unsuspend' }) }, 'Suspension lifted.')} />
                    ) : (
                      <PillButton
                        testID="p-suspend"
                        label="Suspend"
                        tone="danger"
                        onPress={() =>
                          act({
                            title: `Suspend ${p.firstname}?`,
                            message: 'They are signed out at once and can’t sign in until it ends or you lift it.',
                            fields: [
                              { key: 'reason', kind: 'multiline', label: 'Reason (they see it when they try to sign in)', min: 5, max: 300, required: true },
                              { key: 'days', kind: 'choice', label: 'For how long', value: '7', options: [{ value: '1', label: '1 day' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '0', label: 'Until lifted' }] },
                            ],
                            confirm: 'Suspend',
                            danger: true,
                            run: (v) => send(`${url}/action`, { action: 'suspend', reason: v.reason.trim(), days: Number(v.days) }),
                          }, `${p.firstname} is suspended.`)
                        }
                      />
                    )
                  ) : null}
                  {p.role !== 'admin' ? (
                    <PillButton
                      label="Delete"
                      tone="danger"
                      onPress={() =>
                        setAsk({
                          title: `Delete ${p.name} for good?`,
                          message: 'This removes their account and everything they own: resources, messages, family links, payment records and settings. It can’t be undone.',
                          fields: [{ key: 'confirm', kind: 'text', label: `Type their email to confirm: ${p.email}`, required: true }],
                          confirm: 'Delete account',
                          danger: true,
                          run: async (v) => {
                            await send(url, { confirm: v.confirm.trim() }, 'DELETE');
                            toast.show('Account deleted.');
                            router.back();
                          },
                        })
                      }
                    />
                  ) : null}
                </>
              )}
            </View>
          </View>

          {d.attention.length ? (
            <View style={{ gap: 8, marginTop: 12 }}>
              <View style={st.alert}>
                <Icon name="alert" size={16} color="#B7791F" />
                <Text style={st.alertText}><Text style={{ fontFamily: font.textBold }}>Needs attention:</Text> {d.attention.join(' · ')}.</Text>
              </View>
            </View>
          ) : null}

          <View style={{ marginTop: 16 }}>
            <Chips
              testPrefix="ptab"
              value={tab}
              onChange={setTab}
              items={[
                { key: 'overview', label: 'Overview' },
                { key: 'timeline', label: 'Activity', n: d.timeline.length },
                { key: 'money', label: 'Money' },
                { key: 'safety', label: 'Reports & safety', n: d.safety.about.filter((r) => r.status === 'open').length, red: true },
                { key: 'support', label: 'Support', n: d.support.length },
                { key: 'family', label: 'Family', n: d.family.links.length },
                { key: 'account', label: 'Sign-ins' },
              ]}
            />
          </View>

          {tab === 'overview' ? <OverviewTab d={d} now={now} /> : null}

          {tab === 'timeline' ? (
            <>
              <Head title="Activity timeline" />
              <View style={a.card}>
                {d.timeline.length ? (
                  d.timeline.slice(0, 80).map((x, i) => (
                    <Row key={i} first={i === 0} icon={CAT_ICON[x.cat] ?? 'clock'} iconBg={x.level === 'bad' ? palette.dangerSoft : x.level === 'warn' ? palette.butter : palette.sky} title={x.text} meta={ago(x.at, now)} />
                  ))
                ) : (
                  <Empty icon="clock" text="Nothing here yet." />
                )}
              </View>
            </>
          ) : null}

          {tab === 'money' ? (
            <>
              <Head title="Summary" />
              <KpiGrid>
                <Kpi label="Plans paid" value={kes(d.money.plans_paid, d.money.currency)} sub={d.money.plans_for_them ? `${kes(d.money.plans_for_them)} paid for them` : undefined} />
                <Kpi label={p.role === 'teacher' ? 'Earned teaching' : 'Lessons paid'} value={kes(p.role === 'teacher' ? d.money.tutoring_earned : d.money.tutoring_paid, d.money.currency)} sub={d.money.tutoring_for_them ? `${kes(d.money.tutoring_for_them)} for their lessons` : undefined} />
                <Kpi label="Waiting to confirm" value={kes(d.money.pending, d.money.currency)} tone={d.money.pending ? 'amber' : undefined} />
              </KpiGrid>
              <Head title="Every payment" />
              <View style={a.card}>
                {[...d.money.plan_payments.map((x) => ({ ...x, kind: 'plan' as const })), ...d.money.tutoring_payments.map((x) => ({ ...x, kind: 'lesson' as const }))]
                  .sort((x, y) => (y.created_at > x.created_at ? 1 : -1))
                  .map((x, i) => (
                    <Row
                      key={`${x.kind}-${x.id}`}
                      first={i === 0}
                      icon="coins"
                      iconBg={palette.mint}
                      title={x.kind === 'plan' ? `${x.plan === 'pro' ? 'Pro' : 'Basic'} plan${x.days ? ` · ${x.days} days` : ''}` : `${x.subject ?? 'Lessons'} · ${plural(x.sessions ?? 0, 'lesson')}`}
                      meta={[day(x.created_at), x.learner, x.teacher].filter(Boolean).join(' · ')}
                      right={
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <Text style={st.amount}>{kes(x.amount, d.money.currency)}</Text>
                          <Tag label={x.status} tone={x.status === 'confirmed' ? 'green' : x.status === 'pending' ? 'amber' : 'red'} />
                        </View>
                      }
                    />
                  ))}
                {!d.money.plan_payments.length && !d.money.tutoring_payments.length ? <Empty icon="coins" text="No payments." /> : null}
              </View>
            </>
          ) : null}

          {tab === 'safety' ? <SafetyTab d={d} now={now} onChanged={() => void load()} toast={toast.show} /> : null}

          {tab === 'support' ? (
            <>
              <Head title="Support tickets" />
              <View style={a.card}>
                {d.support.length ? (
                  d.support.map((t, i) => (
                    <Row
                      key={t.id}
                      first={i === 0}
                      icon="headphones"
                      iconBg={palette.rose}
                      title={t.subject}
                      meta={`#${t.id} · ${day(t.created_at)} · ${t.priority}`}
                      right={<Tag label={t.status === 'resolved' ? 'Solved' : 'Open'} tone={t.status === 'resolved' ? 'green' : 'amber'} />}
                      onPress={() => router.push(`/admin/ticket/${t.id}` as never)}
                    />
                  ))
                ) : (
                  <Empty icon="headphones" text="No support tickets." />
                )}
              </View>
            </>
          ) : null}

          {tab === 'family' ? (
            <>
              <Head title={p.role === 'parent' ? 'Children' : 'Parents'} />
              <View style={a.card}>
                {d.family.links.length ? (
                  d.family.links.map((l, i) => (
                    <Row
                      key={l.id}
                      first={i === 0}
                      avatar={{ name: l.name, id: l.id }}
                      title={l.name}
                      meta={`${l.relationship || ROLE_WORD[l.role]} · since ${day(l.since)}${l.role === 'student' ? ` · ${l.plan === 'free' ? 'Free' : l.plan} plan` : ''}`}
                      right={<Tag label={l.status === 'active' ? 'Linked' : l.status} tone={l.status === 'active' ? 'green' : 'amber'} />}
                      onPress={() => router.push(`/admin/person/${l.id}` as never)}
                    />
                  ))
                ) : (
                  <Empty icon="family" text="No family links." />
                )}
              </View>
            </>
          ) : null}

          {tab === 'account' ? (
            <>
              <Head title="Security" />
              <View style={a.card}>
                <Row first title="Sign-ins in 30 days" right={<Text style={st.val}>{num(d.account.signins_30)}</Text>} />
                <Row title="Failed sign-ins in 30 days" right={<Text style={[st.val, d.account.failed_30 ? { color: palette.danger } : null]}>{num(d.account.failed_30)}</Text>} />
                <Row title="Password last set" right={<Text style={st.val}>{d.account.google ? 'Google sign-in' : d.account.password_set ? day(d.account.password_set) : '–'}</Text>} />
                <Row title="Backup email" right={<Text style={st.val}>{d.account.backup_email ? (d.account.backup_verified ? 'set and confirmed' : 'set, not confirmed') : 'none'}</Text>} />
              </View>
              <Head title="Devices" />
              <View style={a.card}>
                {d.account.devices.map((x, i) => (
                  <Row key={i} first={i === 0} icon={x.kind === 'phone' ? 'phone' : 'laptop'} iconBg={palette.sky} title={x.label} meta={`first ${day(x.first)} · last ${ago(x.last, now)}`} right={x.ended ? <Tag label="Signed out" /> : <Tag label="Signed in" tone="green" />} />
                ))}
                {!d.account.devices.length ? <Empty icon="device" text="No devices." /> : null}
              </View>
              <Head title="Account events" />
              <View style={a.card}>
                {d.account.events.slice(0, 40).map((x, i) => (
                  <Row key={i} first={i === 0} title={x.text} meta={ago(x.at, now)} />
                ))}
                {!d.account.events.length ? <Empty icon="key" text="Nothing yet." /> : null}
              </View>
              <Head title="What admins did to this account" />
              <View style={a.card}>
                {d.admin_history.length ? d.admin_history.map((x, i) => <Row key={i} first={i === 0} icon="shield" iconBg={palette.lilac} title={x.action} meta={[x.detail, day(x.at)].filter(Boolean).join(' · ')} />) : <Empty icon="shield" text="Nothing yet." />}
              </View>
            </>
          ) : null}
        </>
      ) : null}

      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      <Sheet visible={!!temp} onClose={() => setTemp(null)} title="Temporary password">
        <Text style={[a.body, { marginBottom: 12 }]}>Give it to them in a safe way. They should change it in Settings after they sign in.</Text>
        <Text selectable style={st.temp} testID="temp-password">{temp}</Text>
        <Pressable onPress={() => setTemp(null)} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue, marginTop: 16 }, pressed && { opacity: 0.85 }]}>
          <Text style={kit.sheetBtnText}>Done</Text>
        </Pressable>
      </Sheet>
      {toast.element}
    </SettingsPage>
  );
}

function OverviewTab({ d, now }: { d: FileData; now: number }) {
  const l = d.learning as Record<string, number | string>;
  const learner = d.person.role === 'student';
  return (
    <>
      {learner ? (
        <>
          <Head title="Learning" />
          <KpiGrid>
            <Kpi label="EP" value={num(Number(l.ep))} sub={`${num(Number(l.ep_week))} this week`} />
            <Kpi label="Streak" value={`${num(Number(l.streak))} days`} sub={`best ${num(Number(l.best_streak))}`} />
            <Kpi label="Courses" value={num(Number(l.courses_done))} sub={`done · ${num(Number(l.avg_progress))}% average`} />
            <Kpi label="Live classes" value={num(Number(l.live_attended))} sub={`${num(Number(l.live_minutes))} minutes watched`} />
            <Kpi label="Quizzes" value={num(Number(l.quizzes))} sub={`${num(Number(l.badges))} badges`} />
            <Kpi label="Dream career" value={String(l.career || '–')} sub={`${num(Number(l.friends))} friends`} />
          </KpiGrid>
        </>
      ) : null}
      <Head title="Latest activity" />
      <View style={a.card}>
        {d.timeline.slice(0, 6).map((x, i) => (
          <Row key={i} first={i === 0} icon={CAT_ICON[x.cat] ?? 'clock'} iconBg={palette.sky} title={x.text} meta={ago(x.at, now)} />
        ))}
        {!d.timeline.length ? <Empty icon="clock" text="Nothing yet." /> : null}
      </View>
    </>
  );
}

function SafetyTab({ d, now, onChanged, toast }: { d: FileData; now: number; onChanged: () => void; toast: (t: string, bad?: boolean) => void }) {
  const send = useAdminSend();
  const s = d.safety;
  const decide = async (rid: number, status: 'actioned' | 'closed') => {
    try {
      await send(`/api/admin/reports/message/${rid}`, { status, note: '' });
      toast(status === 'actioned' ? 'Marked as acted on.' : 'Report closed.');
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t save that.', true);
    }
  };
  return (
    <>
      <Head title="Reports about them" />
      <View style={a.card}>
        {s.about.length ? (
          s.about.map((r, i) => (
            <View key={r.id} style={[{ padding: 14, gap: 8 }, i > 0 && a.rule]}>
              <View style={st.between}>
                <Text style={a.rowTitle}>Reported by {r.by}</Text>
                <Tag label={r.status === 'open' ? 'Open' : r.status === 'actioned' ? 'Acted on' : 'Closed'} tone={r.status === 'open' ? 'red' : 'grey'} />
              </View>
              {r.reason ? <Text style={a.body}>“{r.reason}”</Text> : null}
              {r.messages.slice(-4).map((m, j) => (
                <Text key={j} style={st.msg}><Text style={{ fontFamily: font.textBold }}>{m.from === 'them' ? d.person.firstname : m.from}: </Text>{m.text}</Text>
              ))}
              <Text style={a.muted}>{ago(r.at, now)}</Text>
              {r.status === 'open' ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <PillButton label="I acted on it" tone="soft" onPress={() => void decide(r.id, 'actioned')} />
                  <PillButton label="Close, no action" tone="quiet" onPress={() => void decide(r.id, 'closed')} />
                </View>
              ) : null}
            </View>
          ))
        ) : (
          <Empty icon="flag" text="No one has reported them." />
        )}
      </View>
      {s.tips.length ? (
        <>
          <Head title="Their tips that were reported" />
          <View style={a.card}>
            {s.tips.map((t, i) => (
              <Row key={t.id} first={i === 0} title={t.text} meta={`${plural(t.reports, 'report')}${t.hidden ? ' · hidden' : ''} · ${ago(t.at, now)}`} />
            ))}
          </View>
        </>
      ) : null}
      <Head title="Other safety history" />
      <View style={a.card}>
        <Row first title="Reports they made" right={<Text style={st.val}>{num(s.made.length)}</Text>} />
        <Row title="Blocked by" right={<Text style={st.val}>{s.blocked_by.length ? s.blocked_by.map((x) => x.name).slice(0, 3).join(', ') : 'no one'}</Text>} />
        <Row title="They blocked" right={<Text style={st.val}>{num(s.blocked.length)}</Text>} />
        <Row title="Muted by" right={<Text style={st.val}>{num(s.muted_by)}</Text>} />
        {s.removed.map((x, i) => (
          <Row key={`r${i}`} title={`Removed from “${x.class}”`} meta={`by ${x.teacher} · ${day(x.at)}`} />
        ))}
        {s.warnings.map((x, i) => (
          <Row key={`w${i}`} title={`Warned about “${x.class}”`} meta={[x.note, day(x.at)].filter(Boolean).join(' · ')} />
        ))}
      </View>
    </>
  );
}

const st = StyleSheet.create({
  name: { fontFamily: font.display, fontSize: 21, lineHeight: 26, color: palette.ink },
  reason: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.danger },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  alert: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 14, backgroundColor: palette.butter },
  alertText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  amount: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  val: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.inkMuted, maxWidth: 170, textAlign: 'right' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  msg: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: palette.line },
  temp: { fontFamily: font.textHeavy, fontSize: 24, letterSpacing: 1, color: palette.ink, textAlign: 'center', padding: 16, borderRadius: 16, backgroundColor: palette.paper },
});
