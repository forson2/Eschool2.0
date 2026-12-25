import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Bar } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { Tile } from '@/components/parent/parts';
import { FormField, Group, NavRow, SaveBar, SettingsPage, ToggleRow, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { LESSON_MAX, LESSON_MIN, listOf, loadTeaching, type Eng, type Profile } from '@/lib/teacher';

type Stats = { followers: number; resources: number; rating: number; ratings: number };
type Lesson = { rate: string; location: string; availability: string };
const of = (p: Profile): Lesson => ({
  rate: p.rate == null ? '' : String(p.rate), location: p.location || '', availability: p.availability || '',
});

/**
 * Teaching (the old teacher Settings > Teaching): the numbers, requests and private learners (on Lesson requests),
 * private lesson details (fee, where you're based, when you're available) saved together, taking new learners,
 * the teaching profile as families see it, and what they can and can't see.
 */
export default function TeachingSettings() {
  const { api } = useSession();
  const toast = useToast();
  const [p, setP] = useState<Profile | null>(null);
  const [eng, setEng] = useState<Eng[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [v, setV] = useState<Lesson | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      Promise.all([loadTeaching(api), api.page<{ stats: Stats }>('/teacher-settings').catch(() => null)])
        .then(([t, s]) => {
          setP(t.profile);
          setV(of(t.profile));
          setEng(t.eng);
          if (s) setStats(s.stats);
          setError(null);
        })
        .catch((e) => setError(e instanceof Error ? e.message : 'Please try again.')),
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // the whole profile goes back each time, as on the old page
  const save = async (changes: Partial<Record<string, unknown>>) => {
    const q = p ?? {};
    await api.old('/api/tutor-profile', {
      method: 'POST',
      body: {
        headline: q.headline || '', bio: q.bio || '', subjects: listOf(q.subjects), levels: listOf(q.levels), qualifications: listOf(q.qualifications),
        experience_years: q.experience_years ?? null, rate: q.rate ?? null, session_minutes: q.session_minutes || 60, mode: q.mode || 'online',
        location: q.location || '', availability: q.availability || '', accepting: q.accepting !== 0, ...changes,
      },
    });
    const fresh = (await api.old<{ profile?: Profile }>('/api/tutor-profile')).profile ?? {};
    setP(fresh);
    return fresh;
  };

  const saved = p ? of(p) : null;
  const dirty = !!v && !!saved && (Object.keys(v) as (keyof Lesson)[]).some((k) => String(v[k]).trim() !== String(saved[k]));
  const set = <K extends keyof Lesson>(k: K, val: Lesson[K]) => {
    setV((x) => (x ? { ...x, [k]: val } : x));
    if (k === 'rate') setErr(null);
  };
  const saveLesson = async () => {
    if (!v) return;
    const rate = v.rate.trim() === '' ? null : Number(v.rate);
    if (rate != null && (!Number.isFinite(rate) || rate < LESSON_MIN || rate > LESSON_MAX)) {
      setErr(`Enter an amount from KES ${LESSON_MIN} to ${LESSON_MAX.toLocaleString()}, or leave it empty.`);
      return toast.show('Please fix the highlighted field.', true);
    }
    setBusy(true);
    try {
      const fresh = await save({ rate, location: v.location.trim(), availability: v.availability.trim() });
      setV(of(fresh));
      toast.show('Lesson details saved. Parents see them on your profile now.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(false);
    }
  };
  const setAccepting = async (on: boolean) => {
    try {
      await save({ accepting: on });
      toast.show(on ? "You're taking new learners. Parents can send you requests." : "New requests are paused. Families you already teach aren't affected.");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  const pend = eng.filter((e) => e.status === 'pending').length;
  const mine = eng.filter((e) => e.status === 'active');
  const subs = listOf(p?.subjects);
  const lv = listOf(p?.levels);
  const quals = listOf(p?.qualifications);
  const checks: [unknown, string][] = p
    ? [[p.headline, 'Headline'], [p.bio, 'About you'], [subs.length, 'Subjects'], [lv.length, 'Grades'], [quals.length, 'Qualifications'], [p.experience_years != null && String(p.experience_years) !== '', 'Years teaching'], [p.rate, 'Lesson fee']]
    : [];
  const done = checks.filter((c) => c[0]).length;
  const missing = checks.filter((c) => !c[0]).map((c) => c[1]);

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage
        title="Private lessons"
        footer={<SaveBar visible={dirty} busy={busy} onSave={() => void saveLesson()} onDiscard={() => { if (saved) setV(saved); setErr(null); toast.show('Changes discarded.'); }} />}
      >
        {!p || !v ? (
          error ? <Text style={styles.err}>{error}</Text> : <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Text style={styles.lead}>Your private lessons, the requests parents send you, and how your teaching profile looks.</Text>
            {stats ? (
              <View style={styles.tiles}>
                <Tile value={String(stats.followers)} label={`Learner${stats.followers === 1 ? '' : 's'} following you`} bg={palette.sky} />
                <Tile value={String(stats.resources)} label={`Resource${stats.resources === 1 ? '' : 's'} shared`} bg={palette.lilac} />
                <Tile value={`${Number(stats.rating || 0).toFixed(1)} / 5`} label={stats.ratings ? `From ${stats.ratings} rating${stats.ratings === 1 ? '' : 's'}` : 'No ratings yet'} bg={palette.butter} />
              </View>
            ) : null}

            <Group title="Requests and learners">
              <NavRow testID="row-requests" icon="mail" color="#E8590C" title="Requests from parents" badge={pend}
                value={pend ? `${pend} waiting for you` : 'All answered'} onPress={() => router.navigate('/requests')} />
              <NavRow testID="row-learners" icon="users" color={palette.blue} title="Your private learners"
                value={mine.length ? mine.map((e) => `${e.child.first_name} · ${e.sessions_left} left`).join(', ') : 'No learners yet'}
                onPress={() => router.navigate({ pathname: '/requests', params: { tab: 'learners' } })} />
            </Group>

            <Group title="Private lessons" footer="What parents see before they send you a request. Your fee is shown to parents only.">
              <ToggleRow
                title="Taking new private learners"
                desc={p.accepting === 0 ? "Paused. Parents see that you are not taking new learners and can't send a request." : 'Parents can send you a request from your profile.'}
                value={p.accepting !== 0}
                onChange={(on) => void setAccepting(on)}
              />
              <View style={styles.form}>
                <FormField label="Fee per lesson (KES)" value={v.rate} onChangeText={(t) => set('rate', t.replace(/[^\d]/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="e.g. 800"
                  error={err} hint="From KES 50 to 100,000. You can still agree a different fee when you accept a request." />
                {/* the server keeps every lesson online on Eschool and 60 minutes long (the old page's length and
                    "how you teach" choices were not saved); a length is chosen when accepting a request */}
                <View style={styles.fixed}>
                  <Icon name="video" size={16} color={palette.blueInk} />
                  <Text style={styles.fixedText}>Lessons happen online, in an Eschool call, and last 60 minutes. You can choose another length when you accept a request.</Text>
                </View>
                <FormField label="Where you're based (optional)" value={v.location} onChangeText={(t) => set('location', t)} max={80} placeholder="e.g. Eldoret, Kenya" hint="Helps parents who want in-person lessons." />
                <FormField label="Usually available (optional)" value={v.availability} onChangeText={(t) => set('availability', t)} max={200} placeholder="e.g. Weekdays after 4pm, Saturday mornings" />
              </View>
            </Group>

            <Group title="Teaching profile" footer="Your headline, subjects, grades and qualifications, as learners and parents see them.">
              <View style={styles.tp}>
                <Text style={styles.tpHead}>{p.headline || 'No headline yet'}</Text>
                <Text style={type.small}>
                  {[p.experience_years != null && String(p.experience_years) !== '' ? `${p.experience_years} year${Number(p.experience_years) === 1 ? '' : 's'} teaching` : '', p.location || ''].filter(Boolean).join(' · ') || "Add your years teaching and where you're based."}
                </Text>
                <Chips title="Subjects" list={subs} />
                <Chips title="Grades" list={lv} />
                <View style={{ gap: 6, marginTop: 4 }}>
                  <View style={styles.between}>
                    <Text style={styles.small}>Profile filled in</Text>
                    <Text style={styles.smallBold}>{done} of {checks.length}</Text>
                  </View>
                  <Bar value={(done / Math.max(1, checks.length)) * 100} />
                  <Text style={type.small}>{missing.length ? `Still to add: ${missing.join(', ')}.` : 'Everything is filled in. Parents can see all they need to choose you.'}</Text>
                </View>
              </View>
              <NavRow testID="row-edit-profile" icon="pen" color={palette.blue} title="Edit on your profile" onPress={() => router.push((pageByKey('teacher-profile')?.to ?? '/') as never)} />
            </Group>

            <Group title="What learners and parents see" footer="Checked by Eschool's servers, together with your choices in Privacy & data.">
              <View style={styles.can}>
                <Text style={styles.canHead}><Icon name="eye" size={15} color={palette.teal} />  They can see</Text>
                {['Your name, headline, subjects, grades and qualifications', 'Your public resources and your live classes', 'Your rating, reviews and your replies to them',
                  "Parents only: your private lesson fee, lesson length and when you're available"].map((t) => <Text key={t} style={styles.li}>• {t}</Text>)}
                <Text style={[styles.canHead, { marginTop: 12 }]}><Icon name="lock" size={15} color={palette.danger} />  They never see</Text>
                {['Your email address, phone number or home address', 'Resources you set to "Only me"', 'Your schedule, notes and day marks',
                  'Your settings, sign-in history or other families you teach'].map((t) => <Text key={t} style={styles.li}>• {t}</Text>)}
              </View>
            </Group>
          </Animated.View>
        )}
      </SettingsPage>
      {toast.element}
    </>
  );
}

function Chips({ title, list }: { title: string; list: string[] }) {
  return (
    <View style={{ gap: 6, marginTop: 8 }}>
      <Text style={styles.smallBold}>{title}</Text>
      {list.length ? (
        <View style={styles.pills}>
          {list.map((x) => <Text key={x} style={styles.chip}>{x}</Text>)}
        </View>
      ) : <Text style={type.small}>None chosen yet</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22, marginBottom: 14 },
  err: { fontFamily: font.textSemi, fontSize: 14, color: palette.danger, marginTop: 20 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  form: { padding: 16, paddingBottom: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  fixed: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 14, backgroundColor: palette.blueSoft, marginBottom: 14 },
  fixedText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.blueInk },
  tp: { padding: 16, gap: 2 },
  tpHead: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  small: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
  smallBold: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  chip: { fontFamily: font.textBold, fontSize: 12.5, color: palette.blueInk, backgroundColor: palette.blueSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  can: { padding: 16, gap: 4 },
  canHead: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: 2 },
  li: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 20, color: palette.inkSoft },
});
