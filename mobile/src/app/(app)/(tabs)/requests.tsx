import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Avatar, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { Tile } from '@/components/parent/parts';
import { Toggle, useToast } from '@/components/settings/kit';
import { Facts, TeacherForms, type Form } from '@/components/teacher/sheets';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { day, dt, fmt, listOf, loadTeaching, money, needsReport, plural, type Eng, type Payment, type Profile, type Session } from '@/lib/teacher';
import { bgc, fgc } from '@/lib/appearance';

type Tab = 'requests' | 'learners' | 'lessons' | 'pay';
type Sess = Session & { eng: Eng };
const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'requests', label: 'Requests', icon: 'mail' },
  { key: 'learners', label: 'My learners', icon: 'users' },
  { key: 'lessons', label: 'Lessons', icon: 'calendar' },
  { key: 'pay', label: 'Payments', icon: 'coins' },
];
const chat = (id: number) => {
  tap('light');
  router.push({ pathname: '/chat/[id]', params: { id: String(id) } });
};
const initialsOf = (n: string) => n.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();

/**
 * Lesson requests (the old /teacher-parent page, "Parent requests"): answer families' requests, the families you teach,
 * your lessons (book, report, cancel) and what parents have paid, with "taking new learners" at the top.
 */
export default function RequestsScreen() {
  const { api } = useSession();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [eng, setEng] = useState<Eng[] | null>(null);
  const [profile, setProfile] = useState<Profile>({});
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('requests');
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [switching, setSwitching] = useState(false);
  const [now, setNow] = useState(0);
  const toast = useToast();
  const applied = useRef<string | undefined>(undefined);

  const load = useCallback(
    () =>
      loadTeaching(api)
        .then((r) => {
          setEng(r.eng);
          setProfile(r.profile);
          setNow(Date.now());
          setError(null);
          if (params.tab !== applied.current) {
            applied.current = params.tab;
            if (TABS.some((t) => t.key === params.tab)) setTab(params.tab as Tab);
          }
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load your requests. Pull down to try again.')),
    [api, params.tab],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const E = eng ?? [];
  const pend = E.filter((e) => e.status === 'pending');
  const mine = E.filter((e) => e.status === 'active');
  const waitPay = E.filter((e) => e.status === 'accepted');
  const sess: Sess[] = E.flatMap((e) => (e.sessions || []).map((s) => ({ ...s, eng: e })));
  const week = now + 7 * 864e5;
  const upcoming = sess.filter((s) => {
    const d = dt(s.starts_at);
    return s.status === 'scheduled' && !!d && d.getTime() >= now - (s.minutes || 60) * 60000 && !needsReport(s, now);
  });
  const toReport = sess.filter((s) => needsReport(s, now));
  let earned = 0;
  let pendingPay = 0;
  E.forEach((e) => (e.payments || []).forEach((x) => {
    if (x.status === 'confirmed') earned += x.amount;
    if (x.status === 'pending') pendingPay += x.amount;
  }));
  const done = sess.filter((s) => s.status === 'completed');
  const accepting = profile.accepting !== 0;

  const toggleAccepting = (on: boolean) => {
    const p = profile;
    setSwitching(true);
    api.old('/api/tutor-profile', {
      method: 'POST',
      body: {
        headline: p.headline || '', bio: p.bio || '', subjects: listOf(p.subjects), levels: listOf(p.levels), qualifications: listOf(p.qualifications),
        experience_years: p.experience_years ?? null, rate: p.rate ?? null, session_minutes: p.session_minutes || 60, mode: p.mode || 'online',
        location: p.location || '', availability: p.availability || '', accepting: on,
      },
    })
      .then(() => {
        setProfile({ ...p, accepting: on ? 1 : 0 });
        toast.show(on ? "You're taking new learners. Parents can send you requests." : "New requests are paused. Families you already teach aren't affected.");
      })
      .catch((e) => toast.show(e instanceof Error ? e.message : 'Please try again.', true))
      .finally(() => setSwitching(false));
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Parent requests" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={palette.blue} />}
      >
        <Text style={styles.lead}>Parents send you requests to teach their child. Accept or decline them here, then manage the families you teach, your lessons and what parents have paid.</Text>

        <Surface style={styles.accept}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>{accepting ? 'Taking new learners' : 'Not taking new learners'}</Text>
            <Text style={styles.meta}>{eng ? (profile.rate ? `${money(profile.rate)} · ${profile.session_minutes || 60} min a lesson` : 'Set your fee in lesson details') : 'Loading...'}</Text>
          </View>
          <Toggle value={accepting} onChange={toggleAccepting} label="Taking new private learners" disabled={!eng || switching} />
        </Surface>
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          <PillButton label="Lesson details" tone="quiet" onPress={() => router.push((pageByKey('teacher-settings')?.to ?? '/') as never)} />
        </View>

        {!eng && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={() => void load()} />
          </View>
        ) : null}

        {eng ? (
          <>
            <View style={styles.tiles}>
              <Tile value={String(pend.length)} label="Waiting for you" sub={pend.length ? 'Answer soon' : 'All answered'} bg={palette.butter} />
              <Tile value={String(mine.length)} label="Your learners" sub={waitPay.length ? `${waitPay.length} accepted, waiting to pay` : 'Paid and learning'} bg={palette.sky} />
              <Tile value={String(upcoming.filter((s) => (dt(s.starts_at)?.getTime() ?? 0) <= week).length)} label="Lessons this week" sub={toReport.length ? `${toReport.length} to report` : 'Up to date'} bg={palette.lilac} />
              <Tile value={String(done.length)} label="Lessons taught" sub={`${Math.round(done.reduce((a, s) => a + (s.minutes || 0), 0) / 6) / 10} hours`} bg={palette.mint} />
            </View>
            <View style={[styles.payTile]}>
              <Text style={styles.meta}>Paid by parents</Text>
              <Text style={styles.payValue}>{money(earned)}</Text>
              <Text style={styles.meta}>{pendingPay ? `${money(pendingPay)} being checked` : 'Confirmed by eSchool'}</Text>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
              {TABS.map((t) => {
                const on = tab === t.key;
                const count = t.key === 'requests' ? pend.length : t.key === 'lessons' ? toReport.length : 0;
                return (
                  <Pressable
                    key={t.key}
                    testID={`tab-${t.key}`}
                    onPress={() => {
                      tap('select');
                      setTab(t.key);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    style={[styles.tab, on && styles.tabOn]}
                  >
                    <Icon name={t.icon} size={16} color={on ? '#fff' : palette.inkSoft} />
                    <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{t.label}</Text>
                    {count ? (
                      <View style={[styles.tabCount, on && { backgroundColor: bgc('rgba(255,255,255,0.25)') }]}>
                        <Text style={[styles.tabCountText, on && { color: fgc('#fff') }]}>{count}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {tab === 'requests' ? (
              <>
                {pend.length ? pend.map((e) => <RequestCard key={e.id} e={e} onForm={setForm} />) : (
                  <Empty icon="mail" title="No requests waiting"
                    text={accepting ? 'When a parent asks you to teach their child, it shows up here and in your notifications. Parents find you on their Teachers page.'
                      : "You are not taking new learners, so parents can't send requests. Switch it on at the top of this page."} />
                )}
                {waitPay.length ? (
                  <>
                    <Section title="Accepted, waiting for the parent to pay" sub="They become your learners once eSchool confirms the payment" />
                    {waitPay.map((e) => <LearnerCard key={e.id} e={e} onForm={setForm} />)}
                  </>
                ) : null}
                <Closed list={E.filter((e) => e.status === 'declined' || e.status === 'cancelled')} />
              </>
            ) : tab === 'learners' ? (
              <>
                {mine.length ? mine.map((e) => <LearnerCard key={e.id} e={e} onForm={setForm} />) : (
                  <Empty icon="users" title="No learners yet" text="A child becomes your learner once you accept the request and the parent's payment is confirmed. Accepted requests waiting for payment are under Requests." />
                )}
                {E.some((e) => e.status === 'ended') ? (
                  <>
                    <Section title="Ended" sub={String(E.filter((e) => e.status === 'ended').length)} />
                    {E.filter((e) => e.status === 'ended').map((e) => <LearnerCard key={e.id} e={e} onForm={setForm} />)}
                  </>
                ) : null}
              </>
            ) : tab === 'lessons' ? (
              <Lessons toReport={toReport} upcoming={upcoming} history={sess.filter((s) => s.status !== 'scheduled')} now={now} onForm={setForm} />
            ) : (
              <Payments eng={E} />
            )}

            <View style={styles.help}>
              <Icon name="bulb" size={16} color={palette.inkMuted} />
              <Text style={styles.helpText}>
                How it works: a parent sends a request from their Teachers page. You accept with your fee, the parent pays eSchool with M-Pesa, and once eSchool confirms the payment the paid lessons appear here for you to book. After each lesson, record what happened so the parent gets a report. Keep all arrangements and payments on eSchool.
              </Text>
            </View>
          </>
        ) : null}
      </ScrollView>
      <TeacherForms
        form={form}
        profile={profile}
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

function Who({ e, sub, pill }: { e: Eng; sub: string; pill?: { text: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'plain' } }) {
  return (
    <View style={styles.who}>
      <Avatar url={e.child.avatar_url} initials={initialsOf(e.child.name)} id={e.child.id} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title}>{e.child.name} · {e.subject}</Text>
        <Text style={styles.meta}>{sub}</Text>
        {pill ? <Text style={[styles.pill, PILL[pill.tone]]}>{pill.text}</Text> : null}
      </View>
    </View>
  );
}
const PILL = {
  ok: { color: fgc('#047857'), backgroundColor: bgc('#ECFDF5') },
  warn: { color: fgc('#B45309'), backgroundColor: bgc('#FFFBEB') },
  bad: { color: fgc('#B91C1C'), backgroundColor: bgc('#FEF2F2') },
  info: { color: palette.blue, backgroundColor: palette.blueSoft },
  plain: { color: palette.inkSoft, backgroundColor: palette.paper },
};

function RequestCard({ e, onForm }: { e: Eng; onForm: (f: Form) => void }) {
  return (
    <Surface style={styles.card}>
      <View testID={`req-${e.id}`}>
        <Who e={e} sub={`Asked by ${e.parent.name} (parent) · ${day(e.created_at)}`} pill={{ text: 'Waiting for you', tone: 'warn' }} />
        <View style={{ marginTop: 12 }}>
          <Facts eng={e} />
        </View>
        {e.goals ? <Text style={styles.quote}><Text style={{ fontFamily: font.textBold }}>Goals: </Text>{e.goals}</Text> : null}
        {e.message ? <Text style={styles.quote}>“{e.message}”</Text> : null}
        <View style={styles.acts}>
          <PillButton label="Accept" onPress={() => onForm({ kind: 'accept', eng: e })} testID={`accept-${e.id}`} />
          <PillButton label="Decline" tone="danger" onPress={() => onForm({ kind: 'decline', eng: e })} testID={`decline-${e.id}`} />
          <PillButton label="Ask the parent a question" tone="quiet" onPress={() => chat(e.parent.id)} />
        </View>
      </View>
    </Surface>
  );
}

function LearnerCard({ e, onForm }: { e: Eng; onForm: (f: Form) => void }) {
  const paid = e.sessions_paid;
  const t = Math.max(1, paid);
  const att = (e.sessions || []).filter((s) => s.status === 'completed');
  const pill = e.status === 'active' ? { text: 'Lessons paid', tone: 'ok' as const } : e.status === 'accepted' ? { text: 'Waiting for the parent to pay', tone: 'warn' as const } : { text: 'Ended', tone: 'plain' as const };
  return (
    <Surface style={styles.card}>
      <View testID={`learner-${e.id}`}>
        <Who e={e} pill={pill}
          sub={`Parent: ${e.parent.name} · ${e.mode_label} · ${money(e.rate)} a lesson, ${e.session_minutes} min${e.status === 'ended' && e.ended_at ? ` · ended ${day(e.ended_at)}` : ''}`} />
        {paid ? (
          <View style={styles.prog}>
            <View style={styles.rowBetween}>
              <Text style={styles.progText}><Text style={{ fontFamily: font.textHeavy }}>{e.sessions_left}</Text> paid {e.sessions_left === 1 ? 'lesson' : 'lessons'} left to book</Text>
              <Text style={styles.meta}>{e.sessions_used} of {paid} taught or missed</Text>
            </View>
            <View style={styles.stack} accessible accessibilityLabel={`${e.sessions_used} done, ${e.sessions_booked} booked, ${e.sessions_left} to book`}>
              <View style={{ width: `${(e.sessions_used / t) * 100}%`, backgroundColor: bgc('#10b981') }} />
              <View style={{ width: `${(e.sessions_booked / t) * 100}%`, backgroundColor: palette.blue }} />
              <View style={{ width: `${(e.sessions_left / t) * 100}%`, backgroundColor: bgc('#f59e0b') }} />
            </View>
            <View style={styles.key}>
              <Key color="#10b981" text={`Done ${e.sessions_used}`} />
              <Key color={palette.blue} text={`Booked ${e.sessions_booked}`} />
              <Key color="#f59e0b" text={`To book ${e.sessions_left}`} />
              {att.length ? <Text style={styles.keyText}>Attendance {e.attended != null ? Math.round((e.attended / att.length) * 100) : 100}%</Text> : null}
              {e.avg_session_rating ? <Text style={styles.keyText}>Parent rating {e.avg_session_rating}★</Text> : null}
            </View>
          </View>
        ) : e.status === 'accepted' ? (
          <Text style={styles.quote}>You accepted on {day(e.responded_at)}. Lessons can be booked as soon as {e.parent.name} pays and eSchool confirms it. You&apos;ll get a notification.</Text>
        ) : null}
        {e.goals ? (
          <Text style={styles.quote}>
            <Text style={{ fontFamily: font.textBold }}>Goals: </Text>{e.goals}
            {e.preferred_times ? <><Text>{'\n'}</Text><Text style={{ fontFamily: font.textBold }}>Times that suit them: </Text>{e.preferred_times}</> : null}
          </Text>
        ) : null}
        {e.status !== 'ended' ? (
          <View style={styles.acts}>
            {e.status === 'active' ? <PillButton label="Book a lesson" disabled={!e.sessions_left} onPress={() => onForm({ kind: 'book', eng: e })} testID={`book-${e.id}`} /> : null}
            <PillButton label="Message parent" tone="quiet" onPress={() => chat(e.parent.id)} />
            <PillButton label={`Message ${e.child.first_name}`} tone="quiet" onPress={() => chat(e.child.id)} />
            <PillButton label="Stop teaching" tone="danger" onPress={() => onForm({ kind: 'end', eng: e })} testID={`end-${e.id}`} />
          </View>
        ) : null}
      </View>
    </Surface>
  );
}
const Key = ({ color, text }: { color: string; text: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
    <Text style={styles.keyText}>{text}</Text>
  </View>
);

function Closed({ list }: { list: Eng[] }) {
  if (!list.length) return null;
  return (
    <>
      <Section title="Earlier requests" sub={String(list.length)} />
      <Surface>
        {list.map((e, i) => (
          <View key={e.id} style={[styles.row, i > 0 && styles.divider]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>{e.child.name} · {e.subject}</Text>
              <Text style={styles.meta}>{e.parent.name} · {day(e.responded_at || e.ended_at || e.created_at)}</Text>
            </View>
            <Text style={[styles.pill, PILL.plain]}>{e.status === 'declined' ? 'You declined' : 'Parent withdrew'}</Text>
          </View>
        ))}
      </Surface>
    </>
  );
}

function Lessons({ toReport, upcoming, history, now, onForm }: { toReport: Sess[]; upcoming: Sess[]; history: Sess[]; now: number; onForm: (f: Form) => void }) {
  const t = (s: Sess) => dt(s.starts_at)?.getTime() ?? 0;
  const up = [...upcoming].sort((a, b) => t(a) - t(b));
  const past = [...history].sort((a, b) => t(b) - t(a));
  const rep = [...toReport].sort((a, b) => t(a) - t(b));
  return (
    <>
      {rep.length ? (
        <>
          <Section title="Needs a report" sub="The parent is waiting to hear how it went" />
          {rep.map((s) => <LessonCard key={s.id} s={s} mode="report" now={now} onForm={onForm} />)}
        </>
      ) : null}
      <Section title="Coming up" sub={String(up.length)} />
      {up.length ? up.map((s) => <LessonCard key={s.id} s={s} mode="upcoming" now={now} onForm={onForm} />) : (
        <Empty icon="calendar" title="Nothing booked" text="Book lessons for families who have paid, under My learners." />
      )}
      {past.length ? (
        <>
          <Section title="Past lessons" sub={String(past.length)} />
          {past.slice(0, 30).map((s) => <LessonCard key={s.id} s={s} mode="past" now={now} onForm={onForm} />)}
        </>
      ) : null}
    </>
  );
}

function LessonCard({ s, mode, now, onForm }: { s: Sess; mode: 'report' | 'upcoming' | 'past'; now: number; onForm: (f: Form) => void }) {
  const e = s.eng;
  const st: Record<string, [keyof typeof PILL, string]> = {
    completed: ['ok', 'Taught'], missed: ['bad', 'Missed'], cancelled: ['plain', 'Cancelled'],
    scheduled: mode === 'report' ? ['warn', 'Needs a report'] : ['info', 'Booked'],
  };
  const [tone, label] = st[s.status] ?? ['plain', s.status];
  const soon = (dt(s.starts_at)?.getTime() ?? 0) < now + 15 * 60000;
  return (
    <Surface style={styles.card}>
      <View style={{ flexDirection: 'row', gap: 12 }} testID={`lesson-${s.id}`}>
        <View style={[styles.date, mode !== 'upcoming' && { backgroundColor: palette.paper }]}>
          <Text style={styles.dateSmall}>{fmt(s.starts_at, { month: 'short' })}</Text>
          <Text style={styles.dateNum}>{fmt(s.starts_at, { day: 'numeric' })}</Text>
          <Text style={styles.dateSmall}>{fmt(s.starts_at, { weekday: 'short' })}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={styles.title}>{e.child.name} · {e.subject}</Text>
          <Text style={[styles.pill, PILL[tone], { marginTop: 0 }]}>{label}</Text>
          <Text style={styles.meta}>{fmt(s.starts_at, { hour: '2-digit', minute: '2-digit', hour12: false })} · {s.minutes} min{s.topic ? ` · ${s.topic}` : ''}</Text>
          {s.link ? <Text style={styles.linkText} onPress={() => void Linking.openURL(s.link!)} numberOfLines={1}>{s.link}</Text> : null}
          {s.status === 'completed' || s.status === 'missed' || s.teacher_notes ? (
            <View style={styles.report}>
              {s.child_attended === 0 ? <Text style={styles.reportText}><Text style={{ fontFamily: font.textBold }}>{e.child.first_name} did not attend.</Text></Text> : null}
              {s.teacher_notes ? <Text style={styles.reportText}><Text style={{ fontFamily: font.textBold }}>Your notes: </Text>{s.teacher_notes}</Text> : null}
              {s.homework ? <Text style={styles.reportText}><Text style={{ fontFamily: font.textBold }}>Homework: </Text>{s.homework}</Text> : null}
              {s.parent_rating ? <Text style={styles.reportText}><Text style={{ fontFamily: font.textBold }}>Parent&apos;s rating: </Text>{'★★★★★'.slice(0, s.parent_rating)}{s.parent_comment ? ` “${s.parent_comment}”` : ''}</Text> : null}
              {s.parent_report ? <Text style={styles.reportText}><Text style={{ fontFamily: font.textBold, color: palette.danger }}>Parent reported a problem: </Text>{s.parent_report}</Text> : null}
            </View>
          ) : null}
        </View>
      </View>
      {s.status === 'scheduled' ? (
        <View style={styles.acts}>
          {mode === 'report' || soon ? <PillButton label="Record lesson" onPress={() => onForm({ kind: 'report', s, eng: e })} testID={`record-${s.id}`} /> : null}
          <PillButton label={`Call ${e.child.first_name}`} tone="quiet" onPress={() => chat(e.child.id)} />
          <PillButton label="Cancel" tone="danger" onPress={() => onForm({ kind: 'cancel', s, eng: e })} testID={`cancel-${s.id}`} />
        </View>
      ) : null}
    </Surface>
  );
}

function Payments({ eng }: { eng: Eng[] }) {
  const rows: (Payment & { eng: Eng })[] = eng.flatMap((e) => (e.payments || []).map((p) => ({ ...p, eng: e })));
  rows.sort((a, b) => (dt(b.created_at)?.getTime() ?? 0) - (dt(a.created_at)?.getTime() ?? 0));
  const ok = rows.filter((p) => p.status === 'confirmed');
  const month = fmt(new Date().toISOString(), { month: 'short', year: 'numeric' });
  const thisMonth = ok.filter((p) => fmt(p.decided_at || p.created_at, { month: 'short', year: 'numeric' }) === month).reduce((a, p) => a + p.amount, 0);
  const ST: Record<string, [keyof typeof PILL, string]> = { confirmed: ['ok', 'Confirmed'], pending: ['warn', 'Being checked by eSchool'], rejected: ['bad', 'Not confirmed'], cancelled: ['plain', 'Cancelled'] };
  return (
    <>
      <View style={[styles.tiles, { marginTop: 4 }]}>
        <Tile value={money(thisMonth)} label="Paid this month" bg={palette.mint} />
        <Tile value={money(ok.reduce((a, p) => a + p.amount, 0))} label="Paid all time" bg={palette.lilac} />
        <Tile value={money(rows.filter((p) => p.status === 'pending').reduce((a, p) => a + p.amount, 0))} label="Being checked" bg={palette.butter} />
      </View>
      {rows.length ? (
        <Surface style={{ marginTop: 12 }}>
          {rows.map((p, i) => {
            const [tone, label] = ST[p.status] ?? ['plain', p.status];
            return (
              <View key={p.id} style={[styles.row, i > 0 && styles.divider]}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={styles.title} numberOfLines={1}>{p.eng.child.name}</Text>
                  <Text style={styles.meta}>{plural(p.sessions, 'lesson')} of {p.eng.subject} · {p.eng.parent.name} · {day(p.decided_at || p.created_at)}</Text>
                  <Text style={[styles.pill, PILL[tone]]}>{label}</Text>
                </View>
                <Text style={styles.amount}>{money(p.amount)}</Text>
              </View>
            );
          })}
        </Surface>
      ) : (
        <Empty icon="coins" title="No payments yet" text="When a parent pays for lessons with you, the payment shows here once eSchool has checked it." />
      )}
      <Text style={[styles.meta, { marginTop: 12 }]}>
        These are the amounts parents paid eSchool for your lessons. eSchool pays teachers on its payout schedule; if a payment looks wrong, contact Help &amp; Support.
      </Text>
    </>
  );
}

const Section = ({ title, sub }: { title: string; sub?: string }) => (
  <View style={styles.section}>
    <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
    {sub ? <Text style={styles.meta}>{sub}</Text> : null}
  </View>
);

function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <Surface style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={24} color={palette.blue} /></View>
      <Text style={styles.title}>{title}</Text>
      <Text style={[styles.meta, { textAlign: 'center' }]}>{text}</Text>
    </Surface>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  accept: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, marginTop: 16 },
  title: { fontFamily: font.textBold, fontSize: 15.5, lineHeight: 21, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  error: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 16 },
  errorText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 },
  payTile: { marginTop: 8, padding: 14, borderRadius: 18, backgroundColor: palette.peach, gap: 1 },
  payValue: { fontFamily: font.textHeavy, fontSize: 22, color: palette.ink },
  tabs: { gap: 8, paddingVertical: 18 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 42, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: palette.inkSoft },
  tabCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  tabCountText: { fontFamily: font.textHeavy, fontSize: 11, color: palette.blue },
  card: { padding: 16, marginBottom: 12 },
  who: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  pill: { alignSelf: 'flex-start', fontFamily: font.textBold, fontSize: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', marginTop: 6 },
  quote: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft, backgroundColor: palette.paper, borderRadius: 12, padding: 12, marginBottom: 10 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  prog: { marginTop: 14, marginBottom: 10, gap: 8 },
  progText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  stack: { flexDirection: 'row', height: 8, borderRadius: 4, backgroundColor: palette.line, overflow: 'hidden' },
  key: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  keyText: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  section: { marginTop: 10, marginBottom: 10, gap: 2 },
  sectionTitle: { fontFamily: font.display, fontSize: 18, color: palette.ink },
  date: { width: 56, borderRadius: 16, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  dateSmall: { fontFamily: font.textBold, fontSize: 11, color: palette.inkMuted, textTransform: 'uppercase' },
  dateNum: { fontFamily: font.textHeavy, fontSize: 20, color: palette.ink, lineHeight: 24 },
  linkText: { fontFamily: font.textSemi, fontSize: 13, color: palette.blue },
  report: { marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: palette.paper, gap: 4 },
  reportText: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft },
  amount: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  empty: { alignItems: 'center', gap: 8, padding: 22, marginBottom: 12 },
  emptyIcon: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  help: { flexDirection: 'row', gap: 10, marginTop: 18, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  helpText: { flex: 1, fontFamily: font.textMedium, fontSize: 13, lineHeight: 19, color: palette.inkMuted },
});

