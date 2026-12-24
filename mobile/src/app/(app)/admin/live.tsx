import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Chips, Empty, Kpi, KpiGrid, Loading, Problem, Row, SearchBox, Tag, s as a } from '@/components/admin/parts';
import { SettingsPage } from '@/components/settings/kit';
import { bytes, dayTime, num, subjectName, useAdmin } from '@/lib/admin';

type Flag = [string, string, 'bad' | 'warn' | string];
type LiveClass = {
  id: number; kind: 'class'; title: string; subject: string; grade: string; teacher: string; teacher_id: number; start: string; minutes: number;
  state: 'scheduled' | 'live' | 'ended' | string; went_live_at: string | null; ended_at: string | null; actual: number | null; joined: number; peak: number;
  chat: number; rating: number | null; rating_n: number; recording: { id: number; bytes: number } | null; flags: Flag[]; review: string; audience: string;
};
type Lesson = {
  id: number; kind: 'lesson'; subject: string; topic: string; teacher: string; teacher_id: number; learner: string; learner_id: number; parent: string; parent_id: number;
  starts_at: string; minutes: number; status: string; outcome: string; outcome_text: string; together_minutes: number; flags: Flag[]; mode: string; parent_rating: number | null;
};
type Overview = {
  days: number; keep_days: number; recording_on: boolean; classes: LiveClass[]; lessons: Lesson[]; review_ids: { class: number[]; lesson: number[] };
  kpis: { live_now: number; viewers_now: number; held: number; upcoming: number; upcoming_today: number; minutes_taught: number; minutes_planned: number; avg_learners: number; attendance: number | null; recorded: number; rec_files: number; rec_bytes: number; review: number; lessons: number; lessons_taught: number };
};
type TabKey = 'live' | 'scheduled' | 'ended' | 'review' | 'lessons' | 'all';

/**
 * Live classes and lessons (the old /admin-live): every live class and paid lesson, who taught, who attended and for
 * how long, the class recording, and a full report to settle complaints. 7, 30 or 90 days; live now, coming up,
 * finished, needing review, paid lessons, or all; search by class, teacher, learner or parent.
 */
export default function AdminLive() {
  const [days, setDays] = useState('30');
  const [tab, setTab] = useState<TabKey>('ended');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim().toLowerCase()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data: d, error, load, refresh, refreshing } = useAdmin<Overview>(`/api/admin/live/overview?days=${days}`);
  const [chose, setChose] = useState(false);
  // open on "Live now" when a class is live, and on "Needs review" when something needs it, as the old page did
  if (d && !chose) {
    setChose(true);
    if (d.kpis.live_now) setTab('live');
    else if (d.kpis.review) setTab('review');
  }
  const k = d?.kpis;
  const match = (x: { title?: string; subject: string; teacher: string; learner?: string; parent?: string }) =>
    !query || [x.title, x.subject, x.teacher, x.learner, x.parent].filter(Boolean).some((v) => String(v).toLowerCase().includes(query));
  const classes = (d?.classes ?? []).filter(match);
  const lessons = (d?.lessons ?? []).filter(match);
  const reviewC = new Set(d?.review_ids.class ?? []);
  const reviewL = new Set(d?.review_ids.lesson ?? []);
  const shown: (LiveClass | Lesson)[] =
    tab === 'lessons' ? lessons
      : tab === 'review' ? [...classes.filter((c) => reviewC.has(c.id)), ...lessons.filter((l) => reviewL.has(l.id))]
        : tab === 'all' ? classes
          : classes.filter((c) => c.state === tab);
  const count = (t: TabKey) =>
    t === 'lessons' ? lessons.length : t === 'review' ? (d?.review_ids.class.length ?? 0) + (d?.review_ids.lesson.length ?? 0) : t === 'all' ? classes.length : classes.filter((c) => c.state === t).length;

  return (
    <SettingsPage title="Live classes" refreshing={refreshing} onRefresh={refresh}>
      <Chips testPrefix="ldays" value={days} onChange={setDays} items={[{ key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '90', label: '90 days' }]} />
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {k ? (
        <View style={{ marginTop: 12 }}>
          <KpiGrid>
            <Kpi label="Live now" value={num(k.live_now)} sub={`${num(k.viewers_now)} watching right now`} tone={k.live_now ? 'green' : undefined} onPress={() => setTab('live')} selected={tab === 'live'} />
            <Kpi label="Classes held" value={num(k.held)} sub={`${num(k.upcoming_today)} coming up today · ${num(k.upcoming)} planned`} onPress={() => setTab('ended')} selected={tab === 'ended'} />
            <Kpi label="Time taught" value={`${num(k.minutes_taught)} min`} sub={k.minutes_planned ? `${Math.round((k.minutes_taught / k.minutes_planned) * 100)}% of the ${Math.round(k.minutes_planned / 60)} h ${k.minutes_planned % 60} min planned` : 'no finished classes'} />
            <Kpi label="Learners per class" value={String(k.avg_learners)} sub="on average in finished classes" />
            <Kpi label="Recorded" value={`${num(k.recorded)} / ${num(k.held)}`} sub={`${bytes(k.rec_bytes)} · kept ${d?.keep_days} days`} />
            <Kpi label="Needs review" value={num(k.review)} sub="classes and lessons with a problem" tone={k.review ? 'red' : undefined} onPress={() => setTab('review')} selected={tab === 'review'} />
          </KpiGrid>
        </View>
      ) : null}
      {d ? (
        <View style={{ gap: 12, marginTop: 14 }}>
          <Chips
            testPrefix="ltab"
            value={tab}
            onChange={setTab}
            items={[
              { key: 'live', label: 'Live now', n: count('live') },
              { key: 'scheduled', label: 'Coming up', n: count('scheduled') },
              { key: 'ended', label: 'Finished', n: count('ended') },
              { key: 'review', label: 'Needs review', n: count('review'), red: true },
              { key: 'lessons', label: 'Paid lessons', n: count('lessons') },
              { key: 'all', label: 'All classes', n: count('all') },
            ]}
          />
          <SearchBox value={q} onChange={setQ} placeholder="Class, teacher, learner or parent" />
          <View style={a.card}>
            {shown.length ? (
              shown.map((x, i) =>
                x.kind === 'lesson' ? (
                  <Row
                    key={`l${x.id}`}
                    first={i === 0}
                    testID={`lesson-${x.id}`}
                    icon="calendar"
                    iconBg="#E3F6EE"
                    title={`${x.subject}${x.topic ? ` · ${x.topic}` : ''}`}
                    meta={`${x.teacher} with ${x.learner} · ${dayTime(x.starts_at)} · ${x.together_minutes}/${x.minutes} min together`}
                    below={
                      <>
                        <Tag label={x.outcome_text} tone={x.outcome === 'taught' ? 'green' : x.outcome === 'scheduled' ? 'blue' : 'amber'} />
                        {x.flags.map((f) => <Tag key={f[0]} label={f[1]} tone={f[2] === 'bad' ? 'red' : 'amber'} />)}
                      </>
                    }
                    onPress={() => router.push(`/admin/report/${x.id}?kind=lesson` as never)}
                  />
                ) : (
                  <Row
                    key={`c${x.id}`}
                    first={i === 0}
                    testID={`class-${x.id}`}
                    icon="video"
                    iconBg={x.state === 'live' ? '#E3F6EE' : '#E6F3FF'}
                    title={x.title}
                    meta={`${x.teacher} · ${subjectName(x.subject)} · ${x.grade} · ${dayTime(x.start)} · ${x.actual === null ? '–' : x.actual}/${x.minutes} min · ${x.joined} attended`}
                    below={
                      <>
                        {x.state === 'live' ? <Tag label="Live" tone="green" /> : x.state === 'scheduled' ? <Tag label="Coming up" tone="blue" /> : <Tag label="Finished" />}
                        {x.recording ? <Tag label={`Recorded · ${bytes(x.recording.bytes)}`} tone="lilac" /> : null}
                        {x.flags.map((f) => <Tag key={f[0]} label={f[1]} tone={f[2] === 'bad' ? 'red' : 'amber'} />)}
                      </>
                    }
                    onPress={() => router.push(`/admin/report/${x.id}?kind=class` as never)}
                  />
                ),
              )
            ) : (
              <Empty icon="video" text="No classes here in this period." />
            )}
          </View>
          {d.recording_on ? (
            <Text style={a.muted}>Recordings can be watched only after a class ends. They show only what the teacher shows and says. Learners’ cameras and voices are never recorded. Only admins can watch recordings, and they are deleted after {d.keep_days} days. Every time a recording is opened it is written to the activity log.</Text>
          ) : null}
        </View>
      ) : null}
    </SettingsPage>
  );
}
