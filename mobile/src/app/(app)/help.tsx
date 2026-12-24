import { router, useFocusEffect, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { ChoiceRow, Sheet, useToast } from '@/components/settings/kit';
import { font, motion, palette, radii, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import {
  CATEGORIES, PRIORITIES, TEACHER_CATEGORIES, TEACHER_FAQ, TEACHER_PRIORITIES, TEACHER_TOPICS, TOPICS, faq, matchFaq, parseTime, statusOf, when,
  type EpRules, type Ticket,
} from '@/lib/support';
import { pageByKey } from '@/lib/pages';

type Tab = 'tickets' | 'faq' | 'new';
type Filter = 'all' | 'open' | 'answered' | 'resolved';
const TONE = { open: { bg: palette.butter, fg: '#9A6A10' }, progress: { bg: palette.sky, fg: '#2F6FC2' }, resolved: { bg: palette.mint, fg: '#1F8A6A' } };
const CAT_ICON: Record<string, IconName> = { course: 'book', academic: 'chart', account: 'user', billing: 'crown', technical: 'wrench', content: 'flag', feature: 'bulb', other: 'alert' };

/** An answer written with **bold**, [links](/route) and "- " list lines, as text. */
function Rich({ text }: { text: string }) {
  return (
    <View style={{ gap: 4 }}>
      {text.split('\n').map((line, li) => {
        const bullet = line.startsWith('- ');
        const src = bullet ? line.slice(2) : line;
        const parts = src.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).filter(Boolean);
        return (
          <View key={li} style={{ flexDirection: 'row', gap: 8 }}>
            {bullet ? <Text style={styles.answer}>•</Text> : null}
            <Text style={[styles.answer, { flex: 1 }]}>
              {parts.map((p, i) => {
                if (p.startsWith('**')) return <Text key={i} style={{ fontFamily: font.textBold, color: palette.ink }}>{p.slice(2, -2)}</Text>;
                const m = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
                if (m) {
                  // "@page" is a part of the app by its name (it may still be a "coming soon" page); tabs open as tabs
                  const to = m[2].startsWith('@') ? pageByKey(m[2].slice(1))?.to ?? '/' : m[2];
                  const go = () => (['/', '/requests', '/messages', '/courses', '/progress'].includes(to) ? router.navigate(to as Href) : router.push(to as Href));
                  return <Text key={i} style={styles.link} onPress={go} accessibilityRole="link">{m[1]}</Text>;
                }
                return <Fragment key={i}>{p}</Fragment>;
              })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Help & Support: your tickets with the team's replies, common questions, and contacting the team.
 * A teacher's (the old /teacher-support) has the teacher questions, topics and urgency.
 */
export default function HelpScreen() {
  const { api, user } = useSession();
  const teacher = user?.role === 'teacher';
  const TOPICS_ = teacher ? TEACHER_TOPICS : TOPICS;
  const CATS = teacher ? TEACHER_CATEGORIES : CATEGORIES;
  const PRIOS = teacher ? TEACHER_PRIORITIES : PRIORITIES;
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [tab, setTab] = useState<Tab | null>(null);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ep, setEp] = useState<Partial<EpRules>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // the form
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('medium');
  const [autoUrgent, setAutoUrgent] = useState(false);
  const [message, setMessage] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formNote, setFormNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [addText, setAddText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  const list = useMemo(() => (teacher ? TEACHER_FAQ : faq(ep)), [ep, teacher]);

  const load = useCallback(async () => {
    try {
      const d = await api.old<{ complaints: Ticket[] }>('/api/complaints/mine');
      setTickets(d.complaints || []);
      setLoadedAt(Date.now());
      setError(null);
      return d.complaints || [];
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load your tickets.');
      return null;
    }
  }, [api]);

  // the real EP rules come with the old /support page's values
  useFocusEffect(
    useCallback(() => {
      void load();
      if (!teacher)
        api
          .old<{ context?: { ep_rules?: EpRules } }>('/support')
          .then((d) => d.context?.ep_rules && setEp(d.context.ep_rules))
          .catch(() => {});
    }, [api, load, teacher]),
  );

  // nothing sent yet: start on the questions (as the old page did)
  const shownTab: Tab = tab ?? (tickets && !tickets.length ? 'faq' : 'tickets');
  const fresh = (tickets ?? []).filter((t) => t.new_reply).length;
  const answered = (t: Ticket) => !!t.response && t.status !== 'resolved';
  const shown = (tickets ?? []).filter(
    (t) => filter === 'all' || (filter === 'open' && t.status !== 'resolved') || (filter === 'resolved' && t.status === 'resolved') || (filter === 'answered' && answered(t)),
  );

  const hits = q.trim() ? matchFaq(list, q) : null;
  const suggest = subject.trim() ? matchFaq(list, subject, 3) : [];

  const markSeen = (t: Ticket) => {
    if (!t.new_reply) return;
    setTickets((all) => (all ? all.map((x) => (x.id === t.id ? { ...x, new_reply: false } : x)) : all));
    void api.old(`/api/complaints/${t.id}/seen`, { method: 'POST' }).catch(() => {});
  };

  const closeTicket = async (t: Ticket) => {
    setBusy(`close${t.id}`);
    try {
      await api.old(`/api/complaints/${t.id}/close`, { method: 'POST' });
      toast.show('Glad it’s sorted. The ticket is marked as resolved.');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const addInfo = async (t: Ticket) => {
    const text = addText.trim();
    if (text.length < 2) return;
    setBusy(`add${t.id}`);
    try {
      await api.old(`/api/complaints/${t.id}/add`, { method: 'POST', body: { text } });
      setAdding(null);
      setAddText('');
      toast.show('Added. The team has been told.');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const followUp = (t: Ticket) => {
    // "Re: #5 Re: #3 …" is never stacked
    setSubject(`Re: #${t.id} ${String(t.subject).replace(/^(Re:\s*#\d+\s*)+/i, '')}`.slice(0, 150));
    setCategory(CATS.some((c) => c.v === t.category) ? t.category : 'other');
    setPriority(t.priority || 'medium');
    setAutoUrgent(false);
    setMessage('');
    setTab('new');
  };

  const chooseCategory = (v: string) => {
    setCategory(v);
    setErrs((e) => ({ ...e, category: '' }));
    // a report is urgent unless you chose otherwise
    if (v === 'content' || (teacher && v === 'safety')) {
      if (priority === 'medium') {
        setPriority('urgent');
        setAutoUrgent(true);
      }
    } else if (autoUrgent) {
      setPriority('medium');
      setAutoUrgent(false);
    }
  };
  const clearForm = () => {
    setSubject('');
    setCategory('');
    setPriority('medium');
    setAutoUrgent(false);
    setMessage('');
    setErrs({});
    setFormNote('');
  };
  const send = async () => {
    const body = { subject: subject.trim(), category, priority, description: message.trim() };
    const e: Record<string, string> = {};
    if (!body.subject) e.subject = 'Add a short subject.';
    if (!body.category) e.category = 'Choose what it’s about.';
    if (body.description.length < 10) e.message = 'Tell us a little more (at least 10 characters).';
    setErrs(e);
    if (Object.keys(e).length) return;
    setSending(true);
    setFormNote('');
    try {
      const d = await api.old<{ complaint: { id: number } }>('/api/complaints', { method: 'POST', body });
      clearForm();
      await load();
      setFilter('all');
      setOpen((o) => ({ ...o, [`t${d.complaint.id}`]: true }));
      setTab('tickets');
      toast.show(`Ticket #${d.complaint.id} sent. The team will reply here, and you’ll get a notification in your bell.`);
    } catch (err) {
      setFormNote(`${err instanceof Error ? err.message : 'Please try again.'} What you typed is still here.`);
    } finally {
      setSending(false);
    }
  };

  const tabs: { v: Tab; l: string; n?: string }[] = [
    { v: 'tickets', l: 'My tickets', n: tickets ? (fresh ? `${fresh} new` : String(tickets.length)) : undefined },
    { v: 'faq', l: 'Questions' },
    { v: 'new', l: 'Contact us' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader title="Help & Support" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={palette.blue}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.hero} testID="help-hero">
          <View style={styles.heroIcon}><Icon name="message" size={24} color="#1F8A6A" /></View>
          <Text style={styles.heroTitle}>Help & Support</Text>
          <Text style={styles.heroText}>Find a quick answer, or send a message to the Eschool team.</Text>
        </View>

        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((t) => {
            const on = shownTab === t.v;
            return (
              <Pressable
                key={t.v}
                onPress={() => {
                  if (!on) tap('select');
                  setTab(t.v);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                aria-selected={on}
                accessibilityLabel={t.l}
                style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && { transform: [{ scale: motion.pressScale }] }]}
              >
                <Text style={[styles.tabText, on && { color: '#fff' }]} numberOfLines={1}>{t.l}</Text>
                {t.n ? (
                  <View style={[styles.count, fresh > 0 && t.v === 'tickets' && !on && { backgroundColor: palette.dangerSoft }, on && { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
                    <Text style={[styles.countText, fresh > 0 && t.v === 'tickets' && !on && { color: '#C4362D' }, on && { color: '#fff' }]}>{t.n}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {shownTab === 'tickets' ? (
          <View style={styles.card} testID="tickets">
            <View style={styles.cardHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.h2}>My tickets</Text>
                <Text style={type.small}>Everything you’ve sent the team, with their replies.</Text>
              </View>
              <SmallBtn icon="plus" title="New ticket" primary onPress={() => setTab('new')} />
            </View>
            {tickets?.length ? (
              <View style={styles.filters}>
                {([['all', 'All', tickets.length], ['open', 'Open', tickets.filter((x) => x.status !== 'resolved').length], ['answered', 'Answered', tickets.filter(answered).length], ['resolved', 'Resolved', tickets.filter((x) => x.status === 'resolved').length]] as [Filter, string, number][]).map(([v, l, n]) => (
                  <Pressable key={v} onPress={() => setFilter(v)} accessibilityRole="button" accessibilityState={{ selected: filter === v }} style={[styles.fchip, filter === v && styles.fchipOn]}>
                    <Text style={[styles.fchipText, filter === v && { color: '#fff' }]}>{l} ({n})</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {!tickets ? (
              error ? (
                <Empty icon="alert" title="Couldn’t load your tickets" text={error} action="Try again" onAction={() => void load()} />
              ) : (
                <ActivityIndicator color={palette.blue} style={{ marginVertical: 20 }} />
              )
            ) : !tickets.length ? (
              <Empty icon="flag" title="No tickets yet" text="When you contact the team, your ticket and their reply appear here. Many answers are already under Questions." action="Contact us" onAction={() => setTab('new')} />
            ) : !shown.length ? (
              <Empty icon="sliders" title="Nothing here" text="No tickets match this filter." />
            ) : (
              shown.map((t) => {
                const k = `t${t.id}`;
                const isOpen = !!open[k];
                const st = statusOf(t);
                const tone = TONE[st.tone];
                const resolved = t.status === 'resolved';
                const recent = resolved && loadedAt - parseTime(t.response_date || t.created_at).getTime() < 7 * 86400000;
                const prio = PRIOS.find((p) => p.v === t.priority)?.l ?? 'Normal';
                return (
                  <View key={t.id} style={[styles.ticket, t.new_reply && { borderColor: '#9FB8FF' }]} testID="ticket">
                    <Pressable
                      onPress={() => {
                        setOpen((o) => ({ ...o, [k]: !isOpen }));
                        if (!isOpen) markSeen(t);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      accessibilityLabel={`Ticket ${t.id}: ${t.subject}, ${st.label}`}
                      style={styles.ticketHead}
                    >
                      <View style={styles.tIcon}><Icon name={CAT_ICON[t.category] ?? 'alert'} size={17} color={palette.blue} /></View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.tSubject} numberOfLines={2}>{t.subject}</Text>
                        <Text style={type.small}>#{t.id} · {CATS.find((c) => c.v === t.category)?.short ?? 'Other'} · {prio} · {when(t.created_at)}</Text>
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          {t.new_reply ? <View style={[styles.pill, { backgroundColor: palette.blue }]}><Text style={[styles.pillText, { color: '#fff' }]}>New reply</Text></View> : null}
                          <View style={[styles.pill, { backgroundColor: tone.bg }]}><Text style={[styles.pillText, { color: tone.fg }]}>{st.label}</Text></View>
                        </View>
                      </View>
                      <Icon name="chevronRight" size={16} color={palette.inkFaint} />
                    </Pressable>
                    {isOpen ? (
                      <View style={{ gap: 10 }}>
                        <Steps answered={!!t.response} resolved={resolved} />
                        <View style={styles.msgMe}>
                          <Text style={type.small}>You wrote · {when(t.created_at)}</Text>
                          <Text style={styles.msgText}>{t.description || '(no message)'}</Text>
                        </View>
                        {t.response ? (
                          <View style={styles.msgTeam}>
                            <Text style={type.small}>Eschool support{t.response_date ? ` · ${when(t.response_date)}` : ''}</Text>
                            <Text style={styles.msgText}>{t.response}</Text>
                          </View>
                        ) : (
                          <View style={styles.wait}>
                            <Icon name={t.status === 'in-progress' ? 'search' : 'clock'} size={15} color={palette.inkMuted} />
                            <Text style={[type.small, { flex: 1 }]}>
                              {t.status === 'in-progress' ? 'The team is looking at this. You’ll get a notification in your bell when they reply.' : 'The team hasn’t replied yet. You’ll get a notification in your bell when they do.'}
                            </Text>
                          </View>
                        )}
                        <View style={styles.acts}>
                          {!resolved ? <SmallBtn icon="checkCircle" title="My problem is solved" busy={busy === `close${t.id}`} onPress={() => void closeTicket(t)} /> : null}
                          {!resolved || recent ? (
                            <SmallBtn icon="message" title={resolved ? 'Still a problem? Reopen it' : 'Add more information'} onPress={() => { setAdding(adding === t.id ? null : t.id); setAddText(''); }} />
                          ) : (
                            <SmallBtn icon="message" title="Still a problem? Send a new ticket" onPress={() => followUp(t)} />
                          )}
                        </View>
                        {adding === t.id ? (
                          <View style={{ gap: 8 }}>
                            <TextInput value={addText} onChangeText={setAddText} maxLength={2000} multiline placeholder="What else should the team know?" placeholderTextColor={palette.inkFaint} style={[styles.input, { minHeight: 80 }]} accessibilityLabel={`More information for ticket ${t.id}`} />
                            <View style={styles.acts}>
                              <SmallBtn primary icon="arrowRight" title={resolved ? 'Reopen and send' : 'Send'} busy={busy === `add${t.id}`} onPress={() => void addInfo(t)} />
                              <SmallBtn title="Cancel" onPress={() => setAdding(null)} />
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {shownTab === 'faq' ? (
          <View style={styles.card} testID="faq">
            <Text style={styles.h2}>{teacher ? 'Questions teachers ask' : 'Common questions'}</Text>
            <Text style={type.small}>Search, or tap a question to see the answer.</Text>
            <View style={styles.search}>
              <Icon name="search" size={18} color={palette.inkMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder={teacher ? 'Search the questions, e.g. payout, camera, review' : 'Search questions, e.g. streak, password, parent'} placeholderTextColor={palette.inkFaint} style={styles.searchInput} autoCorrect={false} accessibilityLabel="Search the questions" />
            </View>
            {q.trim() ? <Text style={type.small} accessibilityLiveRegion="polite">{hits!.length ? `${hits!.length} ${hits!.length === 1 ? 'answer' : 'answers'} found` : 'No answers found'}</Text> : null}
            {hits && !hits.length ? (
              <Empty icon="search" title="No answer found" text="Try other words, or ask the team. We’ll put what you searched for in the subject." action="Contact us" onAction={() => { setSubject(q.trim().slice(0, 150)); setTab('new'); }} />
            ) : (
              TOPICS_.map((tp) => {
                const items = list.map((f, i) => ({ f, i })).filter(({ f, i }) => f[0] === tp.key && (!hits || hits.includes(i)));
                if (!items.length) return null;
                return (
                  <View key={tp.key} style={{ gap: 6, marginTop: 8 }}>
                    <Text style={styles.group}>{tp.title}</Text>
                    {items.map(({ f, i }) => {
                      const isOpen = !!open[i] || (!!hits && hits.length <= 3);
                      return (
                        <View key={i} style={styles.q}>
                          <Pressable onPress={() => setOpen((o) => ({ ...o, [i]: !open[i] }))} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={styles.qHead}>
                            <Text style={styles.qText}>{f[1]}</Text>
                            <Icon name="chevronRight" size={15} color={palette.inkFaint} />
                          </Pressable>
                          {isOpen ? <Rich text={f[2]} /> : null}
                        </View>
                      );
                    })}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {shownTab === 'new' ? (
          <View style={styles.card} testID="contact">
            <Text style={styles.h2}>Contact the Eschool team</Text>
            <Text style={type.small}>We answer here and in your notification bell, usually within one working day.</Text>
            {formNote ? <View style={styles.bad}><Text style={[type.small, { color: '#B4382F' }]}>{formNote}</Text></View> : null}
            <Text style={styles.label}>Subject</Text>
            <TextInput value={subject} onChangeText={(v) => { setSubject(v); setErrs((e) => ({ ...e, subject: '' })); }} maxLength={150} placeholder={teacher ? 'e.g. Learners can’t hear me in my live class' : 'e.g. My M-Pesa payment hasn’t been confirmed'} placeholderTextColor={palette.inkFaint} style={[styles.input, errs.subject ? styles.inputBad : null]} accessibilityLabel="Subject" />
            {errs.subject ? <Text style={styles.err}>{errs.subject}</Text> : null}
            {suggest.length ? (
              <View style={styles.suggest}>
                <Text style={[styles.label, { marginTop: 0 }]}>These answers may help:</Text>
                {suggest.map((i) => (
                  <Text key={i} style={styles.link} onPress={() => { setOpen((o) => ({ ...o, [i]: true })); setQ(''); setTab('faq'); }} accessibilityRole="link">{list[i][1]}</Text>
                ))}
              </View>
            ) : null}
            <Text style={styles.label}>What is it about?</Text>
            <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel={`What is it about? ${CATS.find((c) => c.v === category)?.l ?? 'Choose a topic'}`} style={[styles.input, styles.select, errs.category ? styles.inputBad : null]}>
              <Text style={[styles.selectText, !category && { color: palette.inkFaint }]}>{CATS.find((c) => c.v === category)?.l ?? 'Choose a topic'}</Text>
              <Icon name="chevronRight" size={14} color={palette.inkFaint} />
            </Pressable>
            {errs.category ? <Text style={styles.err}>{errs.category}</Text> : null}
            {teacher && category === 'safety' ? (
              <View style={styles.safety} accessibilityRole="alert">
                <Icon name="alert" size={15} color={palette.danger} />
                <Text style={[type.small, { flex: 1, color: palette.ink }]}>If a child is in danger now, call your local emergency number first. In a live class, delete the message or pause the chat, then send this ticket.</Text>
              </View>
            ) : null}
            <Text style={styles.label}>How urgent is it?</Text>
            <View style={styles.prios} accessibilityRole="radiogroup">
              {PRIOS.map((p) => {
                const on = priority === p.v;
                return (
                  <Pressable
                    key={p.v}
                    onPress={() => { tap('select'); setPriority(p.v); setAutoUrgent(false); }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    accessibilityLabel={`${p.l}: ${p.d}`}
                    style={[styles.prio, on && { borderColor: p.c, backgroundColor: p.bg }]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={[styles.prioDot, { backgroundColor: p.c }]} />
                      <Text style={[styles.prioTitle, on && { color: p.c }]}>{p.l}</Text>
                    </View>
                    <Text style={type.small}>{p.d}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Tell us what happened</Text>
            <TextInput
              value={message}
              onChangeText={(v) => { setMessage(v); setErrs((e) => ({ ...e, message: '' })); }}
              maxLength={5000}
              multiline
              placeholder={teacher ? 'What were you trying to do, what happened instead, and when? For a resource or live class, give its title.' : category === 'content' ? 'Who or what was it (name, page or message), what happened, and when? We keep reports private.' : 'Which page were you on, what did you press, what happened instead, and when? Copy any error message you saw.'}
              placeholderTextColor={palette.inkFaint}
              style={[styles.input, { minHeight: 130 }, errs.message ? styles.inputBad : null]}
              accessibilityLabel="Tell us what happened"
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={type.small}>The more detail, the faster we can help.</Text>
              <Text style={type.small}>{message.length} / 5000</Text>
            </View>
            {errs.message ? <Text style={styles.err}>{errs.message}</Text> : null}
            <View style={styles.privacy}>
              <Icon name="lock" size={14} color={palette.inkMuted} />
              <Text style={[type.small, { flex: 1 }]}>Only you and the Eschool support team can see this ticket.</Text>
            </View>
            <View style={styles.acts}>
              <SmallBtn title="Clear" onPress={clearForm} />
              <Pressable onPress={() => { tap('light'); void send(); }} disabled={sending} accessibilityRole="button" style={({ pressed }) => [styles.send, pressed && { transform: [{ scale: motion.pressScale }] }]}>
                {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Send ticket</Text>}
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="What is it about?">
        {CATS.map((c) => (
          <ChoiceRow key={c.v} title={c.l} selected={category === c.v} onPress={() => { chooseCategory(c.v); setSheet(false); }} />
        ))}
      </Sheet>
    </View>
  );
}

function Steps({ answered, resolved }: { answered: boolean; resolved: boolean }) {
  const steps: [string, boolean][] = [['Sent', true], ['Answered', answered], ['Resolved', resolved]];
  return (
    <View style={styles.steps}>
      {steps.map(([l, on], i) => (
        <Fragment key={l}>
          {i ? <View style={[styles.stepLine, on && { backgroundColor: palette.teal }]} /> : null}
          <View style={styles.step}>
            <View style={[styles.stepDot, on && { backgroundColor: palette.teal }]}>{on ? <Icon name="check" size={11} color="#fff" stroke={3} /> : null}</View>
            <Text style={[type.small, on && { color: '#1F7A5A' }]}>{l}</Text>
          </View>
        </Fragment>
      ))}
    </View>
  );
}

function SmallBtn({ title, onPress, icon, primary, busy }: { title: string; onPress: () => void; icon?: IconName; primary?: boolean; busy?: boolean }) {
  const fg = primary ? '#fff' : palette.ink;
  return (
    <Pressable
      onPress={() => { tap('light'); onPress(); }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [styles.small, { backgroundColor: primary ? palette.blue : palette.paper }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={14} color={fg} stroke={2} /> : null}
      <Text style={[styles.smallText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

function Empty({ icon, title, text, action, onAction }: { icon: IconName; title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={24} color={palette.blue} /></View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={[type.small, { textAlign: 'center', maxWidth: 300 }]}>{text}</Text>
      {action && onAction ? <SmallBtn primary title={action} onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safety: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 12, borderRadius: 14, backgroundColor: palette.dangerSoft, marginTop: 8 },
  hero: { backgroundColor: palette.mint, borderRadius: 26, padding: 20, marginTop: 4 },
  heroIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: palette.ink, marginTop: 14 },
  heroText: { ...type.body, fontSize: 15, lineHeight: 22, marginTop: 4 },
  tabs: { flexDirection: 'row', gap: 6, paddingVertical: 14 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 42, paddingHorizontal: 8, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft, flexShrink: 1 },
  count: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: font.textBold, fontSize: 10.5, color: palette.inkSoft },
  card: { backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: palette.line },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h2: { fontFamily: font.textBold, fontSize: 17, color: palette.ink },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fchip: { height: 32, paddingHorizontal: 11, borderRadius: radii.pill, backgroundColor: palette.paper, justifyContent: 'center' },
  fchipOn: { backgroundColor: palette.ink },
  fchipText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkSoft },
  ticket: { borderRadius: 18, borderWidth: 1, borderColor: palette.line, padding: 12, gap: 10 },
  ticketHead: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  tIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  tSubject: { fontFamily: font.textBold, fontSize: 15, lineHeight: 21, color: palette.ink },
  pill: { borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontFamily: font.textBold, fontSize: 11.5 },
  steps: { flexDirection: 'row', alignItems: 'center' },
  step: { alignItems: 'center', gap: 4 },
  stepDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: palette.line, alignItems: 'center', justifyContent: 'center' },
  stepLine: { flex: 1, height: 2, backgroundColor: palette.line, marginBottom: 18 },
  msgMe: { backgroundColor: palette.blueSoft, borderRadius: 14, padding: 12, gap: 4 },
  msgTeam: { backgroundColor: palette.mint, borderRadius: 14, padding: 12, gap: 4 },
  msgText: { ...type.body, fontSize: 14.5, lineHeight: 21, color: palette.ink },
  wait: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: palette.paper, borderRadius: 14, padding: 10 },
  acts: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 13 },
  smallText: { fontFamily: font.textBold, fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.paper, borderRadius: radii.field, paddingHorizontal: 14, height: 48 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, height: '100%' },
  group: { ...type.overline, textTransform: 'uppercase' },
  q: { backgroundColor: palette.paper, borderRadius: 14, padding: 12, gap: 8 },
  qHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qText: { flex: 1, fontFamily: font.textBold, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  answer: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  link: { fontFamily: font.textBold, color: palette.blue, fontSize: 14.5, lineHeight: 21 },
  label: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink, marginTop: 4 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46, textAlignVertical: 'top' },
  inputBad: { borderColor: palette.danger },
  err: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.danger },
  select: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectText: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  suggest: { backgroundColor: palette.sky, borderRadius: 14, padding: 12, gap: 6 },
  prios: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  prio: { width: '48%', flexGrow: 1, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line, padding: 10, gap: 4 },
  prioDot: { width: 9, height: 9, borderRadius: 5 },
  prioTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  privacy: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 },
  send: { flex: 1, height: 48, borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  bad: { backgroundColor: palette.dangerSoft, borderRadius: 12, padding: 10 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  emptyIcon: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
});
