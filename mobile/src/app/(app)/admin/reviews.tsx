import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AskSheet, Chips, Empty, Head, Kpi, KpiGrid, Loading, Problem, SearchBox, Tag, s as a, type Ask } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { FormField, SettingsPage, Sheet, useToast } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { ROLE_WORD, ago, errText, num, useAdmin, useAdminSend } from '@/lib/admin';

type Item = {
  kind: 'review' | 'opinion'; id: number; text: string; created_at: string; author: string; author_id: number; author_role: string;
  stars?: number; target?: string; target_id?: number; reply?: string | null; reply_harsh?: string[] | null;
  tag?: string; anonymous?: boolean; likes?: number; report_reasons?: string[];
  harsh: string[] | null; reports: number; hidden: boolean; status: string; new: boolean;
};
type Mod = {
  items: Item[]; total: number; counts: Record<string, number>; reasons: Record<string, string>;
  kpis: { needs: number; new: number; reviews: number; opinions: number; avg: number | null; low: number; reported: number; hidden: number; harsh_7: number; warnings_30: number; repeat: number };
};
type Warnings = {
  warnings: { id: number; name: string; user_id: number; role: string; reason_label: string; note: string; excerpt: string; level: string; removed: boolean; told_parent: boolean; created_at: string; by: string; read: boolean; total: number }[];
  repeat: { name: string; user_id: number; total: number }[]; unread: number;
};
type View_ = 'needs' | 'reviews' | 'opinions';
type Filter = 'all' | 'new' | 'harsh' | 'reported' | 'low' | 'hidden' | 'fine' | 'warned';

/**
 * Reviews & community (the old /admin-reviews): parents' reviews of teachers and learners' community tips, the ones
 * that need a look first (new, reported, harsh words, low stars, hidden). For each: mark it fine, show it again,
 * remove it (or a teacher's reply) with a reason, or warn the writer or the teacher, removing the post and telling a
 * learner's parent if wanted. The warnings sent, and the list of harsh words that flag a post.
 */
export default function Reviews() {
  const [view, setView] = useState<View_>('needs');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [words, setWords] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data: d, error, load, refresh, refreshing, now } = useAdmin<Mod>(`/api/admin/moderation?${new URLSearchParams({ view, filter, sort: 'new', ...(query ? { q: query } : {}) })}`);
  const warn = useAdmin<Warnings>('/api/admin/moderation/warnings');
  const send = useAdminSend();
  const toast = useToast();
  const [ask, setAsk] = useState<Ask | null>(null);
  const k = d?.kpis;
  const done = async (t: string) => {
    toast.show(t);
    await load();
    await warn.load();
  };

  const quick = async (x: Item, action: string, text: string) => {
    try {
      await send(`/api/admin/moderation/${x.kind}/${x.id}`, { action });
      await done(text);
    } catch (e) {
      toast.show(errText(e, 'save that'), true);
    }
  };
  const remove = (x: Item, reply = false) =>
    setAsk({
      title: reply ? 'Remove the teacher’s reply?' : x.kind === 'review' ? 'Remove this review?' : 'Remove this tip?',
      message: reply ? 'The teacher sees your reason.' : 'The writer sees your reason.',
      fields: [{ key: 'reason', kind: 'multiline', label: 'Reason (they see it)', required: true, min: 5, max: 300 }],
      confirm: 'Remove',
      danger: true,
      run: async (v) => {
        await send(`/api/admin/moderation/${x.kind}/${x.id}`, { action: reply ? 'remove_reply' : 'remove', reason: v.reason.trim() });
        await done('Removed.');
      },
    });
  const warnAsk = (x: Item, who: 'author' | 'teacher') =>
    setAsk({
      title: `Warn ${who === 'teacher' ? x.target : x.author}?`,
      message: 'They get a warning in their notifications. A second warning is their final one.',
      fields: [
        { key: 'reason', kind: 'choice', label: 'Because it', value: 'harsh', options: Object.entries(d?.reasons ?? { harsh: 'used harsh or rude words' }).map(([value, label]) => ({ value, label })) },
        { key: 'note', kind: 'multiline', label: 'A note for them (optional)', max: 300 },
        ...(who === 'author' ? [{ key: 'remove', kind: 'toggle' as const, label: 'Remove the post too', value: '1' }] : []),
        ...(who === 'author' && x.author_role === 'student' ? [{ key: 'parent', kind: 'toggle' as const, label: 'Tell their parent', value: '' }] : []),
      ],
      confirm: 'Send warning',
      danger: true,
      run: async (v) => {
        const r = await send<{ label?: string; parents_told?: boolean; suggest_suspend?: boolean }>(`/api/admin/moderation/${x.kind}/${x.id}`, {
          action: 'warn', who, reason: v.reason, note: v.note?.trim() ?? '', remove: who === 'author' && v.remove === '1', tell_parent: v.parent === '1',
        });
        await done(`${r.label ?? 'A'} warning sent.${r.parents_told ? ' Their parent was told.' : ''}${r.suggest_suspend ? ' That was their final warning.' : ''}`);
      },
    });

  return (
    <SettingsPage title="Reviews & community" refreshing={refreshing} onRefresh={refresh}>
      {k ? (
        <KpiGrid>
          <Kpi label="Need a look" value={num(k.needs)} sub={`${num(k.new)} new since you last looked`} tone={k.needs ? 'red' : 'green'} onPress={() => setView('needs')} selected={view === 'needs'} />
          <Kpi label="Teacher reviews" value={num(k.reviews)} sub={`${k.avg === null ? 'no stars yet' : `${k.avg} average`} · ${num(k.low)} low`} onPress={() => setView('reviews')} selected={view === 'reviews'} />
          <Kpi label="Community tips" value={num(k.opinions)} sub={`${num(k.reported)} reported · ${num(k.hidden)} hidden`} onPress={() => setView('opinions')} selected={view === 'opinions'} />
          <Kpi label="Warnings in 30 days" value={num(k.warnings_30)} sub={`${num(k.repeat)} people warned twice or more`} />
        </KpiGrid>
      ) : null}
      <View style={{ gap: 12, marginTop: 14 }}>
        <Chips testPrefix="mview" value={view} onChange={setView} items={[{ key: 'needs', label: 'Need a look' }, { key: 'reviews', label: 'Teacher reviews' }, { key: 'opinions', label: 'Community tips' }]} />
        <Chips
          value={filter}
          onChange={setFilter}
          items={[
            { key: 'all', label: 'All', n: d?.counts.all },
            { key: 'new', label: 'New', n: d?.counts.new },
            { key: 'harsh', label: 'Harsh words', n: d?.counts.harsh, red: true },
            { key: 'reported', label: 'Reported', n: d?.counts.reported, red: true },
            { key: 'low', label: 'Low stars', n: d?.counts.low },
            { key: 'hidden', label: 'Hidden', n: d?.counts.hidden },
            { key: 'warned', label: 'Warned', n: d?.counts.warned },
            { key: 'fine', label: 'Marked fine', n: d?.counts.fine },
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="Search words, writer or teacher" />
        {d?.kpis.new ? (
          <View style={{ alignItems: 'flex-start' }}>
            <PillButton label="Mark all as seen" tone="quiet" onPress={async () => { try { await send('/api/admin/moderation/seen'); await done('Marked as seen.'); } catch (e) { toast.show(errText(e, 'save that'), true); } }} />
          </View>
        ) : null}
      </View>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        d.items.length ? (
          d.items.map((x) => (
            <View key={`${x.kind}-${x.id}`} style={[a.card, { padding: 14, gap: 8, marginTop: 12 }]} testID={`mod-${x.kind}-${x.id}`}>
              <View style={st.between}>
                <Text style={[a.rowTitle, { flex: 1 }]}>
                  {x.kind === 'review' ? `${x.stars} of 5 stars for ${x.target}` : `Tip · ${x.tag ?? 'general'}`}
                </Text>
                {x.new ? <Tag label="New" tone="blue" /> : null}
              </View>
              <Text style={a.body}>{x.text || 'No words, only stars.'}</Text>
              <Pressable onPress={() => router.push(`/admin/person/${x.author_id}` as never)} accessibilityRole="button">
                <Text style={a.muted}>
                  by <Text style={st.link}>{x.author}</Text> ({ROLE_WORD[x.author_role] ?? x.author_role}{x.anonymous ? ', shown as anonymous' : ''}) · {ago(x.created_at, now)}
                  {x.kind === 'opinion' ? ` · ${num(x.likes ?? 0)} likes` : ''}
                </Text>
              </Pressable>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {x.harsh?.length ? <Tag label={`Harsh: ${x.harsh.slice(0, 3).join(', ')}`} tone="red" /> : null}
                {x.reports ? <Tag label={`${x.reports} ${x.reports === 1 ? 'report' : 'reports'}${x.report_reasons?.length ? `: ${x.report_reasons.slice(0, 2).join(', ')}` : ''}`} tone="red" /> : null}
                {x.hidden ? <Tag label="Hidden" /> : null}
                {x.status === 'fine' ? <Tag label="Marked fine" tone="green" /> : x.status === 'warned' ? <Tag label="Warned" tone="amber" /> : null}
              </View>
              {x.kind === 'review' && x.reply ? (
                <View style={st.reply}>
                  <Text style={st.replyHead}>{x.target}’s reply</Text>
                  <Text style={a.body}>{x.reply}</Text>
                  {x.reply_harsh?.length ? <Tag label={`Harsh: ${x.reply_harsh.slice(0, 3).join(', ')}`} tone="red" /> : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {x.status === 'fine' ? (
                  <PillButton label="Undo fine" tone="quiet" onPress={() => void quick(x, 'unfine', 'Marked as needing a look again.')} />
                ) : (
                  <PillButton testID={`fine-${x.kind}-${x.id}`} label="It’s fine" tone="soft" onPress={() => void quick(x, 'fine', 'Marked as fine.')} />
                )}
                {x.hidden ? <PillButton label="Show it again" tone="quiet" onPress={() => void quick(x, 'show', 'Shown again.')} /> : null}
                <PillButton label="Warn the writer" tone="quiet" onPress={() => warnAsk(x, 'author')} />
                {x.kind === 'review' && x.reply ? <PillButton label="Warn the teacher" tone="quiet" onPress={() => warnAsk(x, 'teacher')} /> : null}
                {x.kind === 'review' && x.reply ? <PillButton label="Remove reply" tone="danger" onPress={() => remove(x, true)} /> : null}
                <PillButton label="Remove" tone="danger" onPress={() => remove(x)} />
              </View>
            </View>
          ))
        ) : (
          <View style={[a.card, { marginTop: 12 }]}><Empty icon="star" text={view === 'needs' ? 'Nothing needs a look. New reviews and tips with harsh words or reports show here.' : 'Nothing here.'} /></View>
        )
      ) : null}

      <Head title="Warnings sent" right={<PillButton label="Harsh words" tone="quiet" onPress={() => setWords(true)} />} />
      <View style={a.card}>
        {(warn.data?.warnings ?? []).slice(0, 20).map((w, i) => (
          <Pressable key={w.id} onPress={() => router.push(`/admin/person/${w.user_id}` as never)} accessibilityRole="button" style={[{ padding: 14, gap: 4 }, i > 0 && a.rule]}>
            <Text style={a.rowTitle}>{w.name} · {w.level} warning</Text>
            <Text style={a.muted}>It {w.reason_label}.{w.note ? ` ${w.note}` : ''}{w.removed ? ' Post removed.' : ''}{w.told_parent ? ' Parent told.' : ''}</Text>
            <Text style={a.muted}>by {w.by} · {ago(w.created_at, warn.now)} · {w.read ? 'seen' : 'not seen yet'}</Text>
          </Pressable>
        ))}
        {warn.data && !warn.data.warnings.length ? <Empty icon="shield" text="No warnings sent." /> : null}
      </View>
      {warn.data?.repeat.length ? (
        <Text style={[a.muted, { marginTop: 10 }]}>
          Warned twice or more: {warn.data.repeat.map((r) => `${r.name} (${r.total})`).join(', ')}. Think about suspending them under Users.
        </Text>
      ) : null}

      <WordsSheet open={words} onClose={() => setWords(false)} onSaved={(t) => void done(t)} />
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {toast.element}
    </SettingsPage>
  );
}

/** The harsh words that flag a review or tip for a look (the old page's word list). */
function WordsSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (t: string) => void }) {
  const { data, setData } = useAdmin<{ words: string[]; default: string[] }>(open ? '/api/admin/moderation/words' : null);
  const send = useAdminSend();
  const [add, setAdd] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = async (body: { words?: string[]; reset?: boolean }) => {
    try {
      const r = await send<{ words: string[] }>('/api/admin/moderation/words', body, 'PUT');
      if (data) setData({ ...data, words: r.words ?? body.words ?? data.default });
      onSaved(body.reset ? 'Back to the starting list.' : 'Word list saved.');
      setErr(null);
    } catch (e) {
      setErr(errText(e, 'save the list'));
    }
  };
  const list = data?.words ?? [];
  return (
    <Sheet visible={open} onClose={onClose} title="Harsh words">
      <Text style={[a.muted, { marginBottom: 10 }]}>A review or tip with one of these words is flagged for a look. Tap a word to take it off the list.</Text>
      <View style={st.words}>
        {list.map((w) => (
          <Pressable key={w} onPress={() => void save({ words: list.filter((x) => x !== w) })} accessibilityRole="button" accessibilityLabel={`Remove ${w}`} style={st.word}>
            <Text style={st.wordText}>{w}</Text>
            <Icon name="x" size={12} color={palette.inkMuted} />
          </Pressable>
        ))}
      </View>
      <FormField label="Add a word" value={add} onChangeText={setAdd} autoCapitalize="none" onSubmitEditing={() => { if (add.trim()) { void save({ words: [...list, add.trim().toLowerCase()] }); setAdd(''); } }} returnKeyType="done" />
      {err ? <Text style={a.err}>{err}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <PillButton label="Add" disabled={!add.trim()} onPress={() => { void save({ words: [...list, add.trim().toLowerCase()] }); setAdd(''); }} />
        <PillButton label="Back to the starting list" tone="quiet" onPress={() => void save({ reset: true })} />
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  link: { fontFamily: font.textBold, color: palette.blue },
  reply: { padding: 12, borderRadius: 14, backgroundColor: palette.paper, gap: 4 },
  replyHead: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkMuted },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  word: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 30, borderRadius: radii.pill, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line },
  wordText: { fontFamily: font.textSemi, fontSize: 13, color: palette.ink },
});
