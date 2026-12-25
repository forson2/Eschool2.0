import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import { ApiError } from '@eschool/shared';

import { Checkbox, tap } from '@/components/auth/Buttons';
import { IconBadge, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { Kid, Tile } from '@/components/parent/parts';
import { Toggle, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { Reveal } from '@/components/motion';
import { fgc } from '@/lib/appearance';

type Student = { id: number; name: string; email_masked?: string; avatar_url?: string | null; grade?: string | null; school?: string | null };
type Request = { id: number; status: 'pending' | 'approved' | 'declined' | 'expired' | string; expires_at?: string | null };

const PERMISSIONS: { key: string; icon: IconName; title: string; desc: string; on: boolean }[] = [
  { key: 'grades', icon: 'chart', title: 'Grades & GPA', desc: 'Results, GPA and report cards', on: true },
  { key: 'schedule', icon: 'calendar', title: 'Schedule', desc: 'Classes, assignments and exam dates', on: true },
  { key: 'attendance', icon: 'checkCircle', title: 'Attendance', desc: 'Presence, lateness and absences', on: true },
  { key: 'resources', icon: 'book', title: 'Learning activity', desc: 'Resources viewed and teacher requests', on: false },
  { key: 'notifications', icon: 'bell', title: 'Notifications', desc: 'Alerts about deadlines and missed events', on: true },
];
const RELATIONSHIPS: [string, string][] = [
  ['mother', 'Mother'], ['father', 'Father'], ['guardian', 'Legal guardian'], ['grandparent', 'Grandparent'], ['relative', 'Other relative'], ['sponsor', 'Sponsor'],
];
const FAQS: [string, string][] = [
  ['Who can generate a link code?', "When you choose the link code method, we send a one-time code to your child's notifications. Only your child sees it, so they must read it out to you. A code works once and expires after 15 minutes."],
  ['What can I see once linked?', "Only the areas you turn on, such as grades and course progress. You never see your child's password, and you don't see their private messages, except messages and calls with a teacher you hire for them on the Teachers page (your child is told about this)."],
  ['Can the link be removed?', 'Yes. You can unlink at any time on My Children, and change what you can see there too. Your child can see every linked parent and what they can see in Settings, under Privacy. If your child wants a link removed, they can ask you or contact eSchool support.'],
  ['My child never received the request.', 'Ask them to check the email they signed up with, including the spam folder. You can resend the email from step 3, or use a link code instead: it arrives in their eSchool notifications.'],
  ['Do I need to pay to link?', "No. Linking is free. Once linked, you can choose to pay for your child's Basic or Pro plan on My Children."],
  ['Can I link more than one child?', 'Yes. Link each child separately; each has their own permissions and approval.'],
  ['Can two parents link to the same child?', 'Yes. Each parent or guardian links their own account, and each link is managed separately.'],
];
const SAFETY: [IconName, string, string][] = [
  ['clock', 'One-time codes', 'Codes expire after 15 minutes and can only be used once.'],
  ['checkCircle', 'Student approval', 'Email requests only activate when the student accepts them.'],
  ['eye', 'Only what you choose', 'You see only the areas you turn on, and your child can see exactly what those are.'],
  ['bell', 'Both of you are told', 'You and your child each get a notification the moment a link is made.'],
];
const STEPS = ['Find', 'Method', 'Verify', 'Access', 'Confirm'];
const status = (e: unknown) => (e instanceof ApiError ? e.status : 0);
const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Link a child: find them, choose a link code or an email request, verify, choose what you see, and confirm. */
export default function LinkChild() {
  const { api } = useSession();
  const toast = useToast();
  const [counts, setCounts] = useState({ active: 0, pending: 0 });
  const [step, setStep] = useState(1);
  const [dir, setDir] = useState<1 | -1>(1);
  const reduceMotion = useReducedMotion();
  // steps slide the way you're going (forward from the right, back from the left) instead of fading
  const stepIn = reduceMotion ? FadeIn.duration(150) : (dir === 1 ? FadeInRight : FadeInLeft).duration(320).easing(Easing.bezier(0.22, 1, 0.36, 1).factory());
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Student[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [student, setStudent] = useState<Student | null>(null);
  const [method, setMethod] = useState<'code' | 'email' | null>(null);
  const [code, setCode] = useState('');
  const [sentFor, setSentFor] = useState<number | null>(null);
  const [sentText, setSentText] = useState('');
  const [verified, setVerified] = useState<Student | null>(null);
  const [request, setRequest] = useState<(Request & { student_id: number }) | null>(null);
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [perms, setPerms] = useState<Record<string, boolean>>(Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.on])));
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [faq, setFaq] = useState<number | null>(null);
  const seq = useRef(0);

  const loadCounts = useCallback(() => {
    api
      .old<{ links: { status: string }[] }>('/api/parent/links')
      .then((r) => setCounts({ active: r.links.filter((l) => l.status === 'active').length, pending: r.links.filter((l) => l.status === 'pending').length }))
      .catch(() => {});
  }, [api]);
  useFocusEffect(useCallback(() => loadCounts(), [loadCounts]));

  // matching learners appear as the parent types (the old page searched as you typed too)
  useEffect(() => {
    const q = query.trim();
    const n = ++seq.current;
    if (q.length < 2) return;
    const t = setTimeout(() => {
      setSearching(true);
      api
        .old<{ students: Student[] }>('/api/parent/links/find', { method: 'POST', body: { query: q } })
        .then((r) => {
          if (n !== seq.current) return;
          setResults(r.students ?? []);
          setError('');
        })
        .catch((e) => n === seq.current && setError(status(e) === 429 ? 'Too many searches. Please wait a few minutes and try again.' : said(e, "Couldn't search right now. Please try again.")))
        .finally(() => n === seq.current && setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [api, query]);

  // waiting for the child to tap Yes in the email: check every 4 seconds
  useEffect(() => {
    if (step !== 3 || method !== 'email' || request?.status !== 'pending') return;
    const id = request.id;
    const h = setInterval(() => {
      api
        .old<{ request: Request }>(`/api/parent/links/email-request/${id}`)
        .then((r) => {
          const s = r.request?.status;
          if (s && s !== 'pending') {
            setRequest((cur) => (cur && cur.id === id ? { ...cur, ...r.request } : cur));
            if (s === 'approved') toast.show(`${student?.name} approved the request.`);
            else if (s === 'declined') toast.show(`${student?.name} declined the request.`, true);
          }
        })
        .catch((e) => status(e) === 404 && setRequest((cur) => (cur && cur.id === id ? { ...cur, status: 'expired' } : cur)));
    }, 4000);
    return () => clearInterval(h);
  }, [api, step, method, request, student, toast]);

  const go = (n: number) => {
    tap('light');
    setError('');
    setDir(n >= step ? 1 : -1);
    setStep(n);
  };
  const pick = (s: Student) => {
    tap('select');
    if (student?.id !== s.id) {
      setVerified(null);
      setCode('');
    }
    setStudent(s);
  };
  const sendCode = async (manual: boolean) => {
    if (!student) return;
    const name = student.name;
    try {
      await api.old('/api/parent/links/send-code', { method: 'POST', body: { student_id: student.id } });
      setSentFor(student.id);
      setSentText(`We sent a link code to ${name}'s notifications. Ask them to open the bell icon and read it to you. It expires in 15 minutes.`);
      if (manual) toast.show(`New code sent to ${name}.`);
    } catch (e) {
      if (status(e) === 429) {
        setSentFor(student.id);
        setSentText(`A code was sent to ${name} a moment ago. Ask them to check the bell icon.`);
      } else if (status(e) === 409) setError("You're already linked (or have a pending request) with this student.");
      else if (manual) toast.show(said(e, "Couldn't send the code. Please try again."), true);
      else setError(said(e, "Couldn't send the code. Please try again."));
    }
  };
  const toStep3 = () => {
    go(3);
    if (method === 'code' && student && sentFor !== student.id) void sendCode(false);
  };
  const verify = async () => {
    setError('');
    if (method === 'email') {
      if (request?.status === 'approved') return go(4);
      return setError('Your child needs to tap "Yes" in the email before you can continue.');
    }
    if (verified) return go(4);
    if (code.replace(/[-\s]/g, '').length < 9) return setError('Enter the full 9-character code.');
    setBusy(true);
    try {
      const r = await api.old<{ student: Student }>('/api/parent/links/lookup', { method: 'POST', body: { method: 'code', code: code.trim(), student_id: student?.id } });
      setVerified(r.student);
    } catch (e) {
      const s = status(e);
      setError(
        s === 410 ? 'This code has expired. Ask your child to generate a new one.'
        : s === 429 ? 'Too many attempts. Please wait a few minutes and try again.'
        : s === 404 ? "We couldn't find that code for this student. Check it and try again."
        : said(e, "Couldn't check the code. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const sendEmail = async () => {
    if (!student) return;
    setBusy(true);
    setError('');
    try {
      const r = await api.old<{ request: Request }>('/api/parent/links/email-request', { method: 'POST', body: { student_id: student.id } });
      setRequest({ ...r.request, status: r.request?.status || 'pending', student_id: student.id });
      toast.show(`Approval email sent to ${student.name}.`);
    } catch (e) {
      const s = status(e);
      const msg = s === 409 ? "You're already linked (or have a pending request) with this student."
        : s === 429 ? 'An email was sent very recently. Please wait a few minutes before sending another.'
        : said(e, "Couldn't send the email. Please try again.");
      if (request) setError(msg);
      else toast.show(msg, true);
    } finally {
      setBusy(false);
    }
  };
  const cancelEmail = async () => {
    if (!request) return;
    try {
      await api.old(`/api/parent/links/email-request/${request.id}`, { method: 'DELETE' });
    } catch (e) {
      if (status(e) !== 404) return toast.show(said(e, "Couldn't cancel the request."), true);
    }
    setRequest(null);
    toast.show('Request cancelled.');
  };
  const submit = async () => {
    if (!consent) return setError('Please confirm the statement above to continue.');
    if (!student) return;
    const body: Record<string, unknown> = { method, student_id: student.id, relationship, phone: phone.trim() || null, permissions: perms, consent: true };
    if (method === 'code') body.code = code.trim();
    else {
      if (request?.status !== 'approved') {
        toast.show("Your child hasn't approved the request yet.", true);
        return go(3);
      }
      body.request_id = request.id;
    }
    setBusy(true);
    setError('');
    try {
      const r = await api.old<{ link?: { student_name?: string } }>('/api/parent/links', { method: 'POST', body });
      const name = r.link?.student_name || student.name;
      tap('success');
      setDone(`${name}'s account is now linked to yours, and you have both been notified. You can follow their progress and change what you see on My Children.`);
      setDir(1);
      setStep(6);
      loadCounts();
    } catch (e) {
      const s = status(e);
      setError(
        s === 409 ? "You're already linked (or have a pending request) with this student."
        : s === 410 ? 'That code has expired. Go back and enter a new one.'
        : s === 429 ? 'Too many attempts. Please wait a few minutes and try again.'
        : said(e, "Couldn't link the account. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setDir(-1);
    setStep(1);
    setQuery('');
    setResults(null);
    setStudent(null);
    setMethod(null);
    setCode('');
    setSentFor(null);
    setVerified(null);
    setRequest(null);
    setRelationship('');
    setPhone('');
    setConsent(false);
    setDone('');
    setError('');
  };

  const s = verified || student;
  const relText = RELATIONSHIPS.find(([k]) => k === relationship)?.[1] ?? '';
  const allowed = PERMISSIONS.filter((p) => perms[p.key]).map((p) => p.title);
  const name = student?.name ?? 'your child';

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Link a child" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.lead}>Connect your child&apos;s eSchool account to yours to follow their grades, progress and plan. Your child takes part in every link, and you choose what you can see.</Text>
        <View style={[styles.tiles, { marginTop: 16 }]}>
          <Tile value={String(counts.active)} label="Active links" sub="Manage on My Children" bg={palette.mint} />
          <Tile value={String(counts.pending)} label="Awaiting approval" bg={palette.butter} />
        </View>
        <View style={styles.safe}>
          <Icon name="shield" size={18} color={palette.blue} />
          <Text style={styles.safeText}><Text style={{ fontFamily: font.textBold, color: palette.ink }}>Child-approved.</Text> Every link needs your child.</Text>
        </View>

        <Surface style={{ padding: 16, marginTop: 18, gap: 14 }}>
          <View>
            <Text style={styles.cardTitle}>Add a child</Text>
            <Text style={type.small}>Follow the steps below. It takes about a minute, with your child nearby.</Text>
          </View>
          <View style={styles.stepper} accessibilityRole="progressbar" accessibilityLabel={`Step ${Math.min(step, 5)} of 5`}>
            {STEPS.map((label, i) => {
              const n = i + 1;
              const on = step === n;
              const past = step > n;
              return (
                <View key={label} style={styles.stepItem}>
                  <View style={[styles.dot, (on || past) && styles.dotOn]}>
                    {past ? <Icon name="check" size={13} color="#fff" stroke={2.6} /> : <Text style={[styles.dotText, on && { color: fgc('#fff') }]}>{n}</Text>}
                  </View>
                  <Text style={[styles.stepLabel, on && { color: palette.blue }]}>{label}</Text>
                </View>
              );
            })}
          </View>

          {step === 1 ? (
            <Animated.View entering={stepIn} style={{ gap: 10 }}>
              <Text style={styles.label}>Find your child *</Text>
              <View style={styles.search}>
                <Icon name="search" size={17} color={palette.inkMuted} />
                <TextInput value={query} onChangeText={setQuery} placeholder="Start typing your child's name" placeholderTextColor={palette.inkFaint} autoComplete="off" autoCorrect={false} style={styles.searchInput} accessibilityLabel="Find your child" />
                {searching ? <ActivityIndicator size="small" color={palette.blue} /> : null}
              </View>
              <Text style={type.small}>Type your child&apos;s name and matching learner accounts will appear as you type. Tap the right one to select it.</Text>
              {query.trim().length >= 2 && results ? (
                results.length ? (
                  <View style={{ gap: 8 }}>
                    {results.map((r) => {
                      const on = student?.id === r.id;
                      return (
                        <Pressable key={r.id} testID="link-result" onPress={() => pick(r)} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.result, on && styles.resultOn]}>
                          <Kid c={{ id: r.id, avatar_url: r.avatar_url, name: r.name }} size={42} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.resultName} numberOfLines={1}>{r.name}</Text>
                            {[r.grade, r.school].filter(Boolean).length ? <Text style={type.small} numberOfLines={1}>{[r.grade, r.school].filter(Boolean).join(' · ')}</Text> : null}
                            <Text style={type.small} numberOfLines={1}>{r.email_masked}</Text>
                          </View>
                          {on ? <Icon name="checkCircle" size={22} color={palette.blue} /> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.empty}>No learner found with that name. Check the spelling and try again.</Text>
                )
              ) : null}
              <Err text={error} />
              <Actions next="Continue" disabled={!student} onNext={() => go(2)} />
            </Animated.View>
          ) : null}

          {step === 2 && student ? (
            <Animated.View entering={stepIn} style={{ gap: 12 }}>
              <Picked s={student} />
              {([
                ['code', 'Use a link code', 'Your child generates a one-time code in their account. Enter it here for an instant, verified link.', 'Fastest · Recommended', 'key'],
                ['email', 'Send a request by email', "We send an approval request to your child's account. They must approve it before the link is active.", 'Needs approval', 'mail'],
              ] as const).map(([k, title, desc, tag, icon]) => {
                const on = method === k;
                return (
                  <Pressable key={k} onPress={() => { tap('select'); setMethod(k); }} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.method, on && styles.resultOn]}>
                    <IconBadge name={icon} size={42} bg={on ? palette.blue : palette.blueSoft} color={on ? '#fff' : palette.blue} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.resultName}>{title}</Text>
                      <Text style={type.small}>{desc}</Text>
                      <Text style={[styles.tag, k === 'code' ? { color: fgc('#1F8A6A'), backgroundColor: palette.mint } : { color: fgc('#9A6A10'), backgroundColor: palette.butter }]}>{tag}</Text>
                    </View>
                  </Pressable>
                );
              })}
              <View style={styles.info}>
                <Icon name="bulb" size={16} color="#2F6FC2" />
                <Text style={styles.infoText}>
                  <Text style={{ fontFamily: font.textBold }}>Where does my child find the code?</Text> We send it to your child&apos;s notifications (the bell icon in their account). Codes expire after 15 minutes and work once.
                </Text>
              </View>
              <Actions back={() => go(1)} next="Continue" disabled={!method} onNext={toStep3} />
            </Animated.View>
          ) : null}

          {step === 3 && student ? (
            <Animated.View entering={stepIn} style={{ gap: 12 }}>
              {method === 'code' ? (
                <>
                  <Text style={styles.label}>Student link code *</Text>
                  <TextInput
                    value={code}
                    onChangeText={(v) => {
                      setCode(v.toUpperCase());
                      setVerified(null);
                    }}
                    placeholder="ESK-7H4-Q9M"
                    placeholderTextColor={palette.inkFaint}
                    maxLength={11}
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect={false}
                    style={[styles.input, styles.code]}
                    accessibilityLabel="Student link code"
                  />
                  <Text style={type.small}>Ask your child to open the bell icon in their account and read you the code. Letters are not case-sensitive.</Text>
                  {sentText ? (
                    <View style={styles.sent}>
                      <Icon name="bell" size={16} color="#1F8A6A" />
                      <Text style={[styles.infoText, { color: fgc('#185E4A') }]}>{sentText}</Text>
                    </View>
                  ) : null}
                  <Pressable onPress={() => void sendCode(true)} accessibilityRole="button" style={styles.linkBtn}>
                    <Icon name="refresh" size={15} color={palette.blue} />
                    <Text style={styles.linkBtnText}>Send a new code to my child</Text>
                  </Pressable>
                  {verified ? (
                    <View style={{ gap: 10 }}>
                      <View style={[styles.result, styles.resultOn]}>
                        <Kid c={{ id: verified.id, avatar_url: verified.avatar_url, name: verified.name }} size={42} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.resultName}>{verified.name}</Text>
                          {[verified.grade, verified.school].filter(Boolean).length ? <Text style={type.small}>{[verified.grade, verified.school].filter(Boolean).join(' · ')}</Text> : null}
                          <Text style={type.small}>{verified.email_masked}</Text>
                        </View>
                        <Text style={[styles.tag, { color: fgc('#1F8A6A'), backgroundColor: palette.mint }]}>Code verified</Text>
                      </View>
                      <View style={[styles.info, { backgroundColor: palette.butter }]}>
                        <Icon name="alert" size={16} color="#9A6A10" />
                        <Text style={styles.infoText}>Please check that this is <Text style={{ fontFamily: font.textBold }}>your child</Text>. Only continue if the name and school are correct.</Text>
                      </View>
                    </View>
                  ) : null}
                </>
              ) : !request ? (
                <>
                  <View style={styles.info}>
                    <Icon name="mail" size={16} color="#2F6FC2" />
                    <Text style={styles.infoText}>
                      We&apos;ll email <Text style={{ fontFamily: font.textBold }}>{student.email_masked || student.name}</Text> asking: &quot;Do you want to link your account to this parent?&quot; with <Text style={{ fontFamily: font.textBold }}>Yes</Text> and <Text style={{ fontFamily: font.textBold }}>No</Text> buttons. We never reveal the full email address.
                    </Text>
                  </View>
                  <Big title="Send approval email" icon="mail" busy={busy} onPress={() => void sendEmail()} />
                </>
              ) : (
                <>
                  <Approval r={request} name={name} email={student.email_masked} />
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {request.status !== 'approved' ? (
                      <Pressable onPress={() => void sendEmail()} accessibilityRole="button" style={styles.linkBtn}>
                        <Icon name={request.status === 'pending' ? 'refresh' : 'mail'} size={15} color={palette.blue} />
                        <Text style={styles.linkBtnText}>{request.status === 'pending' ? 'Resend email' : 'Send a new request'}</Text>
                      </Pressable>
                    ) : null}
                    {request.status === 'pending' ? (
                      <Pressable onPress={() => void cancelEmail()} accessibilityRole="button" style={styles.linkBtn}>
                        <Icon name="x" size={15} color={palette.danger} />
                        <Text style={[styles.linkBtnText, { color: palette.danger }]}>Cancel request</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </>
              )}
              <Err text={error} />
              <Actions
                back={() => go(2)}
                next={
                  method === 'code' ? (verified ? 'This is my child' : 'Verify code')
                  : request?.status === 'approved' ? 'Continue'
                  : request && request.status !== 'pending' ? 'Not approved' : 'Waiting for approval'
                }
                busy={busy}
                disabled={method === 'email' && request?.status !== 'approved'}
                onNext={() => void verify()}
              />
            </Animated.View>
          ) : null}

          {step === 4 ? (
            <Animated.View entering={stepIn} style={{ gap: 12 }}>
              <Text style={styles.label}>Your relationship *</Text>
              <View style={styles.rels}>
                {RELATIONSHIPS.map(([k, label]) => {
                  const on = relationship === k;
                  return (
                    <Pressable key={k} onPress={() => { tap('select'); setRelationship(k); }} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} style={[styles.rel, on && styles.relOn]}>
                      <Text style={[styles.relText, on && { color: fgc('#fff') }]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.label}>Contact number (optional)</Text>
              <TextInput value={phone} onChangeText={setPhone} placeholder="+254 7XX XXX XXX" placeholderTextColor={palette.inkFaint} inputMode="tel" autoComplete="tel" style={styles.input} accessibilityLabel="Contact number" />
              <Text style={styles.label}>What would you like to see?</Text>
              <View style={{ gap: 10 }}>
                {PERMISSIONS.map((p) => (
                  <View key={p.key} style={styles.perm}>
                    <View style={styles.permIcon}><Icon name={p.icon} size={16} color={palette.blue} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.resultName}>{p.title}</Text>
                      <Text style={type.small}>{p.desc}</Text>
                    </View>
                    <Toggle value={!!perms[p.key]} onChange={(v) => setPerms({ ...perms, [p.key]: v })} label={p.title} />
                  </View>
                ))}
              </View>
              <Text style={type.small}>You can change these at any time on My Children. Your child can see what you have access to in their Settings, under Privacy.</Text>
              <Err text={error} />
              <Actions back={() => go(3)} next="Review" onNext={() => (relationship ? go(5) : setError('Please choose your relationship to the student.'))} />
            </Animated.View>
          ) : null}

          {step === 5 && s ? (
            <Animated.View entering={stepIn} style={{ gap: 12 }}>
              <View style={styles.review}>
                {([
                  ['Student', `${s.name} (${s.email_masked || ''})`],
                  ['Method', method === 'code' ? 'Link code' : 'Email request'],
                  ['Your relationship', relText],
                  ['Access requested', allowed.length ? allowed.join(', ') : 'None'],
                  ['Activation', method === 'code' ? 'Immediate' : 'Immediate (student tapped Yes)'],
                ] as const).map(([k, v], i) => (
                  <View key={k} style={[styles.reviewRow, i > 0 && styles.divider]}>
                    <Text style={styles.reviewKey}>{k}</Text>
                    <Text style={styles.reviewVal}>{v}</Text>
                  </View>
                ))}
              </View>
              <Checkbox
                checked={consent}
                onChange={(v: boolean) => { setConsent(v); setError(''); }}
                label="I confirm I am the parent or legal guardian of this student, that the information I've entered is accurate, and that I will use this access only to support their education, in line with eSchool's Privacy Policy."
              />
              <Err text={error} />
              <Actions back={() => go(4)} next="Link Account" busy={busy} onNext={() => void submit()} />
            </Animated.View>
          ) : null}

          {step === 6 ? (
            <Animated.View entering={stepIn} style={{ gap: 12, alignItems: 'center', paddingVertical: 8 }}>
              <View style={styles.doneIcon}><Icon name="check" size={30} color={palette.teal} stroke={2.6} /></View>
              <Text style={styles.cardTitle}>Account linked!</Text>
              <Text style={[type.body, { textAlign: 'center', fontSize: 15 }]}>{done}</Text>
              <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 4 }}>
                <Big title="Go to My children" icon="users" onPress={() => router.navigate('/children')} />
                <Big title="Link another child" icon="userPlus" quiet onPress={reset} />
              </View>
            </Animated.View>
          ) : null}
        </Surface>

        <Text style={styles.h2}>Common questions</Text>
        <Text style={type.small}>Quick answers about linking.</Text>
        <Surface style={{ marginTop: 10 }}>
          {FAQS.map(([q, a], i) => (
            <Pressable key={q} onPress={() => { tap('select'); setFaq(faq === i ? null : i); }} accessibilityRole="button" accessibilityState={{ expanded: faq === i }} style={[styles.faq, i > 0 && styles.divider]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.resultName, { flex: 1 }]}>{q}</Text>
                <Icon name={faq === i ? 'x' : 'plus'} size={16} color={palette.inkMuted} />
              </View>
              <Reveal open={faq === i}><Text style={[type.small, { color: palette.inkSoft, fontSize: 14, lineHeight: 20 }]}>{a}</Text></Reveal>
            </Pressable>
          ))}
        </Surface>

        <Text style={styles.h2}>How we keep your family safe</Text>
        <Text style={type.small}>Linking is designed so that nobody can connect to a student account without that student&apos;s involvement.</Text>
        <View style={{ gap: 8, marginTop: 10 }}>
          {SAFETY.map(([icon, t, x]) => (
            <Surface key={t} style={styles.safety}>
              <IconBadge name={icon} size={38} bg={palette.mint} color="#1F8A6A" />
              <View style={{ flex: 1 }}>
                <Text style={styles.resultName}>{t}</Text>
                <Text style={type.small}>{x}</Text>
              </View>
            </Surface>
          ))}
        </View>
      </ScrollView>
      {toast.element}
    </View>
  );
}

function Picked({ s }: { s: Student }) {
  return (
    <View style={[styles.result, { backgroundColor: palette.paper, borderColor: palette.paper }]}>
      <Kid c={{ id: s.id, avatar_url: s.avatar_url, name: s.name }} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.resultName}>{s.name}</Text>
        {[s.grade, s.school].filter(Boolean).length ? <Text style={type.small}>{[s.grade, s.school].filter(Boolean).join(' · ')}</Text> : null}
        <Text style={type.small}>{s.email_masked}</Text>
      </View>
    </View>
  );
}

function Approval({ r, name, email }: { r: Request; name: string; email?: string }) {
  const [icon, bg, fg, title, text]: [IconName, string, string, string, string] =
    r.status === 'approved' ? ['checkCircle', palette.mint, '#1F8A6A', `${name} tapped Yes!`, "Their approval is confirmed. Continue to choose what you'd like to see."]
    : r.status === 'declined' ? ['xCircle', palette.dangerSoft, palette.danger, `${name} tapped No`, 'The request was declined, so the accounts were not linked. Talk to your child, then you can send a new request.']
    : r.status === 'expired' ? ['clock', palette.paper, palette.inkMuted, 'This request expired', `${name} didn't answer in time. Send a new request to try again.`]
    : ['clock', palette.sky, '#2F6FC2', `Waiting for ${name} to answer...`, `We emailed ${email || name}. Ask them to open the email and tap "Yes". This page updates by itself the moment they answer.`];
  return (
    <View style={[styles.approval, { backgroundColor: bg }]} accessibilityLiveRegion="polite">
      {r.status === 'pending' ? <ActivityIndicator color={fg} /> : <Icon name={icon} size={22} color={fg} />}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.resultName, { color: fg }]}>{title}</Text>
        <Text style={[type.small, { color: palette.inkSoft }]}>{text}</Text>
      </View>
    </View>
  );
}

function Err({ text }: { text: string }) {
  return text ? (
    <Text style={styles.err} accessibilityRole="alert">{text}</Text>
  ) : null;
}

function Actions({ back, next, onNext, disabled, busy }: { back?: () => void; next: string; onNext: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
      {back ? <View style={{ flex: 1 }}><Big title="Back" quiet onPress={back} /></View> : null}
      <View style={{ flex: 1.6 }}><Big title={next} onPress={onNext} disabled={disabled} busy={busy} /></View>
    </View>
  );
}

function Big({ title, onPress, quiet, disabled, busy, icon }: { title: string; onPress: () => void; quiet?: boolean; disabled?: boolean; busy?: boolean; icon?: IconName }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [styles.big, quiet && styles.bigQuiet, (disabled || busy) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
    >
      {busy ? <ActivityIndicator color={quiet ? palette.ink: fgc('#fff')} size="small" /> : icon ? <Icon name={icon} size={16} color={quiet ? palette.ink: fgc('#fff')} /> : null}
      <Text style={[styles.bigText, quiet && { color: palette.ink }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  safe: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, backgroundColor: palette.blueSoft, borderRadius: 14, padding: 12 },
  safeText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkSoft },
  cardTitle: { fontFamily: font.display, fontSize: 21, color: palette.ink },
  stepper: { flexDirection: 'row', justifyContent: 'space-between' },
  stepItem: { alignItems: 'center', gap: 4, flex: 1 },
  dot: { width: 28, height: 28, borderRadius: 14, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.lineStrong },
  dotOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  dotText: { fontFamily: font.textHeavy, fontSize: 12.5, color: palette.inkMuted },
  stepLabel: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted },
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: -4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, paddingHorizontal: 14, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, backgroundColor: palette.surface },
  searchInput: { flex: 1, height: 48, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  resultOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  resultName: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  empty: { fontFamily: font.textMedium, fontSize: 14, color: palette.inkMuted, backgroundColor: palette.paper, borderRadius: 14, padding: 14 },
  method: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  tag: { alignSelf: 'flex-start', fontFamily: font.textBold, fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', marginTop: 4 },
  info: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: palette.sky, borderRadius: 14, padding: 12 },
  infoText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft },
  sent: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: palette.mint, borderRadius: 14, padding: 12 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 48, backgroundColor: palette.surface },
  code: { fontFamily: font.textHeavy, fontSize: 22, letterSpacing: 3, textAlign: 'center' },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', height: 36, paddingHorizontal: 12, borderRadius: 13, backgroundColor: palette.paper },
  linkBtnText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  approval: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderRadius: 16, padding: 14 },
  rels: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rel: { height: 38, paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: palette.lineStrong, justifyContent: 'center', backgroundColor: palette.surface },
  relOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  relText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  perm: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  permIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  review: { borderRadius: 16, backgroundColor: palette.paper, overflow: 'hidden' },
  reviewRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  reviewKey: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  reviewVal: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  err: { fontFamily: font.textSemi, fontSize: 13.5, lineHeight: 19, color: palette.danger },
  big: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radii.button, backgroundColor: palette.blue, paddingHorizontal: 12 },
  bigQuiet: { backgroundColor: palette.paper },
  bigText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.mint, alignItems: 'center', justifyContent: 'center' },
  h2: { fontFamily: font.display, fontSize: 22, color: palette.ink, marginTop: 30, marginBottom: 2 },
  faq: { padding: 14, gap: 8 },
  safety: { flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' },
});
