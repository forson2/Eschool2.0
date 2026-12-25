import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Btn, Clock, EpToast, FriendPicker, Label, Lead, Note, Row, Select, TextBox, TopicCard, useCountdown, type NoteTone,
} from '@/components/activity/kit';
import { tap } from '@/components/auth/Buttons';
import { tint } from '@/components/courses/parts';
import { PillButton } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { font, palette, statusBar, type } from '@/constants/theme';
import {
  activity, clean, getContent, getPoints, logResult, makeStore, sendToFriend, shortDate, shuffle, words, WHO,
  type Activity, type ActivityId, type ActQuestion, type CharadesSetup, type Friend, type Muddy, type Pitch, type Point,
  type Store, type Topic,
} from '@/lib/activities';
import { getCourses, isLocked, stateFrom, type CourseSummary, type SavedState } from '@/lib/courses';
import { useSession } from '@/lib/session';
import { Tap, popIn, Reveal } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { fgc } from '@/lib/appearance';

type Ctx = {
  a: Activity;
  store: Store;
  courses: CourseSummary[];
  state: SavedState;
  /** courses started first, then the rest marked "not started" (courseSelect on the page) */
  courseOptions: (withAll: boolean) => { value: string; label: string; hint?: string }[];
  firstCourse: string;
  subjectOf: (id: string) => string;
  moduleOptions: (courseId: string) => { value: number; label: string }[];
  /** logResult(): saves the result and asks for the EP (shown as a toast) */
  done: (text: string) => Promise<void>;
  openModule: (courseId: string, mi: number) => void;
};

/** One activity, full screen. /activity/lucky, /activity/braindump, /activity/pitch, /activity/muddy, /activity/charades, /activity/tps. */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = activity(String(id));
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const { api, user } = useSession();
  const [data, setData] = useState<{ courses: CourseSummary[]; state: SavedState; store: Store } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ep, setEp] = useState(0);

  const fetchAll = useCallback(async () => {
    const [l, storage] = await Promise.all([getCourses(api), api.old<{ items: Record<string, string | null> }>('/api/storage')]);
    const items = storage.items || {};
    return {
      courses: l.courses,
      state: stateFrom(items, user?.email ?? '', user?.id ?? 0, l.courses),
      store: makeStore(api, items, user?.email ?? '', user?.id ?? 0),
    };
  }, [api, user?.email, user?.id]);
  const load = useCallback(
    () =>
      fetchAll()
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch(() => setError('Couldn’t load the activity. Check your connection and try again.')),
    [fetchAll],
  );
  useEffect(() => {
    fetchAll()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch(() => setError('Couldn’t load the activity. Check your connection and try again.'));
  }, [fetchAll]);

  useEffect(() => {
    if (!ep) return;
    const t = setTimeout(() => setEp(0), 3200);
    return () => clearTimeout(t);
  }, [ep]);

  const ctx = useMemo<Ctx | null>(() => {
    if (!data || !a) return null;
    const mine = new Set(data.state.enrollments.map((e) => e.courseId));
    const byId = new Map(data.courses.map((c) => [c.id, c]));
    return {
      a, store: data.store, courses: data.courses, state: data.state,
      courseOptions: (withAll) => [
        ...(withAll ? [{ value: 'all', label: 'All my subjects' }] : []),
        ...data.courses.slice().sort((x, y) => Number(mine.has(y.id)) - Number(mine.has(x.id)))
          .map((c) => ({ value: c.id, label: c.name, hint: mine.has(c.id) ? undefined : 'not started' })),
      ],
      firstCourse: data.state.enrollments.find((e) => byId.has(e.courseId))?.courseId ?? data.courses[0]?.id ?? 'math',
      subjectOf: (cid) => byId.get(cid)?.subject ?? byId.get(cid)?.name ?? '',
      moduleOptions: (cid) => (byId.get(cid)?.modules ?? []).map((m, i) => ({ value: i, label: clean(m.name) || `Module ${i + 1}` })),
      done: async (text) => setEp(await logResult(api, data.store, a.id, text)),
      openModule: (cid, mi) => {
        const enr = data.state.enrollments.find((e) => e.courseId === cid);
        if (enr && !isLocked(enr, mi)) router.push({ pathname: '/lesson/[id]/[module]', params: { id: cid, module: String(mi) } });
        else router.push({ pathname: '/course/[id]', params: { id: cid } });
      },
    };
  }, [data, a, api]);

  if (!a) return null;
  const Flow = FLOWS[a.id];

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style={statusBar} />
      <View style={[styles.head, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close activity"
          style={({ pressed }) => [styles.close, pressed && { backgroundColor: palette.blueSoft }]}
        >
          <Icon name="x" size={20} color={palette.ink} stroke={2.2} />
        </Pressable>
        <View style={[styles.icon, { backgroundColor: a.color }]}>
          <Icon name={a.icon} size={22} color="#fff" stroke={2} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header">
            {a.title}
          </Text>
          <Text style={styles.sub}>
            {WHO[a.who]} · about {a.time}
          </Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 60 + fabRoom }} keyboardShouldPersistTaps="handled">
        {ctx ? (
          <Flow ctx={ctx} />
        ) : error ? (
          <View style={{ alignItems: 'center', gap: 12, marginTop: 40 }}>
            <Text style={styles.muted}>{error}</Text>
            <PillButton label="Try again" tone="soft" onPress={load} />
          </View>
        ) : (
          <ActivityIndicator color={a.color} style={{ marginTop: 60 }} />
        )}
      </ScrollView>
      <EpToast ep={ep} title={a.title} bottom={insets.bottom + 20} />
    </KeyboardAvoidingView>
  );
}

function useNote() {
  const [note, setNote] = useState<{ text: string; tone: NoteTone } | null>(null);
  return [note, (text: string | null, tone: NoteTone = 'info') => setNote(text ? { text, tone } : null)] as const;
}

// ============================================================================ 1. LUCKY DIP (10 pulls, 20 s each, speed bonus)

type LuckyState = { course: string; qs: ActQuestion[]; i: number; score: number; right: number };

function Lucky({ ctx }: { ctx: Ctx }) {
  const { api } = useSession();
  const [course, setCourse] = useState('all');
  const [game, setGame] = useState<LuckyState | null>(null);
  const [end, setEnd] = useState<{ st: LuckyState; best: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const best = ctx.store.get<Record<string, number>>('lucky.best', {});

  const start = async () => {
    setBusy(true);
    try {
      // questions seen in the last few games come last, so they don't repeat straight away
      const seen = new Set(ctx.store.get<string[]>('lucky.seen', []));
      const all = shuffle((await getContent(api, course, 200, 0)).questions);
      const pool = all.filter((q) => !seen.has(q.question)).concat(all.filter((q) => seen.has(q.question)));
      if (!pool.length) return;
      void ctx.store.set('lucky.seen', pool.slice(0, 10).map((q) => q.question).concat([...seen]).slice(0, 80)).catch(() => {});
      setEnd(null);
      setGame({ course, qs: pool.slice(0, 10), i: 0, score: 0, right: 0 });
    } finally {
      setBusy(false);
    }
  };

  const finish = (st: LuckyState) => {
    const b = ctx.store.get<Record<string, number>>('lucky.best', {});
    const isBest = !b[st.course] || st.score > b[st.course];
    if (isBest) void ctx.store.set('lucky.best', { ...b, [st.course]: st.score }).catch(() => {});
    void ctx.done(`${st.right}/${st.qs.length} right, ${st.score} points`);
    setGame(null);
    setEnd({ st, best: isBest });
  };

  if (end) {
    return (
      <Result color={ctx.a.color} big={String(end.st.score)} unit="points" line={`${end.st.right} of ${end.st.qs.length} right`} badge={end.best ? 'New best!' : undefined}>
        <Row>
          <Btn title="Play again" icon="refresh" onPress={() => setEnd(null)} color={ctx.a.color} flex />
          <Btn title="Back to activities" tone="outline" onPress={() => router.back()} flex />
        </Row>
      </Result>
    );
  }
  if (game) return <LuckyPlay key={game.i} ctx={ctx} st={game} onNext={(st) => (st.i >= st.qs.length ? finish(st) : setGame(st))} />;
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <Lead>
        Ten surprise questions come out of the box one at a time. You have <Text style={styles.b}>20 seconds</Text> for each. A right answer scores 10 points, plus up to 5 more for speed.
      </Lead>
      <Label>Questions from</Label>
      <Select label="Questions from" value={course} options={ctx.courseOptions(true)} onChange={setCourse} />
      {best[course] ? <Note text={`Your best here: ${best[course]} points`} tone="ok" /> : null}
      <Row>
        <Btn title={busy ? 'Opening…' : 'Open the box'} icon="gift" onPress={start} disabled={busy} color={ctx.a.color} flex />
      </Row>
    </Animated.View>
  );
}

function LuckyPlay({ ctx, st, onNext }: { ctx: Ctx; st: LuckyState; onNext: (st: LuckyState) => void }) {
  const reduce = useReducedMotion();
  const [pulled, setPulled] = useState(false);
  const q = st.qs[st.i];
  const [order] = useState(() => shuffle(q.options.map((_, k) => k)));
  const [picked, setPicked] = useState<number | null | undefined>(undefined);   // undefined: not answered; null: time ran out
  const [gained, setGained] = useState(0);
  const answered = picked !== undefined;
  const left = useCountdown(20, () => answer(null, 0), pulled && !answered);

  function answer(k: number | null, l: number) {
    if (answered) return;
    setPicked(k);
    if (k === q.correct) {
      const pts = 10 + Math.round(l / 4);
      setGained(pts);
      tap('success');
    } else tap('error');
  }

  const score = st.score + gained;
  const head = (
    <View style={styles.progress}>
      <Text style={styles.muted}>
        Question {st.i + 1} of {st.qs.length}
        {pulled ? ` · ${ctx.subjectOf(q.course)}` : ''}
      </Text>
      <Text style={styles.muted}>
        <Text style={styles.b}>{score}</Text> points
      </Text>
    </View>
  );
  if (!pulled) {
    return (
      <View>
        {head}
        <Tap scaleTo={0.97}
          onPress={() => {
            tap('select');
            setPulled(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Pull a question out of the box"
          style={({ pressed }) => [styles.box, { borderColor: tint(ctx.a.color, 0.5), backgroundColor: tint(ctx.a.color, 0.08) }]}
        >
          <Animated.View entering={reduce ? FadeIn : popIn()}>
            <Icon name="gift" size={64} color={ctx.a.color} stroke={1.6} />
          </Animated.View>
          <Text style={[styles.boxText, { color: ctx.a.color }]}>Tap to pull a question</Text>
        </Tap>
      </View>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(180)}>
      {head}
      <Clock left={left} total={20} color={ctx.a.color} />
      <Text style={styles.q}>{q.question}</Text>
      <View style={{ gap: 10, marginTop: 16 }}>
        {order.map((k) => {
          const right = answered && k === q.correct;
          const wrong = answered && k === picked && k !== q.correct;
          return (
            <Pressable
              key={k}
              disabled={answered}
              onPress={() => answer(k, left)}
              testID="lucky-option"
              accessibilityRole="button"
              accessibilityLabel={`${q.options[k]}${right ? ', correct' : wrong ? ', wrong' : ''}`}
              style={({ pressed }) => [
                styles.opt,
                right && { borderColor: palette.teal, backgroundColor: palette.tealSoft },
                wrong && { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
                pressed && !answered && { transform: [{ scale: 0.985 }] },
              ]}
            >
              <Text style={styles.optText}>{q.options[k]}</Text>
              {right ? <Icon name="checkCircle" size={20} color={palette.teal} stroke={2.2} /> : wrong ? <Icon name="xCircle" size={20} color={palette.danger} stroke={2.2} /> : null}
            </Pressable>
          );
        })}
      </View>
      {answered ? (
        <>
          <Note
            text={picked === q.correct ? `Correct! +${gained} points` : picked === null ? `Time's up. The answer was: ${q.options[q.correct]}` : `Not quite. The answer was: ${q.options[q.correct]}`}
            tone={picked === q.correct ? 'ok' : 'bad'}
          />
          <Row>
            <Btn
              title={st.i + 1 < st.qs.length ? 'Next question' : 'See my score'}
              icon="arrowRight"
              color={ctx.a.color}
              flex
              onPress={() => onNext({ ...st, i: st.i + 1, score, right: st.right + (picked === q.correct ? 1 : 0) })}
            />
          </Row>
        </>
      ) : null}
    </Animated.View>
  );
}

// ============================================================================ 2. BRAIN DUMP (3 minutes of recall, then check)

function BrainDump({ ctx }: { ctx: Ctx }) {
  const [course, setCourse] = useState(ctx.firstCourse);
  const [mi, setMi] = useState(0);
  const [phase, setPhase] = useState<'setup' | 'write' | 'check'>('setup');
  const [text, setText] = useState('');

  if (phase === 'write') return <DumpWrite ctx={ctx} course={course} mi={mi} text={text} setText={setText} onEnd={() => setPhase('check')} />;
  if (phase === 'check') return <DumpCheck ctx={ctx} course={course} mi={mi} text={text} onAgain={() => { setText(''); setPhase('setup'); }} />;
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <Lead>
        Don’t look at your notes. Pick a topic, then write <Text style={styles.b}>everything</Text> you remember about it in 3 minutes: facts, words, formulas, examples. Afterwards you’ll see the module’s key points and tick what you remembered.
      </Lead>
      <Label>Course</Label>
      <Select label="Course" value={course} options={ctx.courseOptions(false)} onChange={(c) => { setCourse(c); setMi(0); }} />
      <Label>Module</Label>
      <Select label="Module" value={mi} options={ctx.moduleOptions(course)} onChange={setMi} />
      <Row>
        <Btn title="Start 3 minutes" icon="clock" onPress={() => setPhase('write')} color={ctx.a.color} flex />
      </Row>
    </Animated.View>
  );
}

function DumpWrite({ ctx, course, mi, text, setText, onEnd }: { ctx: Ctx; course: string; mi: number; text: string; setText: (t: string) => void; onEnd: () => void }) {
  const left = useCountdown(180, onEnd);
  const ideas = text.trim() ? text.split(/\n+/).filter((l) => l.trim()).length : 0;
  return (
    <View>
      <TopicCard subject={ctx.subjectOf(course)} title={ctx.moduleOptions(course)[mi]?.label ?? ''} color={ctx.a.color} />
      <Clock left={left} total={180} color={ctx.a.color} />
      <TextBox value={text} onChange={setText} placeholder="Write everything you remember, one idea per line…" autoFocus />
      <View style={styles.between}>
        <Text style={styles.muted}>
          {ideas} ideas · {words(text)} words
        </Text>
        <Btn title="I’m done" icon="arrowRight" onPress={onEnd} color={ctx.a.color} />
      </View>
    </View>
  );
}

const STOP = /^(numbers?|which|their|there|these|those|using|about|other|example|examples|following|always|between|where|while|because)$/;

function DumpCheck({ ctx, course, mi, text, onAgain }: { ctx: Ctx; course: string; mi: number; text: string; onAgain: () => void }) {
  const { api } = useSession();
  const [data, setData] = useState<{ name: string; points: Point[] } | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useNote();
  useEffect(() => {
    getPoints(api, course, mi).then(setData).catch(() => setData({ name: '', points: [] }));
  }, [api, course, mi]);
  if (!data) return <ActivityIndicator color={ctx.a.color} style={{ marginTop: 40 }} />;
  const lower = text.toLowerCase();
  const n = data.points.length;
  const pct = n ? Math.round((ticked.size / n) * 100) : 0;
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <Label>WHAT YOU WROTE · {words(text)} WORDS</Label>
      <View style={styles.mine}>
        <Text style={styles.mineText}>{text.trim() || '(nothing written)'}</Text>
      </View>
      <Label>Key points in this module</Label>
      <Text style={styles.muted}>Be honest: tick every point you really remembered. A sparkle means your notes use the same words.</Text>
      <View style={{ gap: 8, marginTop: 12 }}>
        {data.points.map((p, i) => {
          // a hint only: most of this point's important words appear in what you wrote
          const sig = p.t.toLowerCase().split(/[^a-z0-9\u00c0-\u024f]+/).filter((w) => w.length > 4 && !STOP.test(w));
          const hit = sig.length > 0 && sig.filter((w) => lower.includes(w)).length >= Math.max(1, Math.ceil(sig.length / 2));
          const on = ticked.has(i);
          return (
            <Pressable
              key={i}
              onPress={() => {
                tap('select');
                setTicked((s) => {
                  const nx = new Set(s);
                  if (nx.has(i)) nx.delete(i);
                  else nx.add(i);
                  return nx;
                });
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={[styles.point, on && { borderColor: palette.teal, backgroundColor: palette.tealSoft }]}
            >
              <View style={[styles.check, on && { backgroundColor: palette.teal, borderColor: palette.teal }]}>
                {on ? <Icon name="check" size={13} color="#fff" stroke={3} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pointText}>{p.t}</Text>
                {p.sub ? <Text style={styles.pointSub}>{p.sub}</Text> : null}
              </View>
              {hit ? <Icon name="sparkle" size={18} color={ctx.a.color} stroke={2} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.lead, { marginTop: 16 }]}>
        You remembered <Text style={styles.b}>{ticked.size} of {n}</Text> key points (<Text style={styles.b}>{pct}%</Text>)
      </Text>
      <Row>
        <Btn
          title={saved ? 'Saved' : 'Save result'}
          icon="check"
          disabled={saved}
          color={ctx.a.color}
          flex
          onPress={() => {
            const hist = ctx.store.get<unknown[]>('dump', []);
            void ctx.store.set('dump', [{ c: course, m: mi, pct, words: words(text), at: new Date().toISOString() }, ...(Array.isArray(hist) ? hist : [])].slice(0, 50)).catch(() => {});
            void ctx.done(`${data.name || ctx.moduleOptions(course)[mi]?.label}: remembered ${pct}%`);
            setSaved(true);
            setNote('Saved. Try again after revising to see how much you improve.', 'ok');
          }}
        />
        <Btn title="Revise module" tone="outline" icon="book" onPress={() => ctx.openModule(course, mi)} flex />
      </Row>
      <Note text={note?.text ?? null} tone={note?.tone} />
      {saved ? <Row><Btn title="Another topic" tone="outline" icon="refresh" onPress={onAgain} flex /></Row> : null}
    </Animated.View>
  );
}

// ============================================================================ 3. MUDDIEST POINT

function MuddiestPoint({ ctx }: { ctx: Ctx }) {
  const { api } = useSession();
  const [course, setCourse] = useState(ctx.firstCourse);
  const [mi, setMi] = useState(0);
  const [text, setText] = useState('');
  const [list, setList] = useState<Muddy[]>(() => ctx.store.get<Muddy[]>('muddy', []));
  const [note, setNote] = useNote();
  const [asking, setAsking] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [askNote, setAskNote] = useState<{ id: string; text: string; tone: NoteTone } | null>(null);

  const put = (l: Muddy[]) => {
    setList(l);
    void ctx.store.set('muddy', l).catch(() => {});
  };
  const open = list.filter((x) => !x.done);
  const done = list.filter((x) => x.done);

  const add = () => {
    const t = text.trim();
    if (t.length < 5) return setNote('Write a few words about what confuses you.', 'bad');
    const mn = clean(ctx.courses.find((c) => c.id === course)?.modules[mi]?.name);
    put([{ id: Date.now().toString(36), c: course, m: mi, mn, text: t, at: new Date().toISOString(), done: false }, ...list].slice(0, 100));
    void ctx.done(`Saved a muddy point in ${ctx.subjectOf(course)}`);
    setText('');
    setNote(null);
  };

  const item = (x: Muddy) => (
    <View key={x.id} style={[styles.mud, x.done && { opacity: 0.7 }]}>
      <View style={styles.between}>
        <Text style={[type.overline, { color: ctx.a.color }]} numberOfLines={1}>
          {ctx.subjectOf(x.c)}
        </Text>
        <Text style={styles.muted}>{shortDate(x.at)}</Text>
      </View>
      <Text style={styles.muted} numberOfLines={1}>
        {x.mn}
      </Text>
      <Text style={styles.mudText}>{x.text}</Text>
      {x.done ? (
        <Text style={[styles.muted, { color: palette.teal }]}>Understood{x.doneAt ? ` on ${shortDate(x.doneAt)}` : ''}</Text>
      ) : (
        <>
          <View style={styles.wrap}>
            <PillButton label="Revise module" tone="quiet" onPress={() => ctx.openModule(x.c, x.m)} />
            <PillButton label="Ask a friend" tone="quiet" onPress={() => setAsking(asking === x.id ? null : x.id)} />
            <PillButton
              label="I get it now"
              tone="blue"
              onPress={() => {
                put(list.map((y) => (y.id === x.id ? { ...y, done: true, doneAt: new Date().toISOString() } : y)));
                void ctx.done(`Sorted out: ${x.mn}`);
              }}
            />
            <PillButton
              label={sure === x.id ? 'Tap again to delete' : 'Delete'}
              tone="danger"
              onPress={() => {
                if (sure !== x.id) return setSure(x.id);
                put(list.filter((y) => y.id !== x.id));
              }}
            />
          </View>
          {asking === x.id ? (
            <View style={{ marginTop: 10 }}>
              <FriendPicker
                onPick={async (f: Friend) => {
                  setAskNote({ id: x.id, text: `Sending to ${f.name}…`, tone: 'info' });
                  try {
                    const r = await sendToFriend(api, f, `Can you help me? I'm stuck on this in ${ctx.subjectOf(x.c)} (${x.mn}):\n\n"${x.text}"\n\n(Muddiest Point, from Eschool Activities)`);
                    if (r?.success === false) throw new Error(r.message);
                    setAskNote({ id: x.id, text: `Sent to ${f.name}. Their answer will arrive in Messages.`, tone: 'ok' });
                  } catch (e) {
                    setAskNote({ id: x.id, text: messageOf(e), tone: 'bad' });
                  }
                }}
              />
              {askNote?.id === x.id ? <Note text={askNote.text} tone={askNote.tone} /> : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <Lead>
        What is the <Text style={styles.b}>one thing</Text> that confused you most in your last study session? Writing it down gives you a clear target for next time.
      </Lead>
      <Label>Course</Label>
      <Select label="Course" value={course} options={ctx.courseOptions(false)} onChange={(c) => { setCourse(c); setMi(0); }} />
      <Label>Module</Label>
      <Select label="Module" value={mi} options={ctx.moduleOptions(course)} onChange={setMi} />
      <Label>What confuses me</Label>
      <TextBox value={text} onChange={setText} placeholder="e.g. I don't understand when to use logarithms instead of indices." short maxLength={400} />
      <Note text={note?.text ?? null} tone={note?.tone} />
      <Row>
        <Btn title="Save my muddiest point" icon="flag" onPress={add} color={ctx.a.color} flex />
      </Row>
      <Text style={styles.h3}>
        To sort out <Text style={styles.count}>{open.length}</Text>
      </Text>
      {open.length ? open.map(item) : <Text style={styles.muted}>Nothing confusing saved. Nice!</Text>}
      {done.length ? (
        <>
          <Text style={styles.h3}>
            Sorted <Text style={styles.count}>{done.length}</Text>
          </Text>
          {done.slice(0, 10).map(item)}
        </>
      ) : null}
    </Animated.View>
  );
}

const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The message could not be sent.');

// ============================================================================ 4. 2-MINUTE PITCH

function PitchFlow({ ctx }: { ctx: Ctx }) {
  const { api } = useSession();
  const [course, setCourse] = useState(ctx.firstCourse);
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [phase, setPhase] = useState<'setup' | 'write' | 'end'>('setup');
  const [text, setText] = useState('');

  useEffect(() => {
    let alive = true;
    getContent(api, course, 0, 150).then((d) => {
      if (!alive) return;
      setTopics(d.topics);
      setTopic(shuffle(d.topics)[0] ?? null);
    }).catch(() => alive && setTopics([]));
    return () => {
      alive = false;
    };
  }, [api, course]);

  if (phase === 'write' && topic) return <PitchWrite ctx={ctx} topic={topic} text={text} setText={setText} onEnd={() => setPhase('end')} />;
  if (phase === 'end' && topic) return <PitchEnd ctx={ctx} topic={topic} text={text.trim()} onAgain={() => { setText(''); setTopic(shuffle(topics ?? [])[0] ?? null); setPhase('setup'); }} />;

  const saved = ctx.store.get<Pitch[]>('pitch', []);
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <Lead>
        Pretend you’re selling this topic to someone who knows <Text style={styles.b}>nothing</Text> about it. In 2 minutes: grab their attention, give 3 key points, one real-life example, and a strong ending. Write it, then say it out loud.
      </Lead>
      <Label>Course</Label>
      <Select label="Course" value={course} options={ctx.courseOptions(false)} onChange={(c) => { setCourse(c); setTopics(null); }} />
      <Label>Your topic</Label>
      {topics === null ? <ActivityIndicator color={ctx.a.color} /> : topic ? <TopicCard subject={ctx.subjectOf(topic.course)} title={topic.title} color={ctx.a.color} big /> : <Text style={styles.muted}>No topics found</Text>}
      <Row>
        <Btn title="Another topic" tone="outline" icon="refresh" onPress={() => setTopic(shuffle(topics ?? [])[0] ?? null)} flex />
        <Btn title="Start 2 minutes" icon="clock" onPress={() => topic && setPhase('write')} disabled={!topic} color={ctx.a.color} flex />
      </Row>
      {Array.isArray(saved) && saved.length ? (
        <>
          <Text style={styles.h3}>Your pitches</Text>
          {saved.slice(0, 5).map((p, i) => <SavedPitch key={i} p={p} subject={ctx.subjectOf(p.c)} />)}
        </>
      ) : null}
    </Animated.View>
  );
}

function SavedPitch({ p, subject }: { p: Pitch; subject: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.mud}>
      <Text style={styles.pointText}>{p.topic}</Text>
      <Text style={styles.muted}>
        {subject} · {p.words} words
      </Text>
      <Reveal open={open}><Text style={[styles.mineText, { marginTop: 8 }]}>{p.text}</Text></Reveal>
    </Pressable>
  );
}

function PitchWrite({ ctx, topic, text, setText, onEnd }: { ctx: Ctx; topic: Topic; text: string; setText: (t: string) => void; onEnd: () => void }) {
  const left = useCountdown(120, onEnd);
  return (
    <View>
      <TopicCard subject={ctx.subjectOf(topic.course)} title={topic.title} color={ctx.a.color} />
      <Clock left={left} total={120} color={ctx.a.color} />
      <View style={styles.tips}>
        {[['Hook', 'a question or surprising fact'], ['3 key points', ''], ['Example', 'from real life'], ['Close', 'why it matters']].map(([b, t]) => (
          <Text key={b} style={styles.tip}>
            <Text style={styles.b}>{b}</Text>
            {t ? `: ${t}` : ''}
          </Text>
        ))}
      </View>
      <TextBox value={text} onChange={setText} placeholder="Imagine… (write your pitch here)" autoFocus />
      <View style={styles.between}>
        <Text style={styles.muted}>{words(text)} words · aim for 150–250</Text>
        <Btn title="Finish" icon="flag" onPress={onEnd} color={ctx.a.color} />
      </View>
    </View>
  );
}

function PitchEnd({ ctx, topic, text, onAgain }: { ctx: Ctx; topic: Topic; text: string; onAgain: () => void }) {
  const { api } = useSession();
  const n = words(text);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useNote();
  const checks: [boolean, string][] = [
    [/\?|imagine|did you know|what if/i.test(text), 'Starts with a hook'],
    [n >= 80, 'Has enough detail (80+ words)'],
    [/for example|e\.g\.|like when|in real life|such as|kwa mfano/i.test(text), 'Uses an example'],
    [n <= 300, 'Short enough to say in 2 minutes'],
  ];
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <TopicCard subject={ctx.subjectOf(topic.course)} title={topic.title} color={ctx.a.color} />
      <View style={[styles.mine, { marginTop: 14 }]}>
        <Text style={styles.mineText}>{text || '(nothing written)'}</Text>
      </View>
      <View style={{ gap: 8, marginTop: 14 }}>
        {checks.map(([ok, label]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name={ok ? 'checkCircle' : 'xCircle'} size={20} color={ok ? palette.teal : palette.inkFaint} stroke={2} />
            <Text style={[styles.lead, ok && { color: palette.ink }]}>{label}</Text>
          </View>
        ))}
      </View>
      <Text style={[styles.muted, { marginTop: 14 }]}>Now stand up and say it out loud in under 2 minutes. Or send it to a friend and ask them to rate it out of 10.</Text>
      <Row>
        <Btn
          title={saved ? 'Saved' : 'Save pitch'}
          icon="check"
          disabled={!text || saved}
          color={ctx.a.color}
          flex
          onPress={() => {
            const l = ctx.store.get<Pitch[]>('pitch', []);
            void ctx.store.set('pitch', [{ c: topic.course, topic: topic.title, text, words: n, at: new Date().toISOString() }, ...(Array.isArray(l) ? l : [])].slice(0, 30)).catch(() => {});
            void ctx.done(`Pitched "${topic.title}" in ${n} words`);
            setSaved(true);
            setNote('Pitch saved.', 'ok');
          }}
        />
        <Btn title="Send to a friend" tone="outline" icon="message" disabled={!text} onPress={() => setSending(true)} flex />
      </Row>
      {sending ? (
        <View style={{ marginTop: 14 }}>
          <FriendPicker
            onPick={async (f) => {
              setNote(`Sending to ${f.name}…`);
              try {
                const r = await sendToFriend(api, f, `My 2-minute pitch on "${topic.title}" (${ctx.subjectOf(topic.course)}):\n\n${text}\n\nHow would you rate it out of 10? (2-Minute Pitch, from Eschool Activities)`);
                if (r?.success === false) throw new Error(r.message);
                setNote(`Sent to ${f.name}. Their reply will arrive in Messages.`, 'ok');
              } catch (e) {
                setNote(messageOf(e), 'bad');
              }
            }}
          />
        </View>
      ) : null}
      <Note text={note?.text ?? null} tone={note?.tone} />
      <Row>
        <Btn title="New topic" tone="outline" icon="refresh" onPress={onAgain} flex />
      </Row>
    </Animated.View>
  );
}

// ============================================================================ 5. LEARNING CHARADES (two teams, pass the phone)

type Game = { cfg: CharadesSetup; deck: Topic[]; all: Topic[]; score: [number, number]; turn: number };

function Charades({ ctx }: { ctx: Ctx }) {
  const { api } = useSession();
  const saved = ctx.store.get<CharadesSetup>('charades.setup', { a: 'Team A', b: 'Team B', secs: 60, rounds: 2, c: 'all' });
  const [cfg, setCfg] = useState<CharadesSetup>(saved);
  const [game, setGame] = useState<Game | null>(null);
  const [phase, setPhase] = useState<'pass' | 'act' | 'up' | 'end'>('pass');
  const [got, setGot] = useState(0);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const c = { ...cfg, a: cfg.a.trim() || 'Team A', b: cfg.b.trim() || 'Team B' };
      void ctx.store.set('charades.setup', c).catch(() => {});
      const all = (await getContent(api, c.c, 0, 400)).topics;
      if (!all.length) return;
      setGame({ cfg: c, all, deck: shuffle(all), score: [0, 0], turn: 0 });
      setPhase('pass');
    } finally {
      setBusy(false);
    }
  };

  if (!game) {
    return (
      <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
        <Lead>
          Play with friends in the same room. One person from a team acts out the topic on the screen <Text style={styles.b}>without speaking</Text>. Their team guesses. Then pass the phone to the other team.
        </Lead>
        <Label>Topics from</Label>
        <Select label="Topics from" value={cfg.c} options={ctx.courseOptions(true)} onChange={(c) => setCfg({ ...cfg, c })} />
        <View style={styles.two}>
          <View style={{ flex: 1 }}>
            <Label>Team 1</Label>
            <TextInput value={cfg.a} onChangeText={(a) => setCfg({ ...cfg, a })} maxLength={20} style={styles.input} accessibilityLabel="Team 1" />
          </View>
          <View style={{ flex: 1 }}>
            <Label>Team 2</Label>
            <TextInput value={cfg.b} onChangeText={(b) => setCfg({ ...cfg, b })} maxLength={20} style={styles.input} accessibilityLabel="Team 2" />
          </View>
        </View>
        <View style={styles.two}>
          <View style={{ flex: 1 }}>
            <Label>Time per turn</Label>
            <Select label="Time per turn" value={cfg.secs} options={[45, 60, 90].map((v) => ({ value: v, label: `${v} seconds` }))} onChange={(secs) => setCfg({ ...cfg, secs })} />
          </View>
          <View style={{ flex: 1 }}>
            <Label>Turns per team</Label>
            <Select label="Turns per team" value={cfg.rounds} options={[1, 2, 3].map((v) => ({ value: v, label: String(v) }))} onChange={(rounds) => setCfg({ ...cfg, rounds })} />
          </View>
        </View>
        <View style={[styles.tips, { marginTop: 16 }]}>
          <Text style={styles.tip}>No talking, no mouthing words, no pointing at things with writing.</Text>
          <Text style={styles.tip}>Show how many words with your fingers.</Text>
          <Text style={styles.tip}>
            Tap <Text style={styles.b}>Got it</Text> when your team says it, or <Text style={styles.b}>Skip</Text> if it’s too hard.
          </Text>
        </View>
        <Row>
          <Btn title={busy ? 'Getting topics…' : 'Start the game'} icon="users" onPress={start} disabled={busy} color={ctx.a.color} flex />
        </Row>
      </Animated.View>
    );
  }

  const total = game.cfg.rounds * 2;
  const team = game.turn % 2;
  const names = [game.cfg.a, game.cfg.b];
  const board = (highlight: number | null) => (
    <View style={styles.board}>
      {names.map((nm, i) => (
        <View key={i} style={[styles.boardCell, highlight === i && { borderColor: ctx.a.color, backgroundColor: tint(ctx.a.color, 0.08) }]}>
          <Text style={styles.muted} numberOfLines={1}>
            {nm}
          </Text>
          <Text style={styles.boardNum}>{game.score[i]}</Text>
        </View>
      ))}
    </View>
  );

  if (phase === 'end') {
    const [a, b] = game.score;
    const tie = a === b;
    const win = a > b ? game.cfg.a : game.cfg.b;
    return (
      <Result color={ctx.a.color} icon="trophy" headline={tie ? 'It’s a draw!' : `${win} wins!`}>
        {board(tie ? null : a > b ? 0 : 1)}
        <Row>
          <Btn title="Play again" icon="refresh" onPress={() => setGame(null)} color={ctx.a.color} flex />
          <Btn title="Back to activities" tone="outline" onPress={() => router.back()} flex />
        </Row>
      </Result>
    );
  }
  if (phase === 'up') {
    return (
      <Result color={ctx.a.color} icon="bell" headline="Time’s up!" line={`${names[team]} guessed ${got} this turn.`}>
        {board(null)}
        <Row>
          <Btn
            title={game.turn + 1 < total ? 'Pass the phone' : 'See who won'}
            icon="arrowRight"
            color={ctx.a.color}
            flex
            onPress={() => {
              const nx = { ...game, turn: game.turn + 1 };
              setGame(nx);
              if (nx.turn >= total) {
                const [x, y] = nx.score;
                void ctx.done(x === y ? `Draw ${x}–${y}` : `${x > y ? nx.cfg.a : nx.cfg.b} won ${Math.max(x, y)}–${Math.min(x, y)}`);
                setPhase('end');
              } else setPhase('pass');
            }}
          />
        </Row>
      </Result>
    );
  }
  if (phase === 'act') {
    return (
      <Acting
        ctx={ctx}
        game={game}
        onGot={() => {
          setGot((g) => g + 1);
          const score: [number, number] = [...game.score];
          score[team] += 1;
          return score;
        }}
        setGame={setGame}
        onUp={() => setPhase('up')}
        got={got}
      />
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(180)} style={{ alignItems: 'stretch' }}>
      {board(team)}
      <View style={styles.pass}>
        <Icon name="device" size={52} color={ctx.a.color} stroke={1.6} />
        <Text style={styles.passTitle}>{names[team]}, it’s your turn</Text>
        <Text style={[styles.lead, { textAlign: 'center' }]}>
          Turn {Math.floor(game.turn / 2) + 1} of {game.cfg.rounds}. Give the phone to your actor. Everyone else, <Text style={styles.b}>don’t look at the screen</Text>.
        </Text>
      </View>
      <Btn
        title="I’m the actor: show me the topic"
        icon="play"
        color={ctx.a.color}
        onPress={() => {
          setGot(0);
          setPhase('act');
        }}
      />
    </Animated.View>
  );
}

function Acting({ ctx, game, setGame, onGot, onUp, got }: {
  ctx: Ctx; game: Game; setGame: (g: Game) => void; onGot: () => [number, number]; onUp: () => void; got: number;
}) {
  const left = useCountdown(game.cfg.secs, onUp);
  const card = game.deck[game.deck.length - 1];
  const next = (score: [number, number]) => {
    let deck = game.deck.slice(0, -1);
    if (!deck.length) deck = shuffle(game.all);
    setGame({ ...game, deck, score });
  };
  return (
    <View>
      <Clock left={left} total={game.cfg.secs} color={ctx.a.color} />
      <Animated.View key={card?.title} entering={popIn()} style={[styles.card, { backgroundColor: ctx.a.color }]}>
        <Text style={styles.cardSub}>{ctx.subjectOf(card?.course ?? '')}</Text>
        <Text style={styles.cardText}>{card?.title}</Text>
      </Animated.View>
      <Row>
        <Btn title="Skip" tone="outline" icon="arrowRight" onPress={() => next(game.score)} flex />
        <Btn
          title="Got it!"
          icon="check"
          color={ctx.a.color}
          flex
          onPress={() => {
            tap('success');
            next(onGot());
          }}
        />
      </Row>
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 12 }]}>{got} guessed this turn</Text>
    </View>
  );
}

// ============================================================================ 6. THINK-PAIR-SHARE

function Steps({ at }: { at: 0 | 1 | 2 }) {
  return (
    <View style={styles.steps}>
      {['Think', 'Pair', 'Share'].map((s, i) => (
        <View key={s} style={[styles.step, i === at && styles.stepOn, i < at && styles.stepDone]}>
          {i < at ? <Icon name="check" size={13} color={palette.teal} stroke={3} /> : null}
          <Text style={[styles.stepText, i === at && { color: fgc('#fff') }, i < at && { color: palette.teal }]}>
            {i + 1} {s}
          </Text>
        </View>
      ))}
    </View>
  );
}

function ThinkPairShare({ ctx }: { ctx: Ctx }) {
  const { api } = useSession();
  const [course, setCourse] = useState(ctx.firstCourse);
  const [qs, setQs] = useState<ActQuestion[] | null>(null);
  const [q, setQ] = useState<ActQuestion | null>(null);
  const [phase, setPhase] = useState<'setup' | 'think' | 'pair' | 'share'>('setup');
  const [mine, setMine] = useState('');
  const [final, setFinal] = useState('');
  const [friend, setFriend] = useState<Friend | null>(null);
  const [note, setNote] = useNote();
  const [savedAnswer, setSavedAnswer] = useState(false);

  useEffect(() => {
    let alive = true;
    getContent(api, course, 120, 0).then((d) => {
      if (!alive) return;
      setQs(d.questions);
      setQ(shuffle(d.questions)[0] ?? null);
    }).catch(() => alive && setQs([]));
    return () => {
      alive = false;
    };
  }, [api, course]);

  const qCard = q ? (
    <View style={[styles.mine, { marginTop: 14 }]}>
      <Text style={styles.q}>{q.question}</Text>
      {phase === 'setup' ? <Text style={[styles.muted, { marginTop: 6 }]}>Explain how you know, in your own words.</Text> : null}
    </View>
  ) : null;

  if (phase === 'think' && q) {
    return (
      <View>
        <Steps at={0} />
        {qCard}
        <ThinkClock color={ctx.a.color} />
        <TextBox value={mine} onChange={setMine} placeholder="My idea is… because…" short autoFocus />
        <View style={styles.between}>
          <Text style={[styles.muted, { flex: 1 }]}>Your own idea first. No looking it up!</Text>
          <Btn title="Next: pair up" icon="arrowRight" onPress={() => setPhase('pair')} color={ctx.a.color} />
        </View>
      </View>
    );
  }
  if (phase === 'pair' && q) {
    return (
      <View>
        <Steps at={1} />
        {qCard}
        <Label>Your idea</Label>
        <TextBox value={mine} onChange={setMine} placeholder="My idea is… because…" short />
        <Label>Send it to a friend</Label>
        <FriendPicker
          picked={friend?.id}
          onPick={async (f) => {
            setFriend(f);
            if (!mine.trim()) return setNote('Write your idea first, then pick the friend again.', 'bad');
            setNote(`Sending to ${f.name}…`);
            try {
              const r = await sendToFriend(api, f, `Think-Pair-Share: ${q.question}\n\nMy idea: ${mine.trim()}\n\nWhat do you think? Let's agree on the best answer. (from Eschool Activities)`);
              if (r?.success === false) throw new Error(r.message);
              setNote(`Sent to ${f.name}. Chat in Messages, then come back and write your answer together.`, 'ok');
            } catch (e) {
              setNote(messageOf(e), 'bad');
            }
          }}
        />
        <Note text={note?.text ?? null} tone={note?.tone} />
        <Text style={[styles.muted, { marginTop: 14 }]}>Studying with someone next to you? Just talk it through and continue.</Text>
        <Row>
          <Btn title="Next: share" icon="arrowRight" onPress={() => { setFinal(mine.trim()); setNote(null); setPhase('share'); }} color={ctx.a.color} flex />
        </Row>
      </View>
    );
  }
  if (phase === 'share' && q) {
    return (
      <View>
        <Steps at={2} />
        {qCard}
        <Label>Our best answer</Label>
        <TextBox value={final} onChange={setFinal} placeholder="Together we think… because…" short />
        <Row>
          <Btn
            title={savedAnswer ? 'Saved' : 'Save and check the answer'}
            icon="check"
            disabled={savedAnswer}
            color={ctx.a.color}
            flex
            onPress={() => {
              const l = ctx.store.get<unknown[]>('tps', []);
              void ctx.store.set('tps', [{ c: q.course, q: q.question, mine: mine.trim(), final: final.trim(), friend: friend ? friend.name : null, at: new Date().toISOString() }, ...(Array.isArray(l) ? l : [])].slice(0, 30)).catch(() => {});
              void ctx.done(friend ? `Answered a ${ctx.subjectOf(q.course)} question with ${friend.name}` : `Answered a ${ctx.subjectOf(q.course)} question`);
              setSavedAnswer(true);
            }}
          />
        </Row>
        {savedAnswer ? (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={[styles.answer, { borderColor: palette.teal }]}>
            <Text style={[type.overline, { color: palette.teal }]}>The correct answer</Text>
            <Text style={styles.answerText}>{q.options[q.correct]}</Text>
            <Text style={styles.muted}>Did your answer agree? If not, talk about why with your partner.</Text>
            <Row>
              <Btn
                title="Another question"
                icon="refresh"
                color={ctx.a.color}
                flex
                onPress={() => {
                  setQ(shuffle(qs ?? [])[0] ?? null);
                  setMine('');
                  setFinal('');
                  setFriend(null);
                  setSavedAnswer(false);
                  setPhase('setup');
                }}
              />
            </Row>
          </Animated.View>
        ) : null}
      </View>
    );
  }
  return (
    <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
      <Steps at={0} />
      <Lead>
        Think about the question on your own for <Text style={styles.b}>1 minute</Text> and note your idea. Next you’ll send it to a friend, then write your best answer together.
      </Lead>
      <Label>Course</Label>
      <Select label="Course" value={course} options={ctx.courseOptions(false)} onChange={(c) => { setCourse(c); setQs(null); }} />
      {qs === null ? <ActivityIndicator color={ctx.a.color} style={{ marginTop: 16 }} /> : q ? qCard : <Text style={[styles.muted, { marginTop: 14 }]}>No questions found.</Text>}
      <Row>
        <Btn title="Another question" tone="outline" icon="refresh" onPress={() => setQ(shuffle(qs ?? [])[0] ?? null)} flex />
        <Btn title="Start thinking (1 min)" icon="clock" disabled={!q} onPress={() => setPhase('think')} color={ctx.a.color} flex />
      </Row>
    </Animated.View>
  );
}

/** The minute to think: when it runs out, nothing is taken away (the page made the button pulse). */
function ThinkClock({ color }: { color: string }) {
  const left = useCountdown(60, () => tap('select'));
  return <Clock left={left} total={60} color={color} />;
}

// ============================================================================ shared

function Result({ color, big, unit, line, badge, icon, headline, children }: {
  color: string; big?: string; unit?: string; line?: string; badge?: string; icon?: 'trophy' | 'bell'; headline?: string; children?: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ alignItems: 'center' }}>
      {icon ? (
        <Animated.View entering={reduce ? FadeIn : popIn()} style={[styles.resIcon, { backgroundColor: icon === 'trophy' ? '#F59E0B' : color }]}>
          <Icon name={icon} size={40} color="#fff" stroke={1.8} />
        </Animated.View>
      ) : null}
      {big ? (
        <Animated.Text entering={reduce ? FadeIn : popIn()} style={[styles.big, { color }]}>
          {big}
          <Text style={styles.bigUnit}> {unit}</Text>
        </Animated.Text>
      ) : null}
      {headline ? <Text style={styles.passTitle}>{headline}</Text> : null}
      {line ? <Text style={[styles.lead, { textAlign: 'center', marginTop: 6 }]}>{line}</Text> : null}
      {badge ? (
        <View style={styles.badge}>
          <Icon name="trophy" size={15} color="#8A5300" stroke={2.2} />
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <View style={{ alignSelf: 'stretch', marginTop: 10 }}>{children}</View>
    </Animated.View>
  );
}

const FLOWS: Record<ActivityId, (p: { ctx: Ctx }) => React.ReactNode> = {
  lucky: Lucky, braindump: BrainDump, muddy: MuddiestPoint, pitch: PitchFlow, charades: Charades, tps: ThinkPairShare,
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: palette.line },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.display, fontSize: 21, lineHeight: 26, color: palette.ink },
  sub: { ...type.small },
  b: { fontFamily: font.textBold, color: palette.ink },
  lead: { ...type.body, fontSize: 15.5, lineHeight: 23 },
  muted: { ...type.small, fontSize: 13.5, lineHeight: 19 },
  progress: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  box: { marginTop: 16, height: 300, borderRadius: 28, borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 14 },
  boxText: { fontFamily: font.textBold, fontSize: 16 },
  q: { fontFamily: font.display, fontSize: 22, lineHeight: 29, color: palette.ink },
  opt: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16,
    borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface,
  },
  optText: { flex: 1, fontFamily: font.textMedium, fontSize: 16, lineHeight: 22, color: palette.ink },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 14 },
  mine: { padding: 16, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  mineText: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: palette.inkSoft },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  check: { width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  pointText: { fontFamily: font.textSemi, fontSize: 15, lineHeight: 21, color: palette.ink },
  pointSub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: palette.inkMuted, marginTop: 2 },
  h3: { fontFamily: font.display, fontSize: 21, lineHeight: 26, color: palette.ink, marginTop: 28, marginBottom: 10 },
  count: { fontFamily: font.textBold, fontSize: 15, color: palette.inkMuted },
  mud: { padding: 16, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, gap: 4, marginBottom: 10 },
  mudText: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 23, color: palette.ink, marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  tips: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: 'rgba(13, 23, 48, 0.04)', marginBottom: 12 },
  tip: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  two: { flexDirection: 'row', gap: 12 },
  input: {
    height: 52, borderRadius: 14, borderWidth: 1, borderColor: palette.lineStrong, backgroundColor: palette.surface, paddingHorizontal: 14,
    fontFamily: font.textSemi, fontSize: 15.5, color: palette.ink,
  },
  board: { flexDirection: 'row', gap: 10 },
  boardCell: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  boardNum: { fontFamily: font.display, fontSize: 32, lineHeight: 38, color: palette.ink },
  pass: { alignItems: 'center', gap: 10, paddingVertical: 36 },
  passTitle: { fontFamily: font.display, fontSize: 26, lineHeight: 32, color: palette.ink, textAlign: 'center', marginTop: 10 },
  card: { marginTop: 8, minHeight: 240, borderRadius: 28, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 10 },
  cardSub: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 1.3, color: 'rgba(255,255,255,0.75)' },
  cardText: { fontFamily: font.display, fontSize: 30, lineHeight: 37, color: '#fff', textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 6, marginBottom: 16 },
  step: { flex: 1, height: 34, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: 'rgba(13, 23, 48, 0.05)' },
  stepOn: { backgroundColor: palette.blue },
  stepDone: { backgroundColor: palette.tealSoft },
  stepText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkMuted },
  answer: { marginTop: 16, padding: 16, borderRadius: 18, borderWidth: 1.5, backgroundColor: palette.tealSoft, gap: 6 },
  answerText: { fontFamily: font.display, fontSize: 21, lineHeight: 27, color: palette.ink },
  big: { fontFamily: font.display, fontSize: 72, lineHeight: 80, marginTop: 24 },
  bigUnit: { fontFamily: font.textSemi, fontSize: 18, color: palette.inkMuted },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: '#FEF3D9' },
  badgeText: { fontFamily: font.textBold, fontSize: 14, color: '#8A5300' },
  resIcon: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
});
