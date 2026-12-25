import { router, useFocusEffect, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { parseTime, when, type Ticket } from '@/lib/support';
import { Reveal } from '@/components/motion';
import { fgc } from '@/lib/appearance';

type Tab = 'tickets' | 'faq' | 'guides' | 'new';
type Payment = { id: number; student_name: string; plan_name: string; amount: number; reference: string; status: string };

/** The old parent page's questions, word for word; links go to the same parts of the app. */
const FAQ: [IconName, string, [string, string][]][] = [
  ['link', 'Linking your child', [
    ['How do I link my child?', 'Ask your child for their link code: they make one in their account under **Link a parent**. Then open [Link a child](/parent/link), enter their email and the code. A code works for 15 minutes, so use it straight away.'],
    ['The code says it has expired or is wrong.', 'Codes last 15 minutes and work once. Ask your child to make a new one and type it with the dashes, e.g. ABC-DEF-GHJ. After several wrong tries you have to wait 15 minutes before trying again.'],
    ['Can both parents link to the same child?', 'Yes. Each parent or guardian links with their own account, and each one can ask for their own access.'],
    ['How do I unlink a child?', 'Open [My children](/children) and choose Unlink on their card. Your child can also unlink you from their own Settings. Paid plans keep running.'],
  ]],
  ['shield', 'What you can see', [
    ["Why can't I see my child's grades?", 'Your child decides what to share with you. On [My children](/children), open **Manage access** and switch on what you would like to see. Your child gets a request and can allow it in their Settings. Until then you see their name, level and plan.'],
    ['Is my child told when I ask for something?', "Yes. Every request and every change is shown to both of you in an access history, so nothing happens behind anyone's back."],
    ['When does progress show up?', "As soon as your child passes a module test or quiz. They don't need to open their dashboard first. Your [dashboard](/) shows the latest each time you open it."],
  ]],
  ['coins', 'Plans and payments', [
    ['How do I pay for a plan?', "On [My children](/children), choose **Pay** on your child's card, pick Basic or Pro and how long, then pay with M-Pesa and type the code from the confirmation SMS."],
    ["I paid but the plan hasn't started.", 'Each payment is checked by the Eschool team before the plan starts, and you get a notice when it is confirmed. If it is taking long, send a ticket about that payment: the team sees the code straight away.'],
    ['I typed the wrong M-Pesa code.', 'While a payment is still waiting, you can withdraw it on My children and send it again with the right code. Each M-Pesa code can only be used once.'],
    ['What do Basic and Pro add?', 'Basic adds live classes with Eschool teachers and removes ads. Pro adds everything in Basic plus the Pro-only courses. Paying for the same plan again adds the time to the end of the current one.'],
  ]],
  ['shield', 'Parental controls and safety', [
    ['What can parental controls do?', 'On [Parental controls](/parent/controls) you can choose who can talk to your child, approve or block people, switch features like messaging or calls on and off, and pause Eschool for a while. Your child is told when a rule changes.'],
    ['Someone is bothering my child.', "Block them on [Parental controls](/parent/controls) straight away, then send a ticket with the topic **Safety**. Safety tickets go to the top of the team's list."],
    ["Can I read my child's messages?", 'Only if your child allows it. You can always see who they talk to and how much. Reading the messages themselves needs their permission, which you can ask for.'],
  ]],
  ['target', 'Goals and rewards', [
    ['How do goals work?', "On [Goals & rewards](/goals), pick a goal for your child (for example passing modules or a course), a date and a reward. Eschool checks their progress and tells you both when it's reached."],
    ['My child reached a goal. Now what?', 'Give the reward you promised, then mark it as given on Goals & rewards. Your child gets a message from you.'],
  ]],
  ['user', 'Your account', [
    ['How do I change my email or password?', 'Open [Settings](/parent/settings) and go to Account & Security.'],
    ['Does Eschool work on phones?', 'Yes, on phones, tablets and computers, in any modern browser.'],
  ]],
];
const GUIDES: [IconName, string, string, string[]][] = [
  ['link', 'Link your child', "Connect your account to your child's in a minute.", [
    'Ask your child to open their account and make a link code under **Link a parent**.',
    'Open [Link a child](/parent/link) and type their email and the code (it works for 15 minutes).',
    'Choose how you are related, then send. Your child appears on [My children](/children).']],
  ['eye', 'Ask to see grades and more', "Your child decides what to share; here's how to ask.", [
    'Open [My children](/children) and press **Manage access** on their card.',
    'Switch on what you would like to see, e.g. Grades. It shows **Waiting for** your child.',
    'Your child allows it in their Settings. You both get a notice, and it shows in the access history.']],
  ['phone', 'Pay for a plan with M-Pesa', 'Basic or Pro for one child.', [
    "On [My children](/children), press **Pay** on your child's card.",
    'Choose the plan and how long. The page shows the business or till number and the exact amount.',
    'Pay on your phone, then type the 10-character M-Pesa code from the SMS.',
    'The team checks it and you get a notice when the plan starts.']],
  ['target', 'Set a goal and a reward', 'Keep your child motivated.', [
    'Open [Goals & rewards](/goals) and press **Set a goal**.',
    "Pick your child, the goal and an end date, then add a reward they'll love.",
    "Eschool tracks it. When it's reached, give the reward and mark it as given."]],
  ['shield', 'Use parental controls', 'Who your child can talk to, and what they can use.', [
    'Open [Parental controls](/parent/controls) and choose your child.',
    'Under **Contacts**, choose who can talk to them and approve or block people.',
    'Under **Features**, switch messaging, calls, following, posting or uploads on or off, then press Save.',
    'Need a break? **Pause** stops Eschool for a while, with a message for your child.']],
  ['chart', "Read your child's progress", 'What the numbers on your dashboard mean.', [
    'Open your [dashboard](/) and press **Report** next to your child.',
    'Course progress is how much of each course is done; the score is their average on module tests and quizzes.',
    '"Worth your attention" points out anything to talk about, like a course they haven\'t touched for a while.']],
];
const TOPICS: [string, string][] = [
  ['linking', 'Linking my child'], ['payments', 'A payment or plan'], ['progress', "My child's progress or grades"], ['safety', 'Safety: someone or something worries me'],
  ['teachers', 'Teachers and live classes'], ['account', 'My account'], ['technical', "Something isn't working"], ['other', 'Something else'],
];
const CAT: Record<string, string> = {
  linking: 'Linking', payments: 'Payment', billing: 'Payment', progress: 'Progress', safety: 'Safety', teachers: 'Teachers', account: 'Account',
  technical: 'Not working', other: 'Other', course: 'Course', feature: 'Idea',
};
const STATUS: Record<string, [string, string, string]> = {
  pending: ['Waiting for the team', palette.butter, '#9A6A10'], 'in-progress': ['The team replied', palette.sky, '#2F6FC2'], resolved: ['Solved', palette.mint, '#1F8A6A'],
};
const plain = (s: string) => s.replace(/\*\*|\[|\]\([^)]*\)/g, '').toLowerCase();

/** A ticket's conversation, kept in one text: split at the "--- Added ... ---" and "--- Support replied ... ---" lines. */
function thread(t: Ticket) {
  const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const stamp = (s: string) => {
    const m = /(\d{1,2}) (\w{3}) (\d{4}), (\d{1,2}):(\d{2})/.exec(s || '');
    return m && m[2] in MON ? Date.UTC(+m[3], MON[m[2]], +m[1], +m[4] - 3, +m[5]) : null;   // Nairobi is UTC+3
  };
  const parts = String(t.description || '').split(/\n*--- (Added|Support replied) ([^\n]*?) ---\n/);
  const out: { who: 'me' | 'team'; when: string; text: string; at: number }[] = [{ who: 'me', when: when(t.created_at), text: parts[0], at: parseTime(t.created_at).getTime() || 0 }];
  for (let i = 1; i < parts.length; i += 3) {
    const at = stamp(parts[i + 1]);
    out.push({ who: parts[i] === 'Added' ? 'me' : 'team', when: at ? when(new Date(at).toISOString()) : '', text: parts[i + 2], at: at || 0 });
  }
  if (t.response) {
    const rAt = parseTime(t.response_date).getTime() || Infinity;
    const msg = { who: 'team' as const, when: when(t.response_date), text: t.response, at: rAt };
    const k = out.findIndex((m, idx) => idx > 0 && m.at > rAt);
    if (k < 0) out.push(msg);
    else out.splice(k, 0, msg);
  }
  return out.filter((m) => (m.text || '').trim());
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).filter(Boolean);
  return (
    <Text style={styles.answer}>
      {parts.map((p, i) => {
        if (p.startsWith('**')) return <Text key={i} style={{ fontFamily: font.textBold, color: palette.ink }}>{p.slice(2, -2)}</Text>;
        const m = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (m) {
          const to = m[2];
          const tab = ['/', '/children', '/goals'].includes(to);
          return <Text key={i} style={styles.link} accessibilityRole="link" onPress={() => (tab ? router.navigate(to as Href) : router.push(to as Href))}>{m[1]}</Text>;
        }
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </Text>
  );
}

/** A parent's Help & Support: their tickets, questions, step-by-step guides, and a new ticket. */
export default function ParentSupport() {
  const { api } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('tickets');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openT, setOpenT] = useState<number | null>(null);
  const [adds, setAdds] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [faqQ, setFaqQ] = useState('');
  const [guideQ, setGuideQ] = useState('');
  const [openQ, setOpenQ] = useState<string | null>(null);
  const [openG, setOpenG] = useState<number | null>(null);
  const [kids, setKids] = useState<{ id: number; name: string }[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [cat, setCat] = useState('');
  const [child, setChild] = useState<number | null>(null);
  const [payment, setPayment] = useState<number | null>(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errs, setErrs] = useState<Record<string, boolean>>({});
  const [formNote, setFormNote] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.old<{ complaints: Ticket[] }>('/api/complaints/mine');
      setTickets(d.complaints ?? []);
      setError(null);
      return d.complaints ?? [];
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your tickets");
      return null;
    }
  }, [api]);
  useFocusEffect(
    useCallback(() => {
      void load();
      api.old<{ children: { id: number; name: string }[] }>('/api/parent/children').then((r) => setKids(r.children ?? [])).catch(() => {});
      api.old<{ payments: Payment[] }>('/api/parent/payments').then((r) => setPayments(r.payments ?? [])).catch(() => {});
    }, [api, load]),
  );

  const fresh = (tickets ?? []).filter((t) => t.new_reply).length;
  const toggle = (t: Ticket) => {
    tap('select');
    const open = openT !== t.id;
    setOpenT(open ? t.id : null);
    if (open && t.new_reply) {
      setTickets((all) => all?.map((x) => (x.id === t.id ? { ...x, new_reply: false } : x)) ?? all);
      void api.old(`/api/complaints/${t.id}/seen`, { method: 'POST' }).catch(() => {});
    }
  };
  const add = async (t: Ticket) => {
    const text = (adds[t.id] ?? '').trim();
    if (text.length < 2) return toast.show('Write a little more first.', true);
    setBusy(`a${t.id}`);
    try {
      await api.old(`/api/complaints/${t.id}/add`, { method: 'POST', body: { text } });
      setAdds((a) => ({ ...a, [t.id]: '' }));
      toast.show(t.status === 'resolved' ? 'Sent. The ticket is open again.' : 'Sent. The team has been told.');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const close = async (t: Ticket) => {
    setBusy(`c${t.id}`);
    try {
      await api.old(`/api/complaints/${t.id}/close`, { method: 'POST' });
      toast.show("Glad it's sorted. The ticket is marked as solved.");
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const send = async () => {
    const body: Record<string, unknown> = { category: cat, subject: subject.trim(), description: message.trim() };
    if (child) body.child_id = child;
    if (cat === 'payments' && payment) body.payment_id = payment;
    const e = { cat: !cat, subject: !subject.trim(), message: message.trim().length < 10 };
    setErrs(e);
    if (e.cat || e.subject || e.message) return;
    setSending(true);
    setFormNote('');
    try {
      const d = await api.old<{ complaint?: { id: number } }>('/api/complaints', { method: 'POST', body });
      setCat('');
      setChild(null);
      setPayment(null);
      setSubject('');
      setMessage('');
      await load();
      setTab('tickets');
      if (d.complaint?.id) setOpenT(d.complaint.id);
      toast.show("Ticket sent. The team will reply here, and you'll get a notice in your bell.");
    } catch (err) {
      setFormNote(`${err instanceof Error ? err.message : 'Please try again.'} What you typed is still here.`);
    } finally {
      setSending(false);
    }
  };

  const fq = faqQ.trim().toLowerCase();
  const groups = FAQ.map(([icon, title, qs]) => [icon, title, qs.filter(([q, a]) => !fq || `${q} ${plain(a)}`.toLowerCase().includes(fq))] as const).filter((g) => g[2].length);
  const gq = guideQ.trim().toLowerCase();
  const guides = GUIDES.filter((g) => !gq || `${g[1]} ${g[2]} ${g[3].map(plain).join(' ')}`.toLowerCase().includes(gq));

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Help & Support" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <Text style={styles.lead}>Answers for parents and guardians, step-by-step guides, and a direct line to the Eschool team.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {([['tickets', 'message', 'My tickets'], ['faq', 'bulb', 'Questions'], ['guides', 'list', 'Guides'], ['new', 'plus', 'New ticket']] as const).map(([k, icon, label]) => {
            const on = tab === k;
            return (
              <Pressable key={k} onPress={() => { tap('select'); setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} style={[styles.tab, on && styles.tabOn]}>
                <Icon name={icon} size={15} color={on ? '#fff' : palette.inkSoft} />
                <Text style={[styles.tabText, on && { color: fgc('#fff') }]}>{label}</Text>
                {k === 'tickets' && fresh ? <Text style={styles.fresh}>{fresh}</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {tab === 'tickets' ? (
          <>
            <View style={styles.need}>
              <Text style={[styles.answer, { flex: 1 }]}>
                <Text style={{ fontFamily: font.textBold, color: palette.ink }}>Need a person?</Text> Send a ticket and the Eschool team answers here. You also get a notice in your bell when they reply.
              </Text>
              <PillButton label="New ticket" onPress={() => setTab('new')} />
            </View>
            {!tickets && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} /> : null}
            {error ? (
              <Surface style={styles.empty}>
                <IconBadge name="alert" bg={palette.dangerSoft} color={palette.danger} />
                <Text style={styles.emptyTitle}>Couldn&apos;t load your tickets</Text>
                <Text style={styles.emptyText}>{error}</Text>
              </Surface>
            ) : null}
            {tickets && !tickets.length ? (
              <Surface style={styles.empty}>
                <IconBadge name="message" size={48} />
                <Text style={styles.emptyTitle}>No tickets yet</Text>
                <Text style={styles.emptyText}>If something isn&apos;t right, the team is one message away.</Text>
                <PillButton label="New ticket" onPress={() => setTab('new')} />
              </Surface>
            ) : null}
            {(tickets ?? []).map((t) => {
              const st = t.status || 'pending';
              const [label, bg, fg] = STATUS[st] ?? [st, palette.paper, palette.inkMuted];
              const msgs = thread(t);
              const open = openT === t.id;
              return (
                <Surface key={t.id} style={{ marginTop: 12, overflow: 'hidden' }}>
                  <Pressable testID="ticket" onPress={() => toggle(t)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.tHead}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                      <Text style={[styles.tTitle, { flex: 1 }]}>{t.subject}</Text>
                      {t.new_reply ? <Text style={[styles.pill, { backgroundColor: palette.blue, color: fgc('#fff') }]}>New reply</Text> : null}
                      <Text style={[styles.pill, { backgroundColor: bg, color: fg }]}>{label}</Text>
                    </View>
                    <Text style={type.small}>{CAT[t.category] || 'Other'} · {when(t.created_at)} · {msgs.length} message{msgs.length === 1 ? '' : 's'}</Text>
                  </Pressable>
                  <Reveal open={open}>
                    <View style={styles.tBody}>
                      {msgs.map((m, i) => (
                        <View key={i} style={[styles.msg, m.who === 'me' ? styles.msgMe : styles.msgTeam]}>
                          <Text style={styles.msgWho}>{m.who === 'me' ? 'You' : 'Eschool team'}{m.when ? ` · ${m.when}` : ''}</Text>
                          <Text style={styles.msgText}>{m.text.trim()}</Text>
                        </View>
                      ))}
                      {st === 'pending' ? (
                        <View style={styles.wait}>
                          <Icon name="clock" size={15} color="#9A6A10" />
                          <Text style={[type.small, { flex: 1, color: fgc('#6B4A0B') }]}>Waiting for the team. You&apos;ll get a notice in your bell when they reply.</Text>
                        </View>
                      ) : null}
                      <TextInput
                        value={adds[t.id] ?? ''}
                        onChangeText={(v) => setAdds((a) => ({ ...a, [t.id]: v }))}
                        maxLength={2000}
                        multiline
                        placeholder={st === 'resolved' ? 'Still not sorted? Write here to reopen it.' : 'Reply or add more information…'}
                        placeholderTextColor={palette.inkFaint}
                        style={[styles.input, { minHeight: 76, textAlignVertical: 'top' }]}
                        accessibilityLabel="Add to this ticket"
                      />
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <PillButton label={busy === `a${t.id}` ? 'Sending…' : 'Send'} onPress={() => void add(t)} disabled={!!busy} />
                        {st !== 'resolved' ? <PillButton label="It's solved" tone="quiet" onPress={() => void close(t)} disabled={!!busy} /> : null}
                      </View>
                    </View>
                  </Reveal>
                </Surface>
              );
            })}
          </>
        ) : tab === 'faq' ? (
          <>
            <Search value={faqQ} onChange={setFaqQ} placeholder="Search questions, e.g. code, M-Pesa, unlink" />
            {groups.length ? (
              groups.map(([icon, title, qs]) => (
                <View key={title} style={{ marginTop: 18 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Icon name={icon} size={17} color={palette.blue} />
                    <Text style={styles.groupTitle}>{title}</Text>
                  </View>
                  <Surface>
                    {qs.map(([q, a], i) => {
                      const open = openQ === q || !!fq;
                      return (
                        <Pressable key={q} onPress={() => { tap('select'); setOpenQ(openQ === q ? null : q); }} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[styles.q, i > 0 && styles.divider]}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={[styles.qTitle, { flex: 1 }]}>{q}</Text>
                            <Icon name={open ? 'x' : 'plus'} size={15} color={palette.inkMuted} />
                          </View>
                          <Reveal open={open}><Rich text={a} /></Reveal>
                        </Pressable>
                      );
                    })}
                  </Surface>
                </View>
              ))
            ) : (
              <Surface style={[styles.empty, { marginTop: 14 }]}>
                <Text style={styles.emptyTitle}>No question matches</Text>
                <Text style={styles.emptyText}>Try another word, or ask the team directly.</Text>
                <PillButton label="Ask the team" onPress={() => setTab('new')} />
              </Surface>
            )}
          </>
        ) : tab === 'guides' ? (
          <>
            <Search value={guideQ} onChange={setGuideQ} placeholder="Search guides" />
            {guides.length ? (
              guides.map((g, i) => {
                const open = openG === i || !!gq;
                return (
                  <Surface key={g[1]} style={{ padding: 16, gap: 8, marginTop: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <IconBadge name={g[0]} size={40} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.qTitle}>{g[1]}</Text>
                        <Text style={type.small}>{g[2]}</Text>
                      </View>
                    </View>
                    <Reveal open={open}>
                      <View style={{ gap: 8, marginTop: 4 }}>
                        {g[3].map((s, k) => (
                          <View key={k} style={{ flexDirection: 'row', gap: 10 }}>
                            <View style={styles.stepNum}><Text style={styles.stepNumText}>{k + 1}</Text></View>
                            <View style={{ flex: 1 }}><Rich text={s} /></View>
                          </View>
                        ))}
                      </View>
                    </Reveal>
                    <Pressable onPress={() => { tap('select'); setOpenG(openG === i ? null : i); }} accessibilityRole="button" accessibilityState={{ expanded: open }}>
                      <Text style={styles.link}>{open ? 'Show less' : 'Show the steps'}</Text>
                    </Pressable>
                  </Surface>
                );
              })
            ) : (
              <Surface style={[styles.empty, { marginTop: 14 }]}>
                <Text style={styles.emptyTitle}>No guide matches</Text>
                <Text style={styles.emptyText}>Try another word.</Text>
              </Surface>
            )}
          </>
        ) : (
          <Surface style={{ padding: 16, gap: 12, marginTop: 14 }}>
            <Text style={styles.groupTitle}>Send a ticket</Text>
            <Text style={type.small}>Tell us what happened. Payment and safety tickets are answered first.</Text>
            <Text style={styles.label}>What is it about?</Text>
            <View style={{ gap: 6 }}>
              {TOPICS.map(([k, l]) => (
                <Choice key={k} on={cat === k} label={l} onPress={() => { setCat(k); setErrs((e) => ({ ...e, cat: false })); }} />
              ))}
            </View>
            {errs.cat ? <Text style={styles.err}>Choose a topic.</Text> : null}
            {cat === 'safety' ? (
              <View style={[styles.wait, { backgroundColor: palette.dangerSoft }]}>
                <Icon name="alert" size={16} color={palette.danger} />
                <Text style={[styles.answer, { flex: 1 }]}>
                  <Text style={{ fontFamily: font.textBold, color: palette.ink }}>If your child is in danger right now, contact your local emergency services first.</Text> On Eschool you can block anyone straight away on{' '}
                  <Text style={styles.link} onPress={() => router.push('/parent/controls' as Href)}>Parental controls</Text>.
                </Text>
              </View>
            ) : null}
            {kids.length ? (
              <>
                <Text style={styles.label}>Which child? <Text style={type.small}>(optional)</Text></Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Choice on={child === null} label="Not about one child" onPress={() => setChild(null)} small />
                  {kids.map((k) => <Choice key={k.id} on={child === k.id} label={k.name} onPress={() => setChild(k.id)} small />)}
                </View>
              </>
            ) : null}
            {cat === 'payments' && payments.length ? (
              <>
                <Text style={styles.label}>Which payment?</Text>
                <View style={{ gap: 6 }}>
                  <Choice on={payment === null} label="Not about a payment I made" onPress={() => setPayment(null)} />
                  {payments.map((p) => (
                    <Choice key={p.id} on={payment === p.id} label={`${p.student_name} · ${p.plan_name} · KES ${Number(p.amount).toLocaleString()} · ${p.reference} (${p.status})`} onPress={() => setPayment(p.id)} />
                  ))}
                </View>
                <Text style={type.small}>The team sees the plan, amount and M-Pesa code straight away.</Text>
              </>
            ) : null}
            <Text style={styles.label}>Subject</Text>
            <TextInput value={subject} onChangeText={(v) => { setSubject(v); setErrs((e) => ({ ...e, subject: false })); }} maxLength={150} placeholder="A short summary, e.g. Payment not confirmed yet" placeholderTextColor={palette.inkFaint} style={[styles.input, errs.subject && styles.inputBad]} accessibilityLabel="Subject" />
            {errs.subject ? <Text style={styles.err}>Add a short subject.</Text> : null}
            <Text style={styles.label}>Message</Text>
            <TextInput value={message} onChangeText={(v) => { setMessage(v); setErrs((e) => ({ ...e, message: false })); }} maxLength={5000} multiline placeholder="What were you doing, what happened, and anything you saw on the screen…" placeholderTextColor={palette.inkFaint} style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }, errs.message && styles.inputBad]} accessibilityLabel="Message" />
            {errs.message ? <Text style={styles.err}>Tell us a little more (at least 10 characters).</Text> : null}
            {formNote ? <Text style={styles.err}>{formNote}</Text> : null}
            <Pressable onPress={() => { tap('light'); void send(); }} disabled={sending} accessibilityRole="button" style={({ pressed }) => [styles.send, (pressed || sending) && { opacity: 0.85 }]}>
              {sending ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="arrowRight" size={16} color="#fff" />}
              <Text style={styles.sendText}>{sending ? 'Sending…' : 'Send ticket'}</Text>
            </Pressable>
          </Surface>
        )}
      </ScrollView>
      {toast.element}
    </View>
  );
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={17} color={palette.inkMuted} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={palette.inkFaint} style={styles.searchInput} accessibilityLabel={placeholder} />
    </View>
  );
}

function Choice({ on, label, onPress, small }: { on: boolean; label: string; onPress: () => void; small?: boolean }) {
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.choice, small && { alignSelf: 'flex-start' }, on && styles.choiceOn]}>
      {!small ? <View style={[styles.radio, on && { borderColor: palette.blue }]}>{on ? <View style={styles.radioDot} /> : null}</View> : null}
      <Text style={[styles.choiceText, on && small && { color: palette.blue }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  tabs: { gap: 6, marginTop: 16, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  fresh: { fontFamily: font.textBold, fontSize: 11, color: '#fff', backgroundColor: palette.danger, minWidth: 18, textAlign: 'center', paddingHorizontal: 5, borderRadius: 999, overflow: 'hidden' },
  need: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.sky, borderRadius: 16, padding: 14, marginTop: 14 },
  answer: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
  link: { fontFamily: font.textBold, color: palette.blue },
  tHead: { padding: 14, gap: 6 },
  tTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  pill: { fontFamily: font.textBold, fontSize: 11, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  tBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong, paddingTop: 12 },
  msg: { borderRadius: 14, padding: 12, gap: 4, maxWidth: '92%' },
  msgMe: { alignSelf: 'flex-end', backgroundColor: palette.blueSoft },
  msgTeam: { alignSelf: 'flex-start', backgroundColor: palette.paper },
  msgWho: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted },
  msgText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.ink },
  wait: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: palette.butter, borderRadius: 12, padding: 10 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46, backgroundColor: palette.surface },
  inputBad: { borderColor: palette.danger },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 14, borderRadius: radii.field, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong, marginTop: 14 },
  searchInput: { flex: 1, height: 46, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  groupTitle: { fontFamily: font.display, fontSize: 19, color: palette.ink },
  q: { padding: 14, gap: 8 },
  qTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumText: { fontFamily: font.textHeavy, fontSize: 12, color: palette.blue },
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: -4 },
  err: { fontFamily: font.textSemi, fontSize: 13, color: palette.danger },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  choiceOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  choiceText: { flexShrink: 1, fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: palette.blue },
  send: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radii.button, backgroundColor: palette.blue },
  sendText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  empty: { alignItems: 'center', gap: 10, padding: 22, marginTop: 12 },
  emptyTitle: { fontFamily: font.display, fontSize: 18, color: palette.ink, textAlign: 'center' },
  emptyText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
});
