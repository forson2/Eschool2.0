import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AskSheet, Empty, Head, Kpi, KpiGrid, Loading, Problem, Row, Tag, s as a, type Ask } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { SettingsPage, useToast } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { ROLE_WORD, bytes, day, dayTime, errText, kes, plural, subjectName, useAdmin, useAdminSend } from '@/lib/admin';
import { openFile } from '@/lib/messages';
import { useSession } from '@/lib/session';

type Flag = [string, string, string];
type Rec = { id: number; bytes: number; seconds: number; started: string; ended: string; status: string; mime: string; url: string; delete_on: string };
type Person = { id: number; name: string; role: string; device: string; minutes: number; segments: { from: string; to: string | null; open: boolean }[] };
type ClassReport = {
  class: { id: number; title: string; subject: string; grade: string; teacher: string; teacher_id: number; start: string; minutes: number; state: string; went_live_at: string | null; ended_at: string | null; peak: number; audience: string; description: string; flags: Flag[] };
  finding: { level: string; text: string }; people: Person[]; absent: { id: number; name: string }[]; removed: { name: string; at: string }[];
  chat: { at: string; who: string; text: string; teacher: boolean; deleted: boolean }[]; events: { at: string; who: string; text: string; detail: string; kind: string }[];
  ratings: { at: string; who: string; stars: number; comment: string }[]; recordings: Rec[]; review: { status: string; note: string; by?: string; at?: string } | null;
  teacher_month: { classes: number; flagged: number }; keep_days: number;
};
type LessonReport = {
  lesson: {
    id: number; subject: string; topic: string; teacher: string; teacher_id: number; learner: string; learner_id: number; parent: string; parent_id: number; starts_at: string; minutes: number;
    mode: string; status: string; outcome: string; outcome_text: string; together_minutes: number; teacher_notes: string; homework: string; parent_report: string; parent_rating: number | null;
    parent_comment: string | null; evidence: string; decision_note: string; decided_at: string | null; flags: Flag[]; child_attended: boolean | null;
  };
  finding: { level: string; text: string }; calls: { at: string; minutes: number; who?: string }[]; recordings: Rec[];
  payment: { currency: string; paid: number; rate: number; sessions: number; plan_status: string } | null; teacher_month: { lessons: number; flagged: number };
};

const LEVEL = { bad: [palette.dangerSoft, palette.danger], warn: [palette.butter, '#9A6514'], ok: [palette.mint, '#17806B'], info: [palette.blueSoft, palette.blueDeep] } as const;

/**
 * The full report for one live class or paid lesson (the old /admin-live report), to settle complaints: what the
 * system found, who was there and for how long, what happened, the chat, ratings, the recording; and the admin's
 * decision (fine, warn the teacher, or resolved; end or remove a class; for a lesson, taught or not taught).
 */
export default function Report() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind?: string }>();
  const lesson = kind === 'lesson';
  const { data, error, load, refresh, refreshing } = useAdmin<ClassReport & LessonReport>(lesson ? `/api/admin/lessons/${id}/report` : `/api/admin/live/${id}/report`);
  const { freshToken } = useSession();
  const send = useAdminSend();
  const toast = useToast();
  const [ask, setAsk] = useState<Ask | null>(null);
  const finding = data?.finding;
  const lv = LEVEL[(finding?.level ?? 'info') as keyof typeof LEVEL] ?? LEVEL.info;

  const watch = async (r: Rec) => {
    try {
      await openFile(await freshToken(), { name: `recording-${r.id}.${r.mime?.includes('mp4') ? 'mp4' : 'webm'}`, url: r.url, mime: r.mime, size: r.bytes, size_text: bytes(r.bytes), ext: 'webm' });
    } catch (e) {
      toast.show(errText(e, 'open the recording'), true);
    }
  };

  return (
    <SettingsPage title={lesson ? 'Lesson report' : 'Class report'} refreshing={refreshing} onRefresh={refresh}>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!data && !error ? <Loading /> : null}
      {finding ? (
        <View style={[st.finding, { backgroundColor: lv[0] }]} accessibilityRole="summary">
          <Icon name={finding.level === 'ok' ? 'checkCircle' : 'alert'} size={18} color={lv[1]} />
          <Text style={[st.findingText, { color: lv[1] }]}>{finding.text}</Text>
        </View>
      ) : null}

      {data && !lesson && data.class ? <ClassPart d={data} watch={watch} setAsk={setAsk} send={send} done={async (t) => { toast.show(t); await load(); }} /> : null}
      {data && lesson && data.lesson ? <LessonPart d={data} watch={watch} setAsk={setAsk} send={send} done={async (t) => { toast.show(t); await load(); }} /> : null}
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

type Part<T> = { d: T; watch: (r: Rec) => void; setAsk: (a: Ask) => void; send: ReturnType<typeof useAdminSend>; done: (t: string) => Promise<void> };

function Recordings({ list, watch }: { list: Rec[]; watch: (r: Rec) => void }) {
  return (
    <>
      <Head title="Recording" />
      <View style={a.card}>
        {list.length ? (
          list.map((r, i) => (
            <Row
              key={r.id}
              first={i === 0}
              icon="play"
              iconBg={palette.lilac}
              title={`${Math.floor(r.seconds / 60)} min ${r.seconds % 60} s · ${bytes(r.bytes)}`}
              meta={`${dayTime(r.started)} · deleted on ${day(r.delete_on)}${r.status !== 'done' ? ` · ${r.status}` : ''}`}
              right={<PillButton testID={`watch-${r.id}`} label="Watch" tone="soft" onPress={() => watch(r)} />}
            />
          ))
        ) : (
          <Empty icon="video" text="No recording." />
        )}
      </View>
    </>
  );
}

function ClassPart({ d, watch, setAsk, send, done }: Part<ClassReport>) {
  const c = d.class;
  return (
    <>
      <View style={[a.card, { padding: 16, gap: 8, marginTop: 12 }]}>
        <Text style={st.title}>{c.title}</Text>
        <Text style={a.muted}>{c.teacher} · {subjectName(c.subject)} · {c.grade} · {c.audience}</Text>
        <Text style={a.muted}>Planned {dayTime(c.start)} for {c.minutes} min{c.went_live_at ? ` · went live ${dayTime(c.went_live_at)}` : ''}{c.ended_at ? ` · ended ${dayTime(c.ended_at)}` : ''}</Text>
        {c.description ? <Text style={a.body}>{c.description}</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Tag label={c.state === 'live' ? 'Live now' : c.state === 'scheduled' ? 'Coming up' : 'Finished'} tone={c.state === 'live' ? 'green' : c.state === 'scheduled' ? 'blue' : 'grey'} />
          {c.flags.map((f) => <Tag key={f[0]} label={f[1]} tone={f[2] === 'bad' ? 'red' : 'amber'} />)}
          {d.review ? <Tag label={d.review.status === 'ok' ? 'Reviewed: fine' : d.review.status === 'warned' ? 'Teacher warned' : d.review.status === 'resolved' ? 'Resolved' : 'Open'} tone={d.review.status === 'warned' ? 'red' : 'green'} /> : null}
        </View>
        <Text style={a.muted}>This teacher this month: {plural(d.teacher_month.classes, 'class', 'classes')}, {d.teacher_month.flagged} with a problem.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          {c.state === 'ended' ? (
            <PillButton
              testID="review-class"
              label="Decide"
              onPress={() =>
                setAsk({
                  title: 'Your decision',
                  message: 'The class keeps your decision and note. A warning is counted on the teacher’s record.',
                  fields: [
                    { key: 'status', kind: 'choice', label: 'Decision', value: d.review?.status && d.review.status !== 'open' ? d.review.status : 'ok', options: [{ value: 'ok', label: 'It was fine' }, { value: 'warned', label: 'Warn the teacher' }, { value: 'resolved', label: 'Resolved' }] },
                    { key: 'note', kind: 'multiline', label: 'Note (the teacher sees it if you tell them)', value: d.review?.note ?? '', max: 500 },
                    { key: 'tell', kind: 'toggle', label: 'Tell the teacher', value: '1' },
                  ],
                  confirm: 'Save decision',
                  run: async (v) => {
                    await send(`/api/admin/live/${c.id}/review`, { status: v.status, note: v.note?.trim() ?? '', tell_teacher: v.tell === '1' });
                    await done('Decision saved.');
                  },
                })
              }
            />
          ) : null}
          {c.state === 'live' ? (
            <PillButton
              label="End the class now"
              tone="danger"
              onPress={() =>
                setAsk({
                  title: 'End this class now?',
                  message: 'Everyone watching sees that it ended. The teacher is told your reason.',
                  fields: [{ key: 'reason', kind: 'multiline', label: 'Reason (the teacher sees it)', required: true, max: 300 }],
                  confirm: 'End it',
                  danger: true,
                  run: async (v) => {
                    await send(`/api/admin/live/${c.id}`, { action: 'end', reason: v.reason.trim() });
                    await done('The class has ended.');
                  },
                })
              }
            />
          ) : null}
          {c.state === 'scheduled' ? (
            <PillButton
              label="Remove the class"
              tone="danger"
              onPress={() =>
                setAsk({
                  title: 'Remove this class?',
                  message: 'It disappears from the list for learners. The teacher is told your reason.',
                  fields: [{ key: 'reason', kind: 'multiline', label: 'Reason (the teacher sees it)', required: true, max: 300 }],
                  confirm: 'Remove it',
                  danger: true,
                  run: async (v) => {
                    await send(`/api/admin/live/${c.id}`, { reason: v.reason.trim() }, 'DELETE');
                    router.back();
                  },
                })
              }
            />
          ) : null}
          <PillButton label="Message the teacher" tone="quiet" onPress={() => router.push(`/chat/${c.teacher_id}` as never)} />
        </View>
        {d.review?.note ? <Text style={a.muted}>Note: {d.review.note}</Text> : null}
      </View>

      <Head title="Who was there" />
      <KpiGrid>
        <Kpi label="Attended" value={String(d.people.filter((p) => p.role !== 'teacher').length)} sub={`${c.peak} at most at once`} />
        <Kpi label="Invited, didn’t come" value={String(d.absent.length)} sub={d.removed.length ? `${d.removed.length} removed by the teacher` : 'no one removed'} />
      </KpiGrid>
      <View style={[a.card, { marginTop: 10 }]}>
        {d.people.map((p, i) => (
          <Row key={p.id} first={i === 0} avatar={{ name: p.name, id: p.id }} title={p.name} meta={`${ROLE_WORD[p.role] ?? p.role} · ${p.device} · ${p.minutes} min · ${p.segments.length} ${p.segments.length === 1 ? 'visit' : 'visits'}`} />
        ))}
        {!d.people.length ? <Empty icon="users" text="No one joined." /> : null}
      </View>

      <Recordings list={d.recordings} watch={watch} />

      <Head title="What happened" />
      <View style={a.card}>
        {d.events.map((e, i) => (
          <Row key={i} first={i === 0} title={`${e.who ? `${e.who} ` : ''}${e.text}`} meta={[e.detail, dayTime(e.at)].filter(Boolean).join(' · ')} />
        ))}
        {!d.events.length ? <Empty icon="clock" text="Nothing happened yet." /> : null}
      </View>

      <Head title="Chat" />
      <View style={a.card}>
        {d.chat.map((m, i) => (
          <Row key={i} first={i === 0} title={m.deleted ? 'Removed message' : m.text} meta={`${m.who}${m.teacher ? ' (teacher)' : ''} · ${dayTime(m.at)}`} />
        ))}
        {!d.chat.length ? <Empty icon="message" text="No messages." /> : null}
      </View>

      {d.ratings.length ? (
        <>
          <Head title="Ratings" />
          <View style={a.card}>
            {d.ratings.map((r, i) => (
              <Row key={i} first={i === 0} title={`${r.stars} of 5 stars${r.comment ? ` · ${r.comment}` : ''}`} meta={`${r.who} · ${dayTime(r.at)}`} />
            ))}
          </View>
        </>
      ) : null}
    </>
  );
}

function LessonPart({ d, watch, setAsk, send, done }: Part<LessonReport>) {
  const l = d.lesson;
  const decide = (outcome: 'taught' | 'not_taught') =>
    setAsk({
      title: outcome === 'taught' ? 'Count it as taught?' : 'Count it as not taught?',
      message: outcome === 'taught' ? 'The teacher is paid for this lesson.' : 'The lesson is given back to the parent and the teacher isn’t paid for it.',
      fields: [{ key: 'note', kind: 'multiline', label: 'Note (the teacher and parent see it)', max: 300 }],
      confirm: outcome === 'taught' ? 'Count as taught' : 'Count as not taught',
      danger: outcome === 'not_taught',
      run: async (v) => {
        await send(`/api/admin/lessons/${l.id}/decide`, { outcome, note: v.note?.trim() ?? '' });
        await done('Decision saved. The teacher and parent are told.');
      },
    });
  return (
    <>
      <View style={[a.card, { padding: 16, gap: 8, marginTop: 12 }]}>
        <Text style={st.title}>{l.subject}{l.topic ? ` · ${l.topic}` : ''}</Text>
        <Text style={a.muted}>{l.teacher} with {l.learner} · paid by {l.parent}</Text>
        <Text style={a.muted}>{dayTime(l.starts_at)} · {l.minutes} min · {l.mode} · {l.together_minutes} min together</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Tag label={l.outcome_text} tone={l.outcome === 'taught' ? 'green' : l.outcome === 'scheduled' ? 'blue' : 'amber'} />
          {l.flags.map((f) => <Tag key={f[0]} label={f[1]} tone={f[2] === 'bad' ? 'red' : 'amber'} />)}
        </View>
        {d.payment ? <Text style={a.muted}>Paid {kes(d.payment.paid, d.payment.currency)} for {d.payment.sessions} lessons at {kes(d.payment.rate, d.payment.currency)} each.</Text> : null}
        <Text style={a.muted}>This teacher this month: {plural(d.teacher_month.lessons, 'lesson')}, {d.teacher_month.flagged} with a problem.</Text>
        {l.decided_at ? <Text style={a.muted}>Decided {dayTime(l.decided_at)}{l.decision_note ? `: ${l.decision_note}` : ''}</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          <PillButton testID="lesson-taught" label="It was taught" tone="soft" onPress={() => decide('taught')} />
          <PillButton label="Not taught" tone="danger" onPress={() => decide('not_taught')} />
          <PillButton label="Ask the parent" tone="quiet" onPress={() => router.push(`/chat/${l.parent_id}` as never)} />
          <PillButton label="Ask the teacher" tone="quiet" onPress={() => router.push(`/chat/${l.teacher_id}` as never)} />
        </View>
      </View>
      <Head title="What each side said" />
      <View style={a.card}>
        <Row first title="The teacher’s notes" meta={l.teacher_notes || 'Nothing yet.'} />
        <Row title="Homework" meta={l.homework || '–'} />
        <Row title="The parent’s report" meta={[l.parent_report, l.parent_rating ? `${l.parent_rating} of 5 stars` : '', l.parent_comment].filter(Boolean).join(' · ') || 'Nothing yet.'} />
        {l.evidence ? <Row title="Proof sent" meta={l.evidence} /> : null}
      </View>
      <Head title="Calls" />
      <View style={a.card}>
        {d.calls.length ? d.calls.map((c, i) => <Row key={i} first={i === 0} icon="phone" iconBg={palette.sky} title={`${c.minutes} min`} meta={dayTime(c.at)} />) : <Empty icon="phone" text="No calls in Eschool for this lesson." />}
      </View>
      <Recordings list={d.recordings} watch={watch} />
    </>
  );
}

const st = StyleSheet.create({
  finding: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14, borderRadius: 16 },
  findingText: { flex: 1, fontFamily: font.textBold, fontSize: 14.5, lineHeight: 20 },
  title: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink },
});
