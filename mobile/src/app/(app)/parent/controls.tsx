import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa, type IconName } from '@/components/Icon';
import { ChildChips, Kid } from '@/components/parent/parts';
import { SaveBar, Sheet, Toggle, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

type Person = { id: number; name: string; role: string };
type Controls = {
  alerts: { contact_requests: boolean; limit_reached: boolean };
  contacts: { mode: 'everyone' | 'teachers' | 'approved' | 'nobody'; allowed: Person[]; blocked: Person[] };
  features: Record<string, boolean>;
  screen_time: unknown;
};
type Data = {
  controls: Controls; link_id: number; pause: { active: boolean; message: string; until: string | null };
  pending: string[]; permissions: Record<string, boolean>; state: { blocked: boolean; reason: 'paused' | 'quiet' | 'limit' | null; until: string | null };
};
type Contact = {
  id: number; name: string; role: string; avatar_url?: string | null; status: 'allowed' | 'approved' | 'blocked'; sent: number; received: number; messages_week: number;
  calls: number; call_minutes: number; last_contact_at: string | null; first_contact?: string | null; child_follows?: boolean; last_message_at?: string | null;
};
type Req = { id: number; status: 'pending' | 'approved' | 'denied' | string; from_child: boolean; name: string; role: string; avatar_url?: string | null; created_at: string; past_messages: number; note?: string };
type Act = { at: string | null; category: string; icon: string; text: string };
type Child = { id: number; name: string; first_name: string; grade?: string; avatar_url?: string | null };

const FEATURES: { k: string; icon: IconName; t: string; d: string }[] = [
  { k: 'messaging', icon: 'mail', t: 'Messaging', d: 'Send and receive direct messages. Parents can always message their child.' },
  { k: 'calls', icon: 'phone', t: 'Voice and video calls', d: 'Make and receive calls. Parents can always call their child.' },
  { k: 'following', icon: 'userPlus', t: 'Following people', d: 'Follow teachers and other learners.' },
  { k: 'posting', icon: 'bulb', t: 'Posting study tips', d: 'Share tips on the Learning Strategies page.' },
  { k: 'uploads', icon: 'paperclip', t: 'Uploading files', d: 'Share files and resources with others.' },
];
const MODES: [Controls['contacts']['mode'], IconName, string, string][] = [
  ['everyone', 'globe', 'Everyone', 'Anyone on Eschool, except people you block.'],
  ['teachers', 'users', 'Teachers only', 'Teachers, plus people you approve.'],
  ['approved', 'checkCircle', 'Only people I approve', 'Anyone new needs your approval first.'],
  ['nobody', 'xCircle', 'Nobody', 'Only you and other linked parents.'],
];
const TABS: [string, IconName, string][] = [['overview', 'chart', 'Overview'], ['contacts', 'users', 'Contacts'], ['requests', 'bell', 'Requests'], ['features', 'sliders', 'Features'], ['activity', 'clock', 'Activity']];
const PAUSES: [string, string][] = [['30', 'For 30 minutes'], ['60', 'For 1 hour'], ['120', 'For 2 hours'], ['tomorrow', 'Until 6:00 tomorrow morning'], ['indefinite', 'Until I turn it back on']];
const BONUS: [number, string][] = [[15, '+15 minutes'], [30, '+30 minutes'], [60, '+1 hour'], [120, '+2 hours']];
const STATUS: Record<string, [string, string, string]> = { allowed: ['Allowed', palette.paper, palette.inkSoft], approved: ['Approved', palette.mint, '#1F8A6A'], blocked: ['Blocked', palette.dangerSoft, palette.danger] };

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
const whenShort = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
function rel(iso: string | null | undefined, now: number) {
  if (!iso) return 'never';
  const s = (now - new Date(iso).getTime()) / 1000;
  if (Number.isNaN(s)) return '';
  if (s < 120) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Manage learner (the old Parental controls): pause, who the child can talk to, requests, features and activity. */
export default function ManageLearner() {
  const { api } = useSession();
  const toast = useToast();
  const [kids, setKids] = useState<Child[] | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [d, setD] = useState<Data | null>(null);
  const [orig, setOrig] = useState<Controls | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [requests, setRequests] = useState<Req[]>([]);
  const [activity, setActivity] = useState<Act[] | null>(null);
  const [actF, setActF] = useState('all');
  const [tab, setTab] = useState('overview');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'pause' | 'bonus' | { chat: Contact } | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [loadedAt, setLoadedAt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      api
        .old<{ children: Child[] }>('/api/parent/children')
        .then((r) => {
          setKids(r.children ?? []);
          setActive((a) => a ?? r.children?.[0]?.id ?? null);
        })
        .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your children"));
    }, [api]),
  );

  const load = useCallback(
    (id: number, keepEdits = false) =>
      Promise.all([
        api.old<Data>(`/api/parent/children/${id}/controls`),
        api.old<{ contacts: Contact[] }>(`/api/parent/children/${id}/contacts`).catch(() => ({ contacts: [] as Contact[] })),
        api.old<{ requests: Req[] }>(`/api/parent/children/${id}/requests`).catch(() => ({ requests: [] as Req[] })),
      ])
        .then(([c, p, r]) => {
          setD((cur) => (keepEdits && cur ? { ...c, controls: cur.controls } : c));
          if (!keepEdits) setOrig(clone(c.controls));
          setContacts(p.contacts ?? []);
          setRequests(r.requests ?? []);
          setLoadedAt(Date.now());
          setError(null);
        })
        .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load controls")),
    [api],
  );
  useEffect(() => {
    if (active == null) return;
    void load(active);
    api
      .old<{ activity: Act[] }>(`/api/parent/children/${active}/activity`)
      .then((r) => setActivity(r.activity ?? []))
      .catch(() => setActivity([]));
  }, [active, load, api]);

  const kid = kids?.find((k) => k.id === active);
  const first = kid?.first_name ?? 'your child';
  const dirty = !!d && !!orig && JSON.stringify(d.controls) !== JSON.stringify(orig);
  const pendingReqs = requests.filter((r) => r.status === 'pending');
  const msgWaiting = !!d?.pending?.includes('messages');
  const edit = (f: (c: Controls) => void) => {
    setD((cur) => {
      if (!cur) return cur;
      const c = clone(cur.controls);
      f(c);
      return { ...cur, controls: c };
    });
  };

  const save = async () => {
    if (!d || active == null) return;
    setSaving(true);
    try {
      const payload = clone(d.controls) as unknown as Record<string, unknown> & { contacts: { allowed: unknown[]; blocked: unknown[] } };
      payload.contacts.allowed = d.controls.contacts.allowed.map((u) => u.id);
      payload.contacts.blocked = d.controls.contacts.blocked.map((u) => u.id);
      const r = await api.old<Data>(`/api/parent/children/${active}/controls`, { method: 'PUT', body: { controls: payload } });
      setD(r);
      setOrig(clone(r.controls));
      toast.show(`Saved. ${first} has been told about the new rules, and they apply straight away.`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setSaving(false);
    }
  };
  const rule = async (id: number, action: 'block' | 'unblock' | 'approve' | 'unapprove') => {
    if (dirty) return toast.show('Save or discard your other changes first.', true);
    if (active == null) return;
    setBusy(`${action}${id}`);
    try {
      await api.old(`/api/parent/children/${active}/contacts/${id}`, { method: 'POST', body: { action } });
      await load(active);
      toast.show({ block: `Blocked. They can no longer message or call ${first}.`, unblock: 'Unblocked.', approve: `Approved. They can now talk to ${first}.`, unapprove: 'Approval removed.' }[action]);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const decide = async (r: Req, decision: 'approve' | 'deny') => {
    if (active == null) return;
    setBusy(`d${r.id}`);
    try {
      await api.old(`/api/parent/contact-requests/${r.id}`, { method: 'POST', body: { decision, note: (notes[r.id] ?? '').trim() } });
      await load(active, dirty);
      toast.show(decision === 'approve' ? `Approved. ${first} can talk to them now.` : `Declined. ${first} has been told.`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const toggleMessages = async (on: boolean) => {
    if (!d) return;
    setBusy('perm');
    try {
      const r = await api.old<{ permissions?: Record<string, boolean>; pending?: string[] }>(`/api/parent/links/${d.link_id}/permissions`, { method: 'PATCH', body: { permissions: { messages: on } } });
      setD((cur) => (cur ? { ...cur, permissions: r.permissions ?? cur.permissions, pending: r.pending ?? [] } : cur));
      const now = r.permissions ?? d.permissions;
      toast.show(on ? `Request sent. ${first} will see it in their Settings, and you can read messages once they allow it.` : now.messages ? 'Saved.' : `Done. You don't see the content of ${first}'s messages. They have been told.`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const resume = async () => {
    if (active == null) return;
    setBusy('resume');
    try {
      await api.old(`/api/parent/children/${active}/pause`, { method: 'DELETE' });
      await load(active, dirty);
      toast.show(`Eschool is open again for ${first}.`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const pickChild = (id: number) => {
    if (id === active) return;
    if (dirty) return toast.show(`Save or discard your changes for ${first} before switching child.`, true);
    setD(null);
    setActivity(null);
    setActive(id);
  };

  const st = d?.state;
  const stateText = !d || !st?.blocked
    ? ''
    : st.reason === 'paused'
      ? `${d.pause.until ? `Paused until ${whenShort(d.pause.until)}.` : 'Paused until you turn it back on.'}${d.pause.message ? ` Your message: "${d.pause.message}"` : ''}`
      : st.reason === 'quiet' ? `Quiet hours are on until ${st.until}.` : "Today's time limit is used up.";

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Manage learner" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { if (active == null) return; setRefreshing(true); await load(active, dirty); setRefreshing(false); }} />}
      >
        <Text style={styles.lead}>
          See who your child talks to, decide who they can contact, switch features on or off, pause Eschool when you need to, and follow everything they do. Eschool enforces every rule, and your child is told when rules change.
        </Text>
        {kids === null && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} /> : null}
        {kids && !kids.length ? (
          <Surface style={styles.empty}>
            <IconBadge name="userPlus" size={48} />
            <Text style={styles.emptyTitle}>No linked children yet</Text>
            <Text style={styles.emptyText}>Link your child&apos;s account to set controls for them.</Text>
            <PillButton label="Link a child" onPress={() => router.push((pageByKey('parent-link')?.to ?? '/') as never)} />
          </Surface>
        ) : null}
        {kids && kids.length > 1 ? (
          <View style={{ marginTop: 14 }}>
            <ChildChips kids={kids} value={active ?? 0} onChange={(v) => pickChild(Number(v))} />
          </View>
        ) : null}
        {error ? <Text style={[type.small, { color: palette.danger, marginTop: 12 }]}>{error}</Text> : null}
        {kids?.length && !d && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} /> : null}

        {d ? (
          <>
            {st?.blocked ? (
              <View style={[styles.banner, { backgroundColor: st.reason === 'paused' ? palette.lilac : palette.butter }]}>
                <Icon name={st.reason === 'paused' ? 'clock' : 'alert'} size={18} color={st.reason === 'paused' ? '#6550C4' : '#9A6A10'} />
                <Text style={styles.bannerText}><Text style={{ fontFamily: font.textBold }}>Eschool is locked for {first} right now.</Text> {stateText}</Text>
                {st.reason === 'paused' ? <PillButton label="Resume now" onPress={() => void resume()} disabled={busy === 'resume'} /> : st.reason === 'limit' ? <PillButton label="Extra time" onPress={() => setSheet('bonus')} /> : null}
              </View>
            ) : null}
            {pendingReqs.length ? (
              <View style={[styles.banner, { backgroundColor: palette.sky }]}>
                <Icon name="bell" size={18} color="#2F6FC2" />
                <Text style={styles.bannerText}>
                  <Text style={{ fontFamily: font.textBold }}>{pendingReqs.length} contact request{pendingReqs.length > 1 ? 's' : ''} waiting for you.</Text> {first} can&apos;t talk to these people until you decide.
                </Text>
                <PillButton label="Review" onPress={() => setTab('requests')} />
              </View>
            ) : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
              {TABS.map(([k, icon, label]) => {
                const on = tab === k;
                return (
                  <Pressable key={k} onPress={() => { tap('select'); setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} style={[styles.tab, on && styles.tabOn]}>
                    <Icon name={icon} size={15} color={on ? '#fff' : palette.inkSoft} />
                    <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{label}</Text>
                    {k === 'requests' && pendingReqs.length ? <Text style={styles.badge}>{pendingReqs.length}</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {tab === 'overview' ? (
              <>
                <Card icon="clock" title="Pause Eschool">
                  <Text style={styles.body}>
                    {d.pause.active
                      ? `${first}'s Eschool is paused ${d.pause.until ? `until ${whenShort(d.pause.until)}` : 'until you turn it back on'}.`
                      : `Need a break, like dinner or family time? Pause stops Eschool for a while, with a message for ${first}. Work and progress are kept.`}
                  </Text>
                  <View style={{ flexDirection: 'row' }}>
                    {d.pause.active ? <PillButton label="Resume now" onPress={() => void resume()} disabled={busy === 'resume'} /> : <PillButton label="Pause now" tone="danger" onPress={() => setSheet('pause')} />}
                  </View>
                </Card>
                <Card icon="list" title="Rules in place" sub="Change these in the tabs above.">
                  <Rule icon="clock" label="Paused" state={d.pause.active ? 'Yes' : 'No'} on={d.pause.active} />
                  <Rule icon="users" label="Who can talk to them" state={MODES.find((m) => m[0] === d.controls.contacts.mode)?.[2] ?? ''} on={d.controls.contacts.mode !== 'everyone'} />
                  <Rule icon="xCircle" label="Blocked people" state={String(d.controls.contacts.blocked.length)} on={!!d.controls.contacts.blocked.length} />
                  <Rule icon="sliders" label="Features off" state={String(FEATURES.filter((f) => !d.controls.features[f.k]).length)} on={FEATURES.some((f) => !d.controls.features[f.k])} />
                  <Rule icon="eye" label="You can read messages" state={d.permissions.messages ? 'Yes' : msgWaiting ? 'Asked' : 'No'} on={!!d.permissions.messages} />
                </Card>
                <Card icon="message" title="Talking to most this week" right={`${contacts.length} contacts in total`} sub="Messages in the last 7 days.">
                  {(() => {
                    const top = contacts.filter((p) => p.messages_week).sort((a, b) => b.messages_week - a.messages_week).slice(0, 5);
                    return top.length ? (
                      <>
                        {top.map((p) => (
                          <View key={p.id} style={styles.person}>
                            <Kid c={{ id: p.id, name: p.name, avatar_url: p.avatar_url }} size={36} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.rowName}>{p.name} <Text style={styles.role}>{p.role}</Text></Text>
                              <Text style={type.small}>{p.messages_week} messages this week · last {rel(p.last_contact_at, loadedAt)}</Text>
                            </View>
                          </View>
                        ))}
                        <View style={{ flexDirection: 'row' }}><PillButton label="See all contacts" tone="quiet" onPress={() => setTab('contacts')} /></View>
                      </>
                    ) : (
                      <Empty icon="message" title="No messages this week" text={`${first} hasn't messaged anyone in the last 7 days.`} />
                    );
                  })()}
                </Card>
              </>
            ) : tab === 'contacts' ? (
              <>
                <Card icon="shield" title={`Who can talk to ${first}`} sub="Applies to messages and calls in both directions. You and other linked parents can always reach your child. Save to apply.">
                  {MODES.map(([k, icon, label, desc]) => {
                    const on = d.controls.contacts.mode === k;
                    return (
                      <Pressable key={k} onPress={() => { tap('select'); edit((c) => { c.contacts.mode = k; }); }} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.mode, on && styles.modeOn]}>
                        <Icon name={icon} size={18} color={on ? palette.blue : palette.inkSoft} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowName}>{label}</Text>
                          <Text style={type.small}>{desc}</Text>
                        </View>
                        <View style={[styles.radio, on && { borderColor: palette.blue }]}>{on ? <View style={styles.radioDot} /> : null}</View>
                      </Pressable>
                    );
                  })}
                  <Setting
                    icon="eye"
                    title={`Let me read ${first}'s messages`}
                    desc={`Without this you see who they talk to and how much, but not what is said. ${msgWaiting ? `Waiting for ${first} to allow it. Switch off to withdraw the request.` : `Turning this on asks ${first} first: it starts once they allow it in their Settings. Turning it off works straight away.`}`}
                    value={!!d.permissions.messages || msgWaiting}
                    onChange={(on) => void toggleMessages(on)}
                    disabled={busy === 'perm'}
                  />
                  <Setting icon="bell" title="Tell me when someone new wants to talk" desc="When a contact is waiting for your approval." value={d.controls.alerts.contact_requests} onChange={(on) => edit((c) => { c.alerts.contact_requests = on; })} />
                </Card>
                <Card icon="users" title={`Everyone ${first} talks to`} right={`${contacts.length} people`} sub="From messages, calls and people they follow. Newest contact first.">
                  {contacts.length ? (
                    contacts.map((p) => {
                      const [label, bg, fg] = STATUS[p.status] ?? STATUS.allowed;
                      return (
                        <View key={p.id} style={styles.contact} testID="contact">
                          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                            <Kid c={{ id: p.id, name: p.name, avatar_url: p.avatar_url }} size={40} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.rowName} numberOfLines={1}>{p.name}</Text>
                              <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
                                <Text style={styles.role}>{p.role}</Text>
                                <Text style={[styles.pill, { backgroundColor: bg, color: fg }]}>{label}</Text>
                              </View>
                            </View>
                          </View>
                          <Text style={type.small}>
                            Last contact {rel(p.last_contact_at, loadedAt)}
                            {p.first_contact ? ` · first ${new Date(p.first_contact).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                            {p.child_follows ? ` · ${first} follows them` : ''}
                          </Text>
                          <View style={styles.stats}>
                            {([[p.sent, 'Sent'], [p.received, 'Received'], [p.messages_week || 0, 'This week'], [p.calls, `Calls${p.call_minutes ? ` · ${p.call_minutes}m` : ''}`]] as const).map(([v, l]) => (
                              <View key={l} style={styles.stat}><Text style={styles.statV}>{v}</Text><Text style={styles.statL}>{l}</Text></View>
                            ))}
                          </View>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            <PillButton label="Messages" tone="soft" disabled={!(p.sent + p.received)} onPress={() => setSheet({ chat: p })} />
                            {p.status === 'blocked' ? (
                              <PillButton label="Unblock" tone="quiet" disabled={!!busy} onPress={() => void rule(p.id, 'unblock')} />
                            ) : (
                              <>
                                {p.status === 'approved' ? (
                                  <PillButton label="Remove approval" tone="quiet" disabled={!!busy} onPress={() => void rule(p.id, 'unapprove')} />
                                ) : (
                                  <PillButton label="Approve" tone="quiet" disabled={!!busy} onPress={() => void rule(p.id, 'approve')} />
                                )}
                                <PillButton label="Block" tone="danger" disabled={!!busy} onPress={() => void rule(p.id, 'block')} />
                              </>
                            )}
                          </View>
                        </View>
                      );
                    })
                  ) : (
                    <Empty icon="users" title="No contacts yet" text={`${first} hasn't messaged, called or followed anyone yet.`} />
                  )}
                </Card>
                <PeopleSearch childId={active ?? 0} d={d} onRule={(id, a) => void rule(id, a)} busy={!!busy} />
                <Card icon="list" title="Your lists">
                  <Text style={styles.sub}>Approved</Text>
                  <Names list={d.controls.contacts.allowed} kind="allowed" onRule={(id) => void rule(id, 'unapprove')} />
                  <Text style={[styles.sub, { marginTop: 6 }]}>Blocked</Text>
                  <Names list={d.controls.contacts.blocked} kind="blocked" onRule={(id) => void rule(id, 'unblock')} />
                </Card>
              </>
            ) : tab === 'requests' ? (
              <>
                <Card icon="bell" title="Waiting for you" sub={`When ${first} or someone else tries to make contact and your rules hold it back, it waits here. Nothing is sent until you approve.`}>
                  {pendingReqs.length ? (
                    pendingReqs.map((r) => (
                      <View key={r.id} style={styles.req}>
                        <ReqHead r={r} first={first} now={loadedAt} />
                        <TextInput value={notes[r.id] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [r.id]: v }))} maxLength={200} placeholder="Note for your child (optional)" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Note" />
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <PillButton label="Approve" disabled={busy === `d${r.id}`} onPress={() => void decide(r, 'approve')} />
                          <PillButton label="Decline" tone="danger" disabled={busy === `d${r.id}`} onPress={() => void decide(r, 'deny')} />
                        </View>
                      </View>
                    ))
                  ) : (
                    <Empty
                      icon="checkCircle"
                      title="All caught up"
                      text={d.controls.contacts.mode === 'everyone' ? 'Requests only appear when "Who can talk" is set to Teachers only or Only people I approve.' : 'No requests are waiting.'}
                    />
                  )}
                </Card>
                {requests.some((r) => r.status !== 'pending') ? (
                  <Card icon="clock" title="Earlier decisions">
                    {requests.filter((r) => r.status !== 'pending').slice(0, 20).map((r) => (
                      <View key={r.id} style={styles.req}>
                        <ReqHead r={r} first={first} now={loadedAt} />
                        <Text style={[styles.pill, { alignSelf: 'flex-start' }, r.status === 'approved' ? { backgroundColor: palette.mint, color: fgc('#1F8A6A') } : { backgroundColor: palette.dangerSoft, color: palette.danger }]}>
                          {r.status === 'approved' ? 'Approved' : 'Declined'}
                        </Text>
                      </View>
                    ))}
                  </Card>
                ) : null}
              </>
            ) : tab === 'features' ? (
              <>
                <Card icon="sliders" title={`What ${first} can do`} sub={`Switch a feature off to stop it. ${first} sees that a parent turned it off. Save to apply.`}>
                  {FEATURES.map((f) => (
                    <Setting key={f.k} icon={f.icon} title={f.t} desc={f.d} value={!!d.controls.features[f.k]} onChange={(on) => edit((c) => { c.features[f.k] = on; })} />
                  ))}
                </Card>
                <Card icon="bulb" title="Always available">
                  <Text style={styles.body}>Courses, quizzes, live classes and resources are never switched off here, so learning is not interrupted. Use Pause to stop all use.</Text>
                </Card>
              </>
            ) : (
              <Card icon="clock" title={`Everything ${first} did`} right="Last 30 days" sub="Learning, messages, calls, follows, posts, uploads and rule changes.">
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {([['all', 'All'], ['learning', 'Learning'], ['social', 'Messages & calls'], ['posts', 'Posts & uploads'], ['rules', 'Rules & requests']] as const).map(([k, l]) => (
                    <Pressable key={k} onPress={() => { tap('select'); setActF(k); }} accessibilityRole="button" accessibilityState={{ selected: actF === k }} aria-pressed={actF === k} style={[styles.chip, actF === k && styles.chipOn]}>
                      <Text style={[styles.chipText, actF === k && { color: palette.blue }]}>{l}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {activity === null ? (
                  <ActivityIndicator color={palette.blue} style={{ margin: 12 }} />
                ) : (() => {
                  const list = activity.filter((a) => actF === 'all' || a.category === actF);
                  if (!list.length) return <Empty icon="clock" title="Nothing here yet" text={`Activity shows up as ${first} uses Eschool.`} />;
                  const today = new Date(loadedAt).toDateString();
                  const yd = new Date(loadedAt - 864e5).toDateString();
                  let last = '';
                  return list.map((a, i) => {
                    const dt = a.at ? new Date(a.at) : null;
                    const lab = !dt ? 'Earlier' : dt.toDateString() === today ? 'Today' : dt.toDateString() === yd ? 'Yesterday' : dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
                    const head = lab !== last;
                    last = lab;
                    return (
                      <View key={i}>
                        {head ? <Text style={styles.dayHead}>{lab}</Text> : null}
                        <View style={styles.act}>
                          <IconBadge name={fromFa(a.icon)} size={32} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.actText}>{a.text}</Text>
                            {dt ? <Text style={type.small}>{dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</Text> : null}
                          </View>
                        </View>
                      </View>
                    );
                  });
                })()}
              </Card>
            )}
          </>
        ) : null}
      </ScrollView>
      <SaveBar visible={dirty} busy={saving} onSave={() => void save()} onDiscard={() => { if (orig && d) setD({ ...d, controls: clone(orig) }); toast.show('Changes discarded.'); }} />
      {sheet === 'pause' && active != null ? (
        <PauseSheet
          first={first}
          onClose={() => setSheet(null)}
          onGo={async (body) => {
            await api.old(`/api/parent/children/${active}/pause`, { method: 'POST', body });
            setSheet(null);
            await load(active, dirty);
            toast.show(`Eschool is paused for ${first}. They have been told.`);
          }}
        />
      ) : null}
      {sheet === 'bonus' && active != null ? (
        <BonusSheet
          onClose={() => setSheet(null)}
          onGo={async (m) => {
            await api.old(`/api/parent/children/${active}/bonus-time`, { method: 'POST', body: { minutes: m } });
            setSheet(null);
            await load(active, dirty);
            toast.show(`Added ${m} minutes for ${first} today.`);
          }}
        />
      ) : null}
      {sheet && typeof sheet === 'object' && active != null ? <ChatSheet childId={active} first={first} p={sheet.chat} now={loadedAt} onClose={() => setSheet(null)} /> : null}
      {toast.element}
    </View>
  );
}

function Card({ icon, title, sub, right, children }: { icon: IconName; title: string; sub?: string; right?: string; children: ReactNode }) {
  return (
    <Surface style={{ padding: 16, gap: 10, marginTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={styles.cardIcon}><Icon name={icon} size={16} color={palette.blue} /></View>
        <Text style={[styles.cardTitle, { flex: 1 }]}>{title}</Text>
        {right ? <Text style={type.small}>{right}</Text> : null}
      </View>
      {sub ? <Text style={type.small}>{sub}</Text> : null}
      {children}
    </Surface>
  );
}

function Rule({ icon, label, state, on }: { icon: IconName; label: string; state: string; on: boolean }) {
  return (
    <View style={styles.rule}>
      <Icon name={icon} size={16} color={palette.inkSoft} />
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Text style={[styles.pill, on ? { backgroundColor: palette.blueSoft, color: palette.blueDeep } : { backgroundColor: palette.paper, color: palette.inkMuted }]}>{state}</Text>
    </View>
  );
}

function Setting({ icon, title, desc, value, onChange, disabled }: { icon: IconName; title: string; desc: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={styles.setting}>
      <Icon name={icon} size={18} color={palette.inkSoft} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowName}>{title}</Text>
        <Text style={type.small}>{desc}</Text>
      </View>
      <Toggle value={value} onChange={onChange} label={title} disabled={disabled} />
    </View>
  );
}

function Names({ list, kind, onRule }: { list: Person[]; kind: 'allowed' | 'blocked'; onRule: (id: number) => void }) {
  if (!list.length) return <Text style={type.small}>Nobody yet.</Text>;
  return (
    <>
      {list.map((u) => (
        <View key={u.id} style={styles.res}>
          <Icon name={kind === 'blocked' ? 'xCircle' : 'checkCircle'} size={16} color={kind === 'blocked' ? palette.danger : palette.teal} />
          <Text style={[styles.body, { flex: 1 }]}>{u.name} <Text style={styles.role}>{u.role}</Text></Text>
          <PillButton label={kind === 'blocked' ? 'Unblock' : 'Remove'} tone="quiet" onPress={() => onRule(u.id)} />
        </View>
      ))}
    </>
  );
}

function ReqHead({ r, first, now }: { r: Req; first: string; now: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Kid c={{ id: r.id, name: r.name, avatar_url: r.avatar_url }} size={36} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.body}>
          {r.from_child ? <>{first} wants to talk to <Text style={styles.bold}>{r.name}</Text></> : <><Text style={styles.bold}>{r.name}</Text> wants to talk to {first}</>} <Text style={styles.role}>{r.role}</Text>
        </Text>
        <Text style={type.small}>
          {rel(r.created_at, now)}
          {r.past_messages ? ` · ${r.past_messages} earlier messages between them` : " · they haven't talked before"}
          {r.note ? ` · your note: "${r.note}"` : ''}
        </Text>
      </View>
    </View>
  );
}

/** Find a teacher or learner by name, to approve or block them ahead of time. */
function PeopleSearch({ childId, d, onRule, busy }: { childId: number; d: Data; onRule: (id: number, a: 'approve' | 'block') => void; busy: boolean }) {
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; users: Person[] } | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const t = q.trim();
    const n = ++seq.current;
    if (t.length < 2) return;
    const h = setTimeout(() => {
      api
        .old<{ users: Person[] }>(`/api/parent/children/${childId}/people?q=${encodeURIComponent(t)}`)
        .then((r) => n === seq.current && setFound({ q: t, users: r.users ?? [] }))
        .catch(() => n === seq.current && setFound({ q: t, users: [] }));
    }, 300);
    return () => clearTimeout(h);
  }, [api, childId, q]);
  const isA = (id: number) => d.controls.contacts.allowed.some((u) => u.id === id);
  const isB = (id: number) => d.controls.contacts.blocked.some((u) => u.id === id);
  const shown = q.trim().length >= 2 ? found?.users ?? null : null;
  return (
    <Card icon="search" title="Approve or block someone ahead of time" sub="Find a teacher or learner by name.">
      <TextInput value={q} onChangeText={setQ} placeholder="Type a name" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Find a person" />
      {shown ? (
        shown.length ? (
          shown.map((u) => (
            <View key={u.id} style={styles.res} testID="person-result">
              <Icon name="user" size={16} color={palette.inkSoft} />
              <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>{u.name} <Text style={styles.role}>{u.role}</Text></Text>
              {isA(u.id) ? <Text style={[styles.pill, { backgroundColor: palette.mint, color: fgc('#1F8A6A') }]}>Approved</Text> : <PillButton label="Approve" tone="quiet" disabled={busy} onPress={() => onRule(u.id, 'approve')} />}
              {isB(u.id) ? <Text style={[styles.pill, { backgroundColor: palette.dangerSoft, color: palette.danger }]}>Blocked</Text> : <PillButton label="Block" tone="danger" disabled={busy} onPress={() => onRule(u.id, 'block')} />}
            </View>
          ))
        ) : (
          <Text style={type.small}>Nobody found.</Text>
        )
      ) : null}
    </Card>
  );
}

function PauseSheet({ first, onClose, onGo }: { first: string; onClose: () => void; onGo: (body: Record<string, unknown>) => Promise<void> }) {
  const [v, setV] = useState('30');
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible onClose={onClose} title="Pause Eschool">
      <View style={{ gap: 10 }}>
        <Text style={type.small}>Pages show &quot;Paused by your parent&quot;, and messages and calls stop. Work and progress are kept.</Text>
        {PAUSES.map(([k, l]) => (
          <Pressable key={k} onPress={() => { tap('select'); setV(k); }} accessibilityRole="radio" accessibilityState={{ checked: v === k }} aria-checked={v === k} style={[styles.mode, v === k && styles.modeOn]}>
            <Text style={[styles.rowName, { flex: 1 }]}>{l}</Text>
            <View style={[styles.radio, v === k && { borderColor: palette.blue }]}>{v === k ? <View style={styles.radioDot} /> : null}</View>
          </Pressable>
        ))}
        <Text style={styles.label}>Message for your child (optional)</Text>
        <TextInput value={msg} onChangeText={setMsg} maxLength={200} placeholder={`e.g. Dinner time, ${first}!`} placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Message for your child" />
        {note ? <Text style={[type.small, { color: palette.danger }]}>{note}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="Cancel" quiet onPress={onClose} /></View>
          <View style={{ flex: 1.4 }}>
            <Btn
              title="Pause now"
              danger
              busy={busy}
              onPress={async () => {
                const body: Record<string, unknown> = { message: msg.trim() };
                if (v === 'tomorrow') body.until_tomorrow = true;
                else if (v !== 'indefinite') body.minutes = Number(v);
                setBusy(true);
                try {
                  await onGo(body);
                } catch (e) {
                  setNote(e instanceof Error ? e.message : 'Please try again.');
                  setBusy(false);
                }
              }}
            />
          </View>
        </View>
      </View>
    </Sheet>
  );
}

function BonusSheet({ onClose, onGo }: { onClose: () => void; onGo: (m: number) => Promise<void> }) {
  const [m, setM] = useState(15);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible onClose={onClose} title="Extra time today">
      <View style={{ gap: 10 }}>
        <Text style={type.small}>Adds to today&apos;s limit only. Tomorrow goes back to normal.</Text>
        {BONUS.map(([k, l]) => (
          <Pressable key={k} onPress={() => { tap('select'); setM(k); }} accessibilityRole="radio" accessibilityState={{ checked: m === k }} aria-checked={m === k} style={[styles.mode, m === k && styles.modeOn]}>
            <Text style={[styles.rowName, { flex: 1 }]}>{l}</Text>
          </Pressable>
        ))}
        {note ? <Text style={[type.small, { color: palette.danger }]}>{note}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="Cancel" quiet onPress={onClose} /></View>
          <View style={{ flex: 1.4 }}>
            <Btn title="Add time" busy={busy} onPress={async () => { setBusy(true); try { await onGo(m); } catch (e) { setNote(e instanceof Error ? e.message : 'Please try again.'); setBusy(false); } }} />
          </View>
        </View>
      </View>
    </Sheet>
  );
}

/** One conversation of the child's, when they let the parent read messages. */
function ChatSheet({ childId, first, p, now, onClose }: { childId: number; first: string; p: Contact; now: number; onClose: () => void }) {
  const { api } = useSession();
  const { height } = useWindowDimensions();
  const [msgs, setMsgs] = useState<{ from_child: boolean; text: string; at: string }[] | null>(null);
  const [err, setErr] = useState<'locked' | string | null>(null);
  useEffect(() => {
    api
      .old<{ messages: { from_child: boolean; text: string; at: string }[] }>(`/api/parent/children/${childId}/contacts/${p.id}/messages`)
      .then((r) => setMsgs(r.messages ?? []))
      .catch((e) => setErr(e instanceof ApiError && (e.body as { code?: string } | null)?.code === 'no_access' ? 'locked' : e instanceof Error ? e.message : 'Please try again.'));
  }, [api, childId, p.id]);
  return (
    <Sheet visible onClose={onClose} title={`${first} and ${p.name}`}>
      <Text style={[type.small, { marginBottom: 10 }]}>{p.sent} sent · {p.received} received · last {rel(p.last_message_at, now)}</Text>
      <ScrollView style={{ maxHeight: height * 0.6 }} contentContainerStyle={{ gap: 8 }}>
        {err === 'locked' ? (
          <Empty icon="lock" title="Message reading is off" text={`Turn on "Let me read ${first}'s messages" in the Contacts tab to see what they say. ${first} will be told.`} />
        ) : err ? (
          <Text style={[type.small, { color: palette.danger }]}>{err}</Text>
        ) : !msgs ? (
          <ActivityIndicator color={palette.blue} />
        ) : msgs.length ? (
          msgs.map((m, i) => (
            <View key={i} style={[styles.msg, m.from_child ? styles.msgChild : styles.msgThem]}>
              <Text style={styles.msgWho}>{m.from_child ? first : p.name}</Text>
              <Text style={styles.msgText}>{m.text}</Text>
              <Text style={styles.msgAt}>{new Date(m.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
          ))
        ) : (
          <Empty icon="message" title="No messages" text="They have only called or followed each other." />
        )}
      </ScrollView>
    </Sheet>
  );
}

function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <IconBadge name={icon} size={44} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function Btn({ title, onPress, quiet, danger, busy }: { title: string; onPress: () => void; quiet?: boolean; danger?: boolean; busy?: boolean }) {
  return (
    <Pressable
      onPress={() => { tap(danger ? 'error' : 'light'); onPress(); }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      style={({ pressed }) => [styles.btn, quiet && { backgroundColor: palette.paper }, danger && { backgroundColor: palette.danger }, (pressed || busy) && { opacity: 0.8 }]}
    >
      {busy ? <ActivityIndicator size="small" color={quiet ? palette.ink: fgc('#fff')} /> : null}
      <Text style={[styles.btnText, quiet && { color: palette.ink }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, padding: 14, marginTop: 14, flexWrap: 'wrap' },
  bannerText: { flex: 1, minWidth: 180, fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.ink },
  tabs: { gap: 6, marginTop: 18, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  badge: { fontFamily: font.textBold, fontSize: 11, color: '#fff', backgroundColor: palette.danger, minWidth: 18, textAlign: 'center', paddingHorizontal: 5, borderRadius: 999, overflow: 'hidden' },
  cardIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  body: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
  bold: { fontFamily: font.textBold, color: palette.ink },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  pill: { fontFamily: font.textBold, fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowName: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  role: { fontFamily: font.textBold, fontSize: 11, color: palette.inkMuted, textTransform: 'capitalize' },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  modeOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: palette.blue },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  contact: { gap: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  stats: { flexDirection: 'row', gap: 6 },
  stat: { flex: 1, backgroundColor: palette.paper, borderRadius: 12, paddingVertical: 6, alignItems: 'center' },
  statV: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  statL: { fontFamily: font.textSemi, fontSize: 10.5, color: palette.inkMuted },
  sub: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase' },
  res: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  req: { gap: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46, backgroundColor: palette.surface },
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: -4 },
  chip: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.paper, justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blueSoft },
  chipText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  dayHead: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.6, color: palette.inkMuted, textTransform: 'uppercase', marginTop: 12, marginBottom: 2 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  actText: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 19, color: palette.ink },
  msg: { borderRadius: 14, padding: 10, gap: 3, maxWidth: '86%' },
  msgChild: { alignSelf: 'flex-end', backgroundColor: palette.blueSoft },
  msgThem: { alignSelf: 'flex-start', backgroundColor: palette.paper },
  msgWho: { fontFamily: font.textBold, fontSize: 11, color: palette.inkMuted },
  msgText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.ink },
  msgAt: { fontFamily: font.textMedium, fontSize: 10.5, color: palette.inkFaint },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radii.button, backgroundColor: palette.blue },
  btnText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  empty: { alignItems: 'center', gap: 8, padding: 18 },
  emptyTitle: { fontFamily: font.display, fontSize: 17, color: palette.ink, textAlign: 'center' },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
