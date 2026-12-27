import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Bar, IconBadge, PillButton, SectionTitle, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { Kid, Tile } from '@/components/parent/parts';
import { PayPlanSheet, lengthName, type PayOptions } from '@/components/parent/PayPlanSheet';
import { Toggle, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { plural, thousands } from '@/lib/parent';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

type Plan = { key: string; name: string; time_left: string | null; expires_on: string | null; ending_soon: boolean; expired_plan: string | null; percent_left: number | null; days_left: number | null };
type Card = {
  id: number; link_id: number; name: string; first_name: string; avatar_url: string | null; relationship: string; linked_at: string;
  grade: string | null; can_see_grades: boolean; has_summary: boolean; updated: string | null; permissions: Record<string, boolean>;
  rank: number | null; ep_total: number; ep_month: number; level: number; score: { letter: string; percent: number } | null; quiz_streak: number;
  module_streak: number; modules_completed: number; quizzes_passed: number; courses_completed: number; avg_progress: number | null;
  courses: { name: string; progress: number }[]; teachers: string[]; plan: Plan;
};
type Data = { children: Card[]; pending_count: number; payment_options: PayOptions };
type Payment = { id: number; student_id: number; student_name: string; plan_name: string; days: number; amount: number; reference: string; status: string; note?: string | null; created_at: string };
type Link = { id: number; status: string; student_name?: string; student_email_masked?: string; relationship?: string; requested_at?: string; expires_at?: string; method?: string };

/** What a parent can be allowed to see, as on the old page (each child chooses; the parent can turn them off). */
const PERMISSIONS: { key: string; icon: IconName; title: string; desc: string }[] = [
  { key: 'grades', icon: 'chart', title: 'Grades', desc: 'Grades, scores and course progress' },
  { key: 'schedule', icon: 'calendar', title: 'Schedule', desc: 'Classes, assignments and exam dates' },
  { key: 'attendance', icon: 'checkCircle', title: 'Attendance', desc: 'Presence, lateness and absences' },
  { key: 'resources', icon: 'book', title: 'Learning activity', desc: 'Resources viewed and teacher requests' },
  { key: 'notifications', icon: 'bell', title: 'Notifications', desc: 'Alerts about deadlines and missed events' },
  { key: 'messages', icon: 'message', title: 'Messages', desc: 'Read their conversations on Parental controls (your child is told)' },
];
const PAY_LABEL: Record<string, [string, string, string]> = {
  pending: ['Waiting to be checked', palette.butter, '#9A6A10'], confirmed: ['Confirmed', palette.mint, '#1F8A6A'],
  rejected: ['Not confirmed', palette.dangerSoft, palette.danger], cancelled: ['Withdrawn', palette.paper, palette.inkMuted],
};
const niceDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(String(iso).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** My children: each child's plan, numbers, courses and teachers, what you can see, unlinking, paying for plans. */
export default function ChildrenTab() {
  const { api } = useSession();
  const toast = useToast();
  const { confirm, element: confirmEl } = useConfirm();
  const [d, setD] = useState<Data | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [links, setLinks] = useState<Link[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'paid' | 'free' | 'ending'>('all');
  const [sort, setSort] = useState<'name' | 'progress' | 'rank' | 'plan'>('name');
  const [open, setOpen] = useState<number | null>(null);
  const [pay, setPay] = useState<{ child: number | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const [page, p, l] = await Promise.all([
        api.page<Data>('/parent-children'),
        api.old<{ payments: Payment[] }>('/api/parent/payments').catch(() => null),
        api.old<{ links: Link[] }>('/api/parent/links').catch(() => ({ links: [] as Link[] })),
      ]);
      setD(page);
      setPayments(p?.payments ?? null);
      setLinks((l.links ?? []).filter((x) => x.status !== 'active'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load your children.');
    }
  }, [api]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const kids = d?.children ?? [];
  const paid = kids.filter((c) => c.plan.key !== 'free');
  const ending = paid.filter((c) => c.plan.ending_soon);
  const withProgress = kids.filter((c) => c.has_summary && c.avg_progress != null);
  const avg = withProgress.length ? Math.round(withProgress.reduce((s, c) => s + (c.avg_progress ?? 0), 0) / withProgress.length) : null;
  const term = q.trim().toLowerCase();
  const shown = kids
    .filter((c) => (filter === 'all' ? true : filter === 'paid' ? c.plan.key !== 'free' : filter === 'free' ? c.plan.key === 'free' : c.plan.ending_soon))
    .filter((c) => !term || c.name.toLowerCase().includes(term) || c.teachers.some((t) => t.toLowerCase().includes(term)))
    .sort((a, b) =>
      sort === 'progress' ? (b.avg_progress ?? -1) - (a.avg_progress ?? -1)
      : sort === 'rank' ? (a.rank ?? 1e9) - (b.rank ?? 1e9)
      : sort === 'plan' ? (a.plan.days_left ?? 1e9) - (b.plan.days_left ?? 1e9)
      : a.name.localeCompare(b.name),
    );
  const waiting = (id: number) => payments?.find((p) => p.status === 'pending' && p.student_id === id);
  const linkPage = pageByKey('parent-link')?.to ?? '/';

  const savePerm = async (c: Card, key: string, on: boolean) => {
    const next = { ...c.permissions, [key]: on };
    try {
      await api.old(`/api/parent/links/${c.link_id}/permissions`, { method: 'PATCH', body: { permissions: next } });
      toast.show('Access saved.');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Couldn’t save.', true);
    }
  };
  const unlink = async (c: Card) => {
    const a = await confirm({
      title: `Are you sure you want to unlink ${c.first_name}?`,
      message: `You will immediately lose access to ${c.first_name}'s grades, progress and plan. Paid plans keep running. To reconnect you'll need a new code or approval.`,
      confirm: 'Unlink',
      danger: true,
    });
    if (!a.ok) return;
    try {
      await api.old(`/api/parent/links/${c.link_id}`, { method: 'DELETE' });
      toast.show(`${c.first_name} was unlinked.`);
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Couldn’t unlink.', true);
    }
  };
  const withdraw = async (p: Payment) => {
    const a = await confirm({ title: 'Are you sure you want to withdraw this payment?', message: "Do this if you typed the wrong M-Pesa code. Eschool won't check it, and you can send the right code as a new payment.", confirm: 'Withdraw', danger: true });
    if (!a.ok) return;
    try {
      await api.old(`/api/parent/payments/${p.id}`, { method: 'DELETE' });
      toast.show('Payment withdrawn.');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Couldn’t withdraw it.', true);
    }
  };
  const resend = async (l: Link) => {
    try {
      await api.old(`/api/parent/links/${l.id}/resend`, { method: 'POST' });
      toast.show('Request sent again.');
      await load();
    } catch (e) {
      const status = (e as { status?: number }).status;
      toast.show(status === 429 ? 'You can resend a request once every 24 hours.' : e instanceof Error ? e.message : 'Couldn’t resend it.', true);
    }
  };
  const cancel = async (l: Link) => {
    const a = await confirm({ title: 'Cancel this request?', message: 'Your child will no longer be able to approve it. You can send a new request at any time.', confirm: 'Cancel request', danger: true });
    if (!a.ok) return;
    try {
      await api.old(`/api/parent/links/${l.id}`, { method: 'DELETE' });
      toast.show('Request removed.');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Couldn’t remove it.', true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="My children" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        <Text style={styles.lead}>Follow each child&apos;s plan, grades, course progress, streaks and teachers, choose what you can see, and pay for their Eschool plan.</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          {kids.length ? <PillButton label="Pay for a plan" onPress={() => setPay({ child: null })} /> : null}
          <PillButton label="Link a child" tone={kids.length ? 'quiet' : 'blue'} onPress={() => router.push(linkPage as never)} />
        </View>

        {!d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load()} />
          </View>
        ) : null}

        {d ? (
          <>
            <View style={[styles.tiles, { marginTop: 18 }]}>
              <Tile value={String(kids.length)} label="Linked" bg={palette.sky} />
              <Tile value={String(paid.length)} label="On Basic or Pro" bg={palette.lilac} />
              <Tile value={avg == null ? '-' : `${avg}%`} label="Avg progress" bg={palette.mint} />
              <Tile value={String(ending.length)} label="Plans ending soon" bg={palette.butter} />
            </View>

            {ending.map((c) => (
              <View key={c.id} style={[styles.notice, { backgroundColor: palette.butter }]}>
                <Icon name="clock" size={18} color="#9A6A10" />
                <Text style={styles.noticeText}>
                  <Text style={{ fontFamily: font.textBold }}>{c.first_name}&apos;s {c.plan.name} plan ends {c.plan.expires_on}</Text> ({c.plan.time_left}). Renew it to keep their access.
                </Text>
                <PillButton label="Renew" tone="quiet" onPress={() => setPay({ child: c.id })} />
              </View>
            ))}
            {d.pending_count ? (
              <View style={[styles.notice, { backgroundColor: palette.sky }]}>
                <Icon name="clock" size={18} color="#2F6FC2" />
                <Text style={styles.noticeText}>
                  {d.pending_count} link request{d.pending_count !== 1 ? 's' : ''} still waiting for your child&apos;s approval. See them under Link requests below.
                </Text>
              </View>
            ) : null}

            {kids.length ? (
              <>
                <View style={styles.search}>
                  <Icon name="search" size={17} color={palette.inkMuted} />
                  <TextInput value={q} onChangeText={setQ} placeholder="Search by name or teacher" placeholderTextColor={palette.inkFaint} style={styles.searchInput} accessibilityLabel="Search by name or teacher" />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 10 }}>
                  {([['all', 'All', kids.length], ['paid', 'Paid', paid.length], ['free', 'Free', kids.length - paid.length], ['ending', 'Ending soon', ending.length]] as const).map(([k, label, n]) => (
                    <Pressable key={k} onPress={() => { tap('select'); setFilter(k); }} accessibilityRole="button" accessibilityState={{ selected: filter === k }} aria-pressed={filter === k} style={[styles.chip, filter === k && styles.chipOn]}>
                      <Text style={[styles.chipText, filter === k && { color: fgc('#fff') }]}>{label}</Text>
                      <Text style={[styles.chipCount, filter === k && { color: fgc('rgba(255,255,255,0.8)') }]}>{n}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8, alignItems: 'center' }}>
                  <Text style={type.small}>Sort:</Text>
                  {([['name', 'Name'], ['progress', 'Most progress'], ['rank', 'Best monthly rank'], ['plan', 'Plan ending soonest']] as const).map(([k, label]) => (
                    <Pressable key={k} onPress={() => { tap('select'); setSort(k); }} accessibilityRole="button" accessibilityState={{ selected: sort === k }} aria-pressed={sort === k} style={[styles.sort, sort === k && styles.sortOn]}>
                      <Text style={[styles.sortText, sort === k && { color: palette.blue }]}>{label}</Text>
                    </Pressable>
                  ))}
                </ScrollView>

                <View style={{ gap: 14, marginTop: 14 }}>
                  {shown.map((c) => (
                    <ChildCard
                      key={c.id}
                      c={c}
                      waiting={waiting(c.id)}
                      open={open === c.id}
                      onToggle={() => setOpen(open === c.id ? null : c.id)}
                      onPay={() => setPay({ child: c.id })}
                      onPerm={(k, v) => void savePerm(c, k, v)}
                      onUnlink={() => void unlink(c)}
                    />
                  ))}
                  {!shown.length ? (
                    <Surface style={styles.empty}>
                      <Text style={styles.emptyTitle}>No matches</Text>
                      <Text style={styles.emptyText}>No child matches this search or filter.</Text>
                      <PillButton label="Clear search and filter" tone="soft" onPress={() => { setQ(''); setFilter('all'); }} />
                    </Surface>
                  ) : null}
                </View>

                <SectionTitle title="Plan payments" action="New payment" onAction={() => setPay({ child: null })} />
                <Surface>
                  {payments === null ? (
                    <Text style={[styles.emptyText, { padding: 16 }]}>Couldn&apos;t load payments.</Text>
                  ) : payments.length ? (
                    payments.map((p, i) => {
                      const [label, bg, fg] = PAY_LABEL[p.status] ?? [p.status, palette.paper, palette.inkMuted];
                      return (
                        <View key={p.id} style={[styles.row, i > 0 && styles.divider]}>
                          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                            <Text style={styles.rowTitle}>{p.student_name} · {p.plan_name} for {lengthName(p.days)}</Text>
                            <Text style={type.small}>
                              {d.payment_options.currency} {Number(p.amount).toLocaleString()} · code {p.reference} · {niceDate(p.created_at)}
                              {p.status === 'rejected' && p.note ? ` · ${p.note}` : ''}
                            </Text>
                            <View style={[styles.pill, { backgroundColor: bg }]}><Text style={[styles.pillText, { color: fg }]}>{label}</Text></View>
                          </View>
                          {p.status === 'pending' ? <PillButton label="Withdraw" tone="danger" onPress={() => void withdraw(p)} /> : null}
                        </View>
                      );
                    })
                  ) : (
                    <View style={styles.empty}>
                      <IconBadge name="coins" />
                      <Text style={styles.emptyText}>No payments yet. Use Pay for a plan to upgrade or renew a child&apos;s plan.</Text>
                    </View>
                  )}
                </Surface>
              </>
            ) : (
              <Surface style={[styles.empty, { marginTop: 18 }]}>
                <IconBadge name="users" size={52} />
                <Text style={styles.emptyTitle}>No children linked yet</Text>
                <Text style={styles.emptyText}>Link your child&apos;s Eschool account to follow their grades, progress and plan, and to pay for Basic or Pro for them.</Text>
                <PillButton label="Link a child" onPress={() => router.push(linkPage as never)} />
              </Surface>
            )}

            {links.length ? (
              <>
                <SectionTitle title="Link requests" action="New request" onAction={() => router.push(linkPage as never)} />
                <Text style={[type.small, { marginTop: -6, marginBottom: 10 }]}>Requests that are waiting, declined or expired.</Text>
                <Surface>
                  {links.map((l, i) => (
                    <View key={l.id} style={[styles.row, i > 0 && styles.divider]}>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <Text style={styles.rowTitle}>{l.student_name || 'Student'}</Text>
                        <Text style={type.small}>{l.student_email_masked}</Text>
                        <Text style={type.small}>
                          {l.relationship ? `${l.relationship[0].toUpperCase()}${l.relationship.slice(1)} · ` : ''}
                          {l.status === 'pending'
                            ? `Requested ${niceDate(l.requested_at)}${l.expires_at ? ` · expires ${niceDate(l.expires_at)}` : ''}`
                            : l.status === 'declined' ? 'Your child declined this request' : 'This request expired'}
                        </Text>
                      </View>
                      <View style={{ gap: 6, alignItems: 'flex-end' }}>
                        <View style={[styles.pill, { backgroundColor: l.status === 'pending' ? palette.butter : palette.paper }]}>
                          <Text style={[styles.pillText, { color: l.status === 'pending' ? '#9A6A10' : palette.inkMuted }]}>{l.status}</Text>
                        </View>
                        {l.status === 'pending' ? (
                          <PillButton label="Resend" tone="soft" onPress={() => void resend(l)} />
                        ) : (
                          <PillButton label="Request again" tone="soft" onPress={() => router.push(linkPage as never)} />
                        )}
                        <PillButton label={l.status === 'pending' ? 'Cancel' : 'Remove'} tone="quiet" onPress={() => void cancel(l)} />
                      </View>
                    </View>
                  ))}
                </Surface>
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      {d && pay ? (
        <PayPlanSheet visible kids={kids} options={d.payment_options} start={pay.child} onClose={() => setPay(null)} onSent={() => void load()} />
      ) : null}
      {confirmEl}
      {toast.element}
    </View>
  );
}

function ChildCard({ c, waiting, open, onToggle, onPay, onPerm, onUnlink }: {
  c: Card; waiting?: Payment; open: boolean; onToggle: () => void; onPay: () => void; onPerm: (k: string, v: boolean) => void; onUnlink: () => void;
}) {
  const plan = c.plan;
  const tint = plan.key === 'pro' ? [palette.lilac, '#6A55C8'] : plan.key === 'basic' ? [palette.sky, '#2F6FC2'] : [palette.paper, palette.inkSoft];
  return (
    <Surface style={{ padding: 16, gap: 14 }}>
      <View style={styles.head} testID={`child-${c.id}`}>
        <Kid c={c} size={50} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
          <Text style={type.small} numberOfLines={1}>{c.relationship ? `${c.relationship} · ` : ''}linked{c.linked_at ? ` ${c.linked_at}` : ''}</Text>
          <Text style={type.small} numberOfLines={1}>{c.grade ? c.grade : !c.can_see_grades ? 'Grade hidden' : 'Grade not known yet'}</Text>
        </View>
        <View style={[styles.planBadge, { backgroundColor: tint[0] }]}>
          {plan.key !== 'free' ? <Icon name={plan.key === 'pro' ? 'crown' : 'star'} size={13} color={tint[1]} /> : null}
          <Text style={[styles.planBadgeText, { color: tint[1] }]}>{plan.name}</Text>
        </View>
      </View>

      <View style={styles.planBox}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          {plan.key === 'free' ? (
            <>
              <Text style={styles.rowTitle}>Free plan{plan.expired_plan ? <Text style={type.small}>  {plan.expired_plan} has ended</Text> : null}</Text>
              <Text style={type.small}>Upgrade to Basic or Pro to unlock more of Eschool.</Text>
            </>
          ) : (
            <>
              <Text style={styles.rowTitle}>{plan.name} · {plan.time_left}</Text>
              <Text style={type.small}>Ends {plan.expires_on}</Text>
              {plan.percent_left != null ? <View style={{ marginTop: 4 }}><Bar value={plan.percent_left} color={plan.ending_soon ? palette.amber : palette.teal} /></View> : null}
            </>
          )}
          {waiting ? (
            <View style={styles.wait}>
              <Icon name="clock" size={13} color="#9A6A10" />
              <Text style={styles.waitText}>{waiting.plan_name} for {lengthName(waiting.days)} paid, waiting to be confirmed</Text>
            </View>
          ) : null}
        </View>
        <PillButton label={plan.key === 'free' ? 'Upgrade' : 'Renew'} onPress={onPay} />
      </View>

      <View style={styles.tiles}>
        <Tile value={c.rank ? `#${c.rank}` : '-'} label="Monthly rank" bg={palette.butter} />
        <Tile value={thousands(c.ep_total)} label={`Total EP · Lv ${c.level || 1}`} bg={palette.sky} />
        <Tile value={c.can_see_grades && c.score ? c.score.letter : c.can_see_grades ? '-' : 'Hidden'} label={c.can_see_grades && c.score ? `Grade · ${c.score.percent}%` : 'Grade'} bg={palette.mint} />
        <Tile value={c.can_see_grades ? String(c.quiz_streak || 0) : 'Hidden'} label="Quiz streak" bg={palette.peach}>
          {c.can_see_grades && c.quiz_streak ? <Icon name="flame" size={15} color="#C8602D" /> : null}
        </Tile>
      </View>

      {c.can_see_grades ? (
        <View style={{ gap: 10 }}>
          <View style={styles.between}>
            <Text style={styles.sub}>Courses{c.courses.length ? ` · ${c.courses.length}` : ''}</Text>
            {c.has_summary && c.courses.length ? <Text style={type.small}>{c.avg_progress || 0}% overall</Text> : null}
          </View>
          {c.courses.length ? (
            c.courses.map((co) => (
              <View key={co.name} style={{ gap: 5 }}>
                <View style={styles.between}>
                  <Text style={[styles.course, { flex: 1 }]} numberOfLines={1}>{co.name}</Text>
                  <Text style={styles.coursePct}>{co.progress}%</Text>
                </View>
                <Bar value={co.progress} color={co.progress >= 100 ? palette.teal : palette.blue} />
              </View>
            ))
          ) : (
            <Text style={type.small}>{c.has_summary ? `${c.first_name} hasn't joined a course yet.` : `Progress shows up the next time ${c.first_name} opens their Eschool dashboard.`}</Text>
          )}
        </View>
      ) : (
        <Text style={styles.hidden}>Grades and course progress are hidden. Turn on Grades under Manage access to see them.</Text>
      )}

      <View style={styles.facts}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.sub}>Achievements</Text>
          {c.can_see_grades ? (
            <>
              <Text style={styles.fact}>
                {c.modules_completed || 0} {plural(c.modules_completed, 'module')} · {c.quizzes_passed || 0} {plural(c.quizzes_passed, 'quiz', 'quizzes')} · {c.courses_completed || 0} {plural(c.courses_completed, 'course')} done
              </Text>
              <Text style={type.small}>Module streak {c.module_streak || 0} · {c.ep_month || 0} EP this month</Text>
            </>
          ) : (
            <>
              <Text style={styles.fact}>Hidden</Text>
              <Text style={type.small}>{c.ep_month || 0} EP this month</Text>
            </>
          )}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.sub}>Teachers followed</Text>
          {c.teachers.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {c.teachers.slice(0, 6).map((t) => <Text key={t} style={styles.teacher}>{t}</Text>)}
              {c.teachers.length > 6 ? <Text style={styles.teacher}>+{c.teachers.length - 6}</Text> : null}
            </View>
          ) : (
            <Text style={styles.fact}>{c.can_see_grades ? 'None yet' : 'Hidden'}</Text>
          )}
        </View>
      </View>

      {open ? (
        <View style={styles.access}>
          <Text style={styles.sub}>What you can see</Text>
          {PERMISSIONS.map((x) => (
            <View key={x.key} style={styles.perm}>
              <View style={styles.permIcon}><Icon name={x.icon} size={16} color={palette.blue} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>{x.title}</Text>
                <Text style={type.small}>{x.desc}</Text>
              </View>
              <Toggle value={!!c.permissions[x.key]} onChange={(v) => onPerm(x.key, v)} label={x.title} />
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.actions}>
        <PillButton label="Message" tone="soft" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(c.id) } })} />
        <PillButton label={open ? 'Hide access' : 'Manage access'} tone="quiet" onPress={onToggle} />
        <PillButton label="Unlink" tone="danger" onPress={onUnlink} />
      </View>
      <Text style={styles.foot}>
        {c.has_summary && c.updated ? `Progress updated ${c.updated}` : c.has_summary ? 'Progress updates show once Grades is turned on' : 'No progress shared yet'}
      </Text>
    </Surface>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 16 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, color: palette.danger },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, padding: 14, marginTop: 12 },
  noticeText: { flex: 1, fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.ink },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18, height: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, height: 46 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  chipOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  chipText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  chipCount: { fontFamily: font.textBold, fontSize: 12, color: palette.inkFaint },
  sort: { height: 30, paddingHorizontal: 10, borderRadius: radii.pill, justifyContent: 'center' },
  sortOn: { backgroundColor: palette.blueSoft },
  sortText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkMuted },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: font.display, fontSize: 19, color: palette.ink },
  planBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 28, borderRadius: radii.pill, alignSelf: 'flex-start' },
  planBadgeText: { fontFamily: font.textBold, fontSize: 12.5 },
  planBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.paper, borderRadius: 16, padding: 12 },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  waitText: { flex: 1, fontFamily: font.textSemi, fontSize: 12.5, color: '#9A6A10' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sub: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase' },
  course: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  coursePct: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  hidden: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft, backgroundColor: palette.paper, borderRadius: 12, padding: 12 },
  facts: { flexDirection: 'row', gap: 12 },
  fact: { fontFamily: font.textSemi, fontSize: 13.5, lineHeight: 19, color: palette.ink },
  teacher: { fontFamily: font.textBold, fontSize: 12, color: palette.blueInk, backgroundColor: palette.blueSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  access: { gap: 10, backgroundColor: palette.paper, borderRadius: 16, padding: 12 },
  perm: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  permIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  foot: { fontFamily: font.textMedium, fontSize: 12, color: palette.inkFaint },
  row: { flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  rowTitle: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  pill: { alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3, marginTop: 2 },
  pillText: { fontFamily: font.textBold, fontSize: 11.5 },
  empty: { alignItems: 'center', gap: 10, padding: 22 },
  emptyTitle: { fontFamily: font.display, fontSize: 19, color: palette.ink },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
