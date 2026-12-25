import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ProgressRing, Segmented, tint } from '@/components/courses/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa } from '@/components/Icon';
import { PageState, Sheet, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import {
  EXPLORE,
  FIELDS,
  loadCareer,
  QUESTIONS,
  resultKey,
  savedKey,
  testResult,
  type CareerState,
  type ExploreCareer,
  type Mission,
  type SavedTest,
} from '@/lib/career';
import { useSession } from '@/lib/session';
import { useCourseList } from '@/lib/use-courses';
import { fgc } from '@/lib/appearance';

type Tab = 'mine' | 'missions' | 'explore' | 'test';
const fmtDay = (key: string) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

/** Career growth: your dream career and how ready you are for it, weekly missions, careers to explore, the interest test. */
export default function CareerScreen() {
  const { api, user } = useSession();
  const insets = useSafeAreaInsets();
  const { list, state, reload: reloadCourses } = useCourseList();
  const [tab, setTab] = useState<Tab>('mine');
  const [c, setC] = useState<CareerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();
  const email = user?.email ?? '';
  const catalog = useMemo(() => list?.courses ?? [], [list]);

  const fetchCareer = useCallback(() => loadCareer(api, state, catalog), [api, state, catalog]);
  useEffect(() => {
    if (!list) return;
    let alive = true;
    fetchCareer()
      .then((d) => alive && (setC(d), setError(null)))
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Career growth could not be loaded.'));
    return () => {
      alive = false;
    };
  }, [fetchCareer, list]);

  const reload = async () => {
    setRefreshing(true);
    try {
      await reloadCourses();
      setC(await fetchCareer());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Career growth could not be loaded.');
    } finally {
      setRefreshing(false);
    }
  };

  const items = useMemo(() => state?.items ?? {}, [state]);
  const savedIds = useMemo(() => {
    try {
      const v = JSON.parse(items[savedKey(email)] || '[]');
      return Array.isArray(v) ? v.map(Number) : [];
    } catch {
      return [];
    }
  }, [items, email]);
  const savedTest = useMemo<SavedTest | null>(() => {
    try {
      return JSON.parse(items[resultKey(email)] || 'null');
    } catch {
      return null;
    }
  }, [items, email]);

  const saveItem = async (key: string, value: unknown) => {
    await api.old('/api/storage', { method: 'POST', body: { user: user?.id, items: { [key]: JSON.stringify(value) } } });
    await reloadCourses();
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Career growth" />
      {!c ? (
        <PageState loading={!error} error={error} onRetry={reload} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 140 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={palette.blue} />}
        >
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'mine', label: 'My career' },
              { value: 'missions', label: 'Missions' },
              { value: 'explore', label: 'Explore' },
              { value: 'test', label: 'Test' },
            ]}
          />
          <Animated.View key={tab} entering={FadeIn.duration(220)} style={{ marginTop: 16 }}>
            {tab === 'mine' ? <Mine c={c} onTab={setTab} /> : null}
            {tab === 'missions' ? <Missions c={c} onDone={(t, bad) => { toast.show(t, bad); reload(); }} onTab={setTab} /> : null}
            {tab === 'explore' ? (
              <Explore
                saved={savedIds}
                onSave={async (id) => {
                  const next = savedIds.includes(id) ? savedIds.filter((x) => x !== id) : [...savedIds, id];
                  try {
                    await saveItem(savedKey(email), next);
                    toast.show(savedIds.includes(id) ? 'Removed from saved' : 'Saved');
                  } catch {
                    toast.show('That could not be saved.', true);
                  }
                }}
              />
            ) : null}
            {tab === 'test' ? (
              <InterestTest
                saved={savedTest}
                onFinish={async (r) => {
                  try {
                    await saveItem(resultKey(email), r);
                    await api.old('/api/career/test-done', { method: 'POST' });
                    toast.show('Test saved');
                    setC(await fetchCareer());
                  } catch {
                    toast.show('Your result could not be saved.', true);
                  }
                }}
              />
            ) : null}
          </Animated.View>
        </ScrollView>
      )}
      {toast.element}
    </View>
  );
}

// ---------------------------------------------------------------- my career

function Mine({ c, onTab }: { c: CareerState; onTab: (t: Tab) => void }) {
  const career = c.career;
  const feat = c.featured;
  return (
    <View style={{ gap: 14 }}>
      {career ? (
        <View style={[styles.hero, { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }]} testID="career-hero">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <ProgressRing value={c.readiness ?? 0} size={86} stroke={8} color={career.color} label={`${c.readiness ?? 0}%`} />
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>My dream career</Text>
              <Text style={styles.heroTitle}>{career.name}</Text>
              <Text style={styles.small}>{career.area_label} · {career.training} ({career.years})</Text>
            </View>
          </View>
          <Text style={[styles.small, { marginTop: 12 }]}>
            Readiness: how close your Eschool subjects and missions bring you. {c.same && c.same.of > 1 ? `You’re #${c.same.rank} of ${c.same.of} learners who want this.` : ''}
          </Text>
          <Text style={[styles.fact]}>{career.fact}</Text>
        </View>
      ) : (
        <View style={styles.card}>
          <Icon name="briefcase" size={28} color={palette.blue} />
          <Text style={[styles.h3, { marginTop: 10 }]}>What do you want to be?</Text>
          <Text style={[styles.small, { marginTop: 4 }]}>Choose your dream career and Eschool shows the subjects you need, how ready you are, and missions for it.</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <Btn label="Choose my career" onPress={() => router.push('/settings/career')} />
            <Btn label="Take the interest test" soft onPress={() => onTab('test')} />
          </View>
        </View>
      )}

      {career && c.path ? (
        <View style={styles.card}>
          <Text style={styles.h3}>Your path</Text>
          {c.path.map((p, i) => (
            <View key={i} style={styles.pathRow}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.pathDot, i === 0 && { backgroundColor: career.color, borderColor: career.color }]} />
                {i < c.path!.length - 1 ? <View style={styles.pathLine} /> : null}
              </View>
              <View style={{ flex: 1, paddingBottom: 14 }}>
                <Text style={styles.pathTitle}>{p.title}</Text>
                <Text style={styles.small}>{p.sub}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {career && c.subjects?.length ? (
        <View style={styles.card}>
          <Text style={styles.h3}>Subjects you need</Text>
          {c.subjects.map((s) => (
            <View key={s.id} style={styles.subject}>
              <View style={{ flex: 1 }}>
                <Text style={styles.subjectName}>{s.name}</Text>
                <Text style={styles.small}>
                  Aim {s.need_letter} ({s.target}%)
                  {s.status === 'graded' ? ` · you have ${s.letter} (${s.score}%) · ${s.done_pct}% done` : s.status === 'no_course' ? ' · not an Eschool course yet' : s.status === 'few' ? ' · started, no grade yet' : ' · not started'}
                </Text>
                {s.course ? (
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${s.done_pct}%`, backgroundColor: (s.score ?? 0) >= s.target ? palette.teal : career.color }]} />
                  </View>
                ) : null}
              </View>
              {s.letter ? <Text style={[styles.letter, { color: (s.score ?? 0) >= s.target ? palette.teal : palette.amber }]}>{s.letter}</Text> : null}
            </View>
          ))}
          {c.boost ? (
            <View style={styles.boost}>
              <Icon name="bulb" size={16} color="#8A5A0B" />
              <Text style={styles.boostText}>
                Focus next: {c.boost.name}. {c.boost.why === 'score' ? `Raise your grade to ${c.boost.need_letter}.` : c.boost.why === 'finish' ? 'Finish the course.' : 'Start the course.'}
              </Text>
              <Pressable onPress={() => router.navigate('/courses')} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.link}>Courses</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {career && c.checklist ? (
        <View style={styles.card}>
          <Text style={styles.h3}>Steps · {c.steps_done} of {c.checklist.length}</Text>
          {c.checklist.map((s) => (
            <Pressable
              key={s.key}
              disabled={s.done || !s.go && s.key !== 'missions'}
              onPress={() => (s.go === 'test' ? onTab('test') : s.go === 'courses' ? router.navigate('/courses') : onTab('missions'))}
              accessibilityRole="button"
              style={styles.step}
            >
              <Icon name={s.done ? 'checkCircle' : 'xCircle'} size={18} color={s.done ? palette.teal : palette.inkFaint} />
              <Text style={[styles.stepText, s.done && { color: palette.inkMuted }]}>{s.text}{s.of ? ` (${s.count}/${s.of})` : ''}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {career && c.badge ? (
        <View style={styles.card}>
          <Text style={styles.h3}>{c.badge.name} badge</Text>
          <Text style={[styles.small, { marginBottom: 10 }]}>Level {c.badge.level} of {c.badge.levels.length} · perfect mission weeks: {c.badge.perfect_weeks}</Text>
          {c.badge.levels.map((lv) => (
            <View key={lv.level} style={[styles.level, lv.earned && { backgroundColor: tint(c.badge!.color, 0.1) }]}>
              <View style={[styles.levelIcon, { backgroundColor: lv.earned ? c.badge!.color : palette.paper }]}>
                <Icon name={fromFa(c.badge!.icon)} size={16} color={lv.earned ? '#fff' : palette.inkFaint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.subjectName}>{lv.title}</Text>
                <Text style={styles.small}>{lv.earned ? 'Earned' : lv.reqs.map((r) => `${r.label} ${r.have}${r.unit ?? ''}/${r.need}${r.unit ?? ''}`).join(' · ')}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {career && c.compare && c.compare.learners > 1 ? (
        <View style={styles.card}>
          <Text style={styles.h3}>You and other learners</Text>
          <Text style={styles.small}>
            {c.compare.learners} learners want to be a {career.name.toLowerCase()}. Average readiness {c.compare.avg}%, top {c.compare.top}%.
            {c.compare.to_next ? ` ${c.compare.to_next}% more passes the next learner.` : ''}
          </Text>
          <View style={styles.dist}>
            {c.compare.dist.map((n, i) => {
              const max = Math.max(1, ...c.compare!.dist);
              return (
                <View key={i} style={styles.distCol}>
                  <View style={[styles.distBar, { height: `${Math.max(n ? 8 : 0, (n / max) * 100)}%`, backgroundColor: i === c.compare!.my_bucket ? career.color: fgc('#D6DCE8') }]} />
                </View>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.small}>0%</Text>
            <Text style={styles.small}>readiness</Text>
            <Text style={styles.small}>100%</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.kicker}>Career of the week</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
          <View style={[styles.levelIcon, { backgroundColor: tint(feat.career.color, 0.14), width: 44, height: 44, borderRadius: 14 }]}>
            <Icon name={fromFa(feat.career.icon)} size={20} color={feat.career.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{feat.career.name}</Text>
            <Text style={styles.small}>{feat.career.area_label} · {feat.career.training} ({feat.career.years})</Text>
          </View>
        </View>
        <Text style={[styles.fact, { marginTop: 10 }]}>{feat.career.fact}</Text>
        <Text style={styles.small}>
          Subjects: {feat.career.subjects.map((s) => s.name).join(', ')}.{feat.shared.length ? ` You share ${feat.shared.length} of ${feat.mine_of} with your career.` : ''} Next week: {feat.next.name}.
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- missions

function Missions({ c, onDone, onTab }: { c: CareerState; onDone: (msg: string, bad?: boolean) => void; onTab: (t: Tab) => void }) {
  const { api } = useSession();
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Record<string, { correct: boolean; right: number; why: string; ep: number }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  if (!c.career || !c.missions) {
    return (
      <View style={styles.card}>
        <Text style={styles.h3}>Missions need a dream career</Text>
        <Text style={[styles.small, { marginTop: 4 }]}>Each week you get short missions for your career area, worth {c.ep.career_mission} EP each.</Text>
        <View style={{ marginTop: 12 }}>
          <Btn label="Choose my career" onPress={() => router.push('/settings/career')} />
        </View>
      </View>
    );
  }
  const send = async (m: Mission) => {
    const ans = picked[m.id];
    if (ans === undefined) return;
    setBusy(m.id);
    try {
      const r = await api.old<{ correct: boolean; right: number; why: string; ep: number; badge: boolean }>('/api/career/mission', { method: 'POST', body: { id: m.id, answer: ans } });
      tap(r.correct ? 'success' : 'error');
      setResult({ ...result, [m.id]: r });
      onDone(r.correct ? (r.ep ? `Right! +${r.ep} EP` : 'Right!') : 'Not quite. See why below.', !r.correct);
    } catch (e) {
      onDone(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <ProgressRing value={Math.round(((c.week_done ?? 0) / Math.max(1, c.missions.length)) * 100)} size={56} stroke={6} label={`${c.week_done}/${c.missions.length}`} color={c.career.color} />
        <View style={{ flex: 1 }}>
          <Text style={styles.h3}>This week’s missions</Text>
          <Text style={styles.small}>{fmtDay(c.week)} – {fmtDay(c.week_ends)} · {c.ep.career_mission} EP for each right answer, +{c.ep.career_badge} EP for finishing them all.</Text>
        </View>
      </View>
      {c.missions.map((m, i) => {
        const r = result[m.id];
        const done = m.state === 'right' || m.state === 'wrong' || !!r;
        const right = r ? r.right : m.right;
        const mine = r ? picked[m.id] : m.answer;
        const correct = r ? r.correct : m.state === 'right';
        return (
          <Animated.View key={m.id} entering={FadeInRight.delay(i * 50).springify().dampingRatio(1)} style={[styles.card, m.state === 'locked' && !r && { opacity: 0.6 }]} testID="mission">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[styles.levelIcon, { backgroundColor: tint(c.career!.color, 0.14) }]}>
                <Icon name={m.state === 'locked' && !r ? 'lock' : fromFa(m.icon)} size={16} color={c.career!.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.subjectName}>{m.title}</Text>
                <Text style={styles.small}>{m.subject_name}{done ? (correct ? ' · right' : ' · not right') : ''}</Text>
              </View>
              {done ? <Icon name={correct ? 'checkCircle' : 'xCircle'} size={20} color={correct ? palette.teal : palette.danger} /> : null}
            </View>
            {m.state === 'locked' && !r ? (
              <Text style={[styles.small, { marginTop: 8 }]}>Opens after the mission before it.</Text>
            ) : (
              <>
                <Text style={[type.body, { fontSize: 15, marginTop: 10 }]}>{m.text}</Text>
                <View style={{ gap: 8, marginTop: 10 }}>
                  {m.options.map((o, k) => {
                    const isRight = done && k === right;
                    const isMine = k === (done ? mine : picked[m.id]);
                    return (
                      <Pressable
                        key={k}
                        disabled={done}
                        onPress={() => {
                          tap('select');
                          setPicked({ ...picked, [m.id]: k });
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isMine, disabled: done }}
                        style={[
                          styles.option,
                          isMine && !done && { borderColor: palette.blue, backgroundColor: palette.blueSoft },
                          isRight && { borderColor: palette.teal, backgroundColor: palette.mint },
                          done && isMine && !isRight && { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
                        ]}
                      >
                        <Text style={styles.optionText}>{o}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {done ? (
                  <Text style={[styles.small, { marginTop: 10, color: palette.inkSoft }]}>{r ? r.why : m.why}</Text>
                ) : (
                  <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
                    <Btn label={busy === m.id ? 'Checking…' : 'Check my answer'} disabled={picked[m.id] === undefined || busy === m.id} onPress={() => send(m)} />
                  </View>
                )}
              </>
            )}
          </Animated.View>
        );
      })}
      {!c.test_done ? (
        <Pressable onPress={() => onTab('test')} accessibilityRole="button" style={styles.boost}>
          <Icon name="bulb" size={16} color="#8A5A0B" />
          <Text style={styles.boostText}>Not sure about your career? Take the interest test.</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- explore

function Explore({ saved, onSave }: { saved: number[]; onSave: (id: number) => void }) {
  const [q, setQ] = useState('');
  const [field, setField] = useState<string>('all');
  const [open, setOpen] = useState<ExploreCareer | null>(null);
  const list = EXPLORE.filter((c) => (field === 'all' || (field === 'saved' ? saved.includes(c.id) : c.category === field)) && (!q || `${c.title} ${c.description} ${c.skills.join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <View>
      <View style={styles.search}>
        <Icon name="search" size={18} color={palette.inkMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search careers or skills" placeholderTextColor={palette.inkFaint} accessibilityLabel="Search careers or skills" style={styles.searchInput} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, marginTop: 12 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {[['all', 'All'], ['saved', `Saved${saved.length ? ` · ${saved.length}` : ''}`], ...Object.entries(FIELDS).map(([k, v]) => [k, v.label])].map(([k, label]) => (
          <Pressable key={k} onPress={() => setField(k)} accessibilityRole="button" accessibilityState={{ selected: field === k }} style={[styles.chip, field === k && styles.chipOn]}>
            <Text style={[styles.chipText, field === k && { color: fgc('#fff') }]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ gap: 10, marginTop: 14 }}>
        {list.length ? (
          list.map((c) => (
            <View key={c.id} style={[styles.card, styles.exploreRow]}>
              <Pressable testID="explore-career" onPress={() => setOpen(c)} accessibilityRole="button" accessibilityLabel={c.title} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]}>
                <View style={[styles.levelIcon, { width: 44, height: 44, borderRadius: 14, backgroundColor: palette.blueSoft }]}>
                  <Icon name={fromFa(c.icon)} size={20} color={palette.blue} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.subjectName}>{c.title}</Text>
                  <Text style={styles.small} numberOfLines={2}>{c.description}</Text>
                  <Text style={[styles.small, { marginTop: 4, color: palette.inkSoft }]}>{FIELDS[c.category]?.label} · {c.demand} demand · +{c.growth} growth</Text>
                </View>
              </Pressable>
              <Pressable onPress={() => onSave(c.id)} accessibilityRole="button" accessibilityLabel={saved.includes(c.id) ? `Remove ${c.title} from saved` : `Save ${c.title}`} hitSlop={8}>
                <Icon name="star" size={20} color={saved.includes(c.id) ? '#E0A030' : palette.inkFaint} />
              </Pressable>
            </View>
          ))
        ) : (
          <Text style={[styles.small, { textAlign: 'center', padding: 20 }]}>{field === 'saved' ? 'Tap the star on a career to save it here.' : 'No career matches that.'}</Text>
        )}
      </View>
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.title}>
        {open ? (
          <ScrollView style={{ maxHeight: 560 }} showsVerticalScrollIndicator={false}>
            <Text style={[type.body, { fontSize: 15 }]}>{open.description}</Text>
            <View style={styles.facts}>
              <Fact label="Pay (US)" value={open.salary} />
              <Fact label="Growth" value={open.growth} />
              <Fact label="Demand" value={open.demand} />
            </View>
            <Text style={styles.h4}>Skills</Text>
            <View style={styles.chips}>{open.skills.map((s) => <View key={s} style={styles.tag}><Text style={styles.tagText}>{s}</Text></View>)}</View>
            <Text style={styles.h4}>Training</Text>
            {open.education.map((e) => <Text key={e} style={styles.li}>• {e}</Text>)}
            {open.about.map((b, i) =>
              b.t === 'chips' ? (
                <View key={i} style={styles.chips}>{b.items.map((s) => <View key={s} style={styles.tag}><Text style={styles.tagText}>{s}</Text></View>)}</View>
              ) : b.t === 'h' ? (
                <Text key={i} style={styles.h4}>{b.text}</Text>
              ) : b.t === 'li' ? (
                <Text key={i} style={styles.li}>• {b.text}</Text>
              ) : (
                <Text key={i} style={[type.body, { fontSize: 14.5, marginTop: 6 }]}>{b.text}</Text>
              ),
            )}
            <View style={{ height: 12 }} />
          </ScrollView>
        ) : null}
      </Sheet>
    </View>
  );
}

// ---------------------------------------------------------------- the interest test

function InterestTest({ saved, onFinish }: { saved: SavedTest | null; onFinish: (r: SavedTest) => void }) {
  const [answers, setAnswers] = useState<(number | null)[] | null>(null);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1); // which way the questions slide: forward from the right, back from the left
  if (!answers) {
    const res = saved?.scores ? Object.entries(saved.scores).sort((a, b) => b[1] - a[1]) : null;
    const total = res ? res.reduce((t, [, n]) => t + n, 0) : 0;
    return (
      <View style={{ gap: 12 }}>
        {res ? (
          <View style={styles.card} testID="test-result">
            <Text style={styles.kicker}>Your last result · {new Date(saved!.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
            <Text style={[styles.h3, { marginTop: 6 }]}>{FIELDS[saved!.topField]?.label ?? saved!.topField} interests you most</Text>
            {res.map(([k, n]) => (
              <View key={k} style={{ marginTop: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.subjectName}>{FIELDS[k]?.label ?? k}</Text>
                  <Text style={styles.small}>{Math.round((n / total) * 100)}%</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${(n / total) * 100}%`, backgroundColor: palette.blue }]} />
                </View>
              </View>
            ))}
            {saved!.careerId ? (
              <Text style={[styles.small, { marginTop: 12 }]}>A career to look at: {EXPLORE.find((c) => c.id === saved!.careerId)?.title}.</Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.card}>
          <Icon name="bulb" size={28} color={palette.blue} />
          <Text style={[styles.h3, { marginTop: 10 }]}>Career interest test</Text>
          <Text style={[styles.small, { marginTop: 4 }]}>
            {QUESTIONS.length} quick questions about what you enjoy, how you like to work and what matters to you. There are no right or wrong answers. It shows what interests you, not what you can do: use it as a starting point.
          </Text>
          <View style={{ marginTop: 14, alignItems: 'flex-start' }}>
            <Btn label={res ? 'Take it again' : 'Start the test'} onPress={() => { setAnswers(QUESTIONS.map(() => null)); setIndex(0); }} />
          </View>
        </View>
      </View>
    );
  }
  const q = QUESTIONS[index];
  const chosen = answers[index];
  const done = answers.filter((a) => a != null).length;
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={styles.small}>Question {index + 1} of {QUESTIONS.length}</Text>
        <Text style={styles.small}>{done} answered</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(done / QUESTIONS.length) * 100}%`, backgroundColor: palette.blue }]} />
      </View>
      <Animated.View key={index} entering={(dir === 1 ? FadeInRight : FadeInLeft).springify().dampingRatio(1)}>
        <Text style={[styles.h3, { marginTop: 14 }]} accessibilityRole="header">{q.text}</Text>
        <View style={{ gap: 8, marginTop: 12 }}>
          {q.options.map((o, k) => (
            <Pressable
              key={k}
              testID="test-option"
              onPress={() => {
                tap('select');
                const next = [...answers];
                next[index] = k;
                setAnswers(next);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen === k }}
              style={[styles.option, chosen === k && { borderColor: palette.blue, backgroundColor: palette.blueSoft }]}
            >
              <Text style={styles.optionText}>{o.text}</Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
        <Btn label="Back" soft disabled={index === 0} onPress={() => { setDir(-1); setIndex(index - 1); }} />
        {index < QUESTIONS.length - 1 ? (
          <Btn label="Next" disabled={chosen == null} onPress={() => { setDir(1); setIndex(index + 1); }} />
        ) : (
          <Btn
            label="See my results"
            disabled={chosen == null}
            onPress={() => {
              const r = testResult(answers);
              if (!r) return;
              onFinish({ scores: r.scores, topField: r.topField, field: r.field, careerId: r.matches[0]?.id ?? null, date: new Date().toISOString() });
              setAnswers(null);
            }}
          />
        )}
      </View>
    </View>
  );
}

function Btn({ label, onPress, soft, disabled }: { label: string; onPress: () => void; soft?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.btn, soft && { backgroundColor: palette.blueSoft }, disabled && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}
    >
      <Text style={[styles.btnText, soft && { color: palette.blueInk }]}>{label}</Text>
    </Pressable>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact2}>
      <Text style={styles.fact2Value} numberOfLines={2}>{value}</Text>
      <Text style={styles.small}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, lineHeight: 17 },
  kicker: { ...type.overline },
  hero: { padding: 18, borderRadius: 24 },
  heroTitle: { fontFamily: font.display, fontSize: 24, color: palette.ink, marginTop: 2 },
  fact: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft, marginTop: 8 },
  card: { padding: 16, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  h3: { fontFamily: font.textBold, fontSize: 16.5, color: palette.ink },
  h4: { fontFamily: font.textBold, fontSize: 15, color: palette.ink, marginTop: 16, marginBottom: 4 },
  li: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 3 },
  pathRow: { flexDirection: 'row', gap: 12, marginTop: 10 },
  pathDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: palette.lineStrong, backgroundColor: palette.surface },
  pathLine: { width: 2, flex: 1, backgroundColor: palette.line, marginTop: 2 },
  pathTitle: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  subject: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  subjectName: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  letter: { fontFamily: font.textHeavy, fontSize: 20 },
  track: { height: 7, borderRadius: 4, backgroundColor: palette.paper, overflow: 'hidden', marginTop: 6 },
  fill: { height: 7, borderRadius: 4 },
  boost: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, backgroundColor: palette.butter, marginTop: 14 },
  boostText: { flex: 1, fontFamily: font.textSemi, fontSize: 13.5, lineHeight: 19, color: '#7A4E0A' },
  link: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  stepText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, lineHeight: 19, color: palette.ink },
  level: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, marginTop: 6 },
  levelIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dist: { flexDirection: 'row', gap: 4, height: 70, alignItems: 'flex-end', marginTop: 12, marginBottom: 6 },
  distCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  distBar: { width: '100%', borderRadius: 4 },
  option: { padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.surface },
  optionText: { fontFamily: font.textSemi, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 48, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, outlineWidth: 0 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong, justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  chipText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  exploreRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  facts: { flexDirection: 'row', gap: 8, marginTop: 14 },
  fact2: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: palette.paper },
  fact2Value: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: palette.blueSoft },
  tagText: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.blueInk },
  btn: { paddingHorizontal: 16, height: 42, borderRadius: radii.pill, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: font.textBold, fontSize: 14, color: '#fff' },
});
