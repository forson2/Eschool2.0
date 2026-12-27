import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Checkbox, tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { ChoiceRow, Sheet } from '@/components/settings/kit';
import type { Hub } from '@/components/strategies/hub';
import { font, palette, radii, type } from '@/constants/theme';
import { timeAgo } from '@/lib/resources';
import { CAT_LABEL } from '@/lib/strategies';
import { Tap } from '@/components/motion';
import { fgc } from '@/lib/appearance';

type Tip = { id: number; user_id: number; text: string; tag: string; date: string | null; author: string; anonymous: boolean; likes: number; liked_by_current_user: boolean; reported_by_me?: boolean };
type Feed = { opinions: Tip[]; has_more: boolean; counts: Record<string, number>; total: number; can_moderate: boolean };
const TAGS = ['', 'reading', 'memorization', 'mastery', 'general'];
const POST_TAGS = [{ v: 'general', l: 'General tip' }, { v: 'reading', l: 'Reading' }, { v: 'memorization', l: 'Memorization' }, { v: 'mastery', l: 'Mastery' }];

/** Community tips: learners share what works for them; like, report or delete (your own). */
export function Tips({ hub }: { hub: Hub }) {
  const [text, setText] = useState('');
  const [tag, setTag] = useState('general');
  const [anon, setAnon] = useState(false);
  const [posting, setPosting] = useState(false);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<'new' | 'top'>('new');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<'tag' | 'sort' | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const seq = useRef(0);

  const query = useCallback((f: string, s: string, offset: number) => `/api/opinions?${new URLSearchParams({ ...(f ? { tag: f } : {}), sort: s, limit: '20', offset: String(offset) })}`, []);

  useEffect(() => {
    const n = ++seq.current;
    hub.api
      .old<Feed>(query(filter, sort, 0))
      .then((d) => {
        if (n !== seq.current) return;
        setFeed(d);
        setError(null);
      })
      .catch((e) => n === seq.current && setError(e instanceof Error ? e.message : 'Couldn’t load tips.'));
  }, [hub.api, filter, sort, query]);

  const reload = async () => {
    const d = await hub.api.old<Feed>(query(filter, sort, 0));
    setFeed(d);
  };

  const share = async () => {
    const t = text.trim();
    if (!t) {
      hub.note('Write your tip first, then press Share tip.', true);
      return;
    }
    setPosting(true);
    try {
      await hub.api.old('/api/opinions', { method: 'POST', body: { text: t, tag, anonymous: anon } });
      setText('');
      hub.note('Thanks for sharing! Your tip is now at the top of the list.');
      if (filter || sort !== 'new') {
        setFilter('');
        setSort('new');
      } else await reload();
    } catch (e) {
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setPosting(false);
    }
  };

  const patch = (id: number, p: Partial<Tip>) => setFeed((f) => (f ? { ...f, opinions: f.opinions.map((o) => (o.id === id ? { ...o, ...p } : o)) } : f));

  const like = async (o: Tip) => {
    try {
      const d = await hub.api.old<{ liked: boolean; likes: number }>(`/api/opinions/${o.id}/like`, { method: o.liked_by_current_user ? 'DELETE' : 'POST' });
      patch(o.id, { liked_by_current_user: d.liked, likes: d.likes });
    } catch (e) {
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const report = async (o: Tip) => {
    try {
      const d = await hub.api.old<{ hidden: boolean }>(`/api/opinions/${o.id}/report`, { method: 'POST', body: {} });
      hub.note(d.hidden ? 'Thanks. This tip is now hidden until a teacher checks it.' : 'Thanks for reporting. A teacher will check this tip.');
      if (d.hidden) setFeed((f) => (f ? { ...f, opinions: f.opinions.filter((x) => x.id !== o.id) } : f));
      else patch(o.id, { reported_by_me: true });
    } catch (e) {
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const remove = async (id: number) => {
    try {
      await hub.api.old(`/api/opinions/${id}`, { method: 'DELETE' });
      setFeed((f) => (f ? { ...f, opinions: f.opinions.filter((x) => x.id !== id), total: Math.max(0, f.total - 1) } : f));
      setConfirm(null);
      hub.note('Tip deleted.');
    } catch (e) {
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const loadMore = async () => {
    if (!feed) return;
    setMore(true);
    try {
      const d = await hub.api.old<Feed>(query(filter, sort, feed.opinions.length));
      setFeed((f) => (f ? { ...d, opinions: [...f.opinions, ...d.opinions.filter((x) => !f.opinions.some((y) => y.id === x.id))] } : d));
    } catch {
      hub.note('More tips could not be loaded.', true);
    } finally {
      setMore(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.box} testID="tip-compose">
        <Text style={styles.h2}>Share a study tip</Text>
        <Text style={type.small}>What works for you? A short, practical tip helps other learners the most.</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          maxLength={1000}
          multiline
          placeholder="e.g. I write 5 quiz questions after each lesson and answer them the next morning."
          placeholderTextColor={palette.inkFaint}
          style={styles.area}
          accessibilityLabel="Your tip"
        />
        <Text style={[type.small, { textAlign: 'right' }, text.length >= 1000 && { color: palette.danger }]}>{text.length} / 1000</Text>
        <Pressable onPress={() => setSheet('tag')} accessibilityRole="button" accessibilityLabel={`Category: ${POST_TAGS.find((t) => t.v === tag)?.l}`} style={styles.select}>
          <Text style={styles.selectText}>Category: {POST_TAGS.find((t) => t.v === tag)?.l}</Text>
          <Icon name="chevronRight" size={14} color={palette.inkFaint} />
        </Pressable>
        <Checkbox label="Post without my name" checked={anon} onChange={setAnon} />
        <Tap
          onPress={() => {
            tap('light');
            void share();
          }}
          disabled={posting}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary]}
        >
          {posting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Share tip</Text>}
        </Tap>
        <Text style={type.small}>Only your first name and initial are shown. Be kind, stay on topic, and don’t share phone numbers, links or social media names. Anything unkind can be reported.</Text>
      </View>

      <View style={styles.pills} accessibilityLabel="Show tips about">
        {TAGS.map((t) => {
          const on = filter === t;
          const n = feed ? (t ? feed.counts[t] ?? 0 : feed.total) : null;
          return (
            <Pressable
              key={t || 'all'}
              onPress={() => {
                tap('select');
                setFilter(t);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.pill, on && styles.pillOn]}
            >
              <Text style={[styles.pillText, on && { color: fgc('#fff') }]}>{t ? CAT_LABEL[t] : 'All'}{n != null ? ` ${n}` : ''}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={() => setSheet('sort')} accessibilityRole="button" style={[styles.pill, { flexDirection: 'row', gap: 4 }]}>
          <Text style={styles.pillText}>{sort === 'top' ? 'Most liked' : 'Newest'}</Text>
          <Icon name="chevronRight" size={12} color={palette.inkFaint} />
        </Pressable>
      </View>

      {!feed ? (
        error ? (
          <View style={styles.empty}>
            <Text style={styles.h3}>Couldn’t load tips</Text>
            <Text style={type.small}>Check your connection.</Text>
          </View>
        ) : (
          <ActivityIndicator color={palette.blue} style={{ marginTop: 20 }} />
        )
      ) : !feed.opinions.length ? (
        <View style={styles.empty}>
          <Icon name="message" size={24} color={palette.blue} />
          <Text style={styles.h3}>{feed.total ? 'No tips in this category yet' : 'No tips yet'}</Text>
          <Text style={type.small}>{feed.total ? 'Share the first one.' : 'Be the first to share what works for you.'}</Text>
        </View>
      ) : (
        feed.opinions.map((o) => {
          const mine = o.user_id === hub.userId;
          return (
            <View key={o.id} style={styles.tip} testID="tip">
              <View style={styles.tipHead}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{o.anonymous ? '?' : o.author.charAt(0)}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.author}>{mine ? `${o.author} (you)` : o.author}</Text>
                  <Text style={type.small}>{timeAgo(o.date)}</Text>
                </View>
                <View style={styles.tag}><Text style={styles.tagText}>{CAT_LABEL[o.tag] ?? 'General'}</Text></View>
              </View>
              <Text style={styles.tipText}>{o.text}</Text>
              <View style={styles.tipFoot}>
                <Pressable
                  onPress={() => {
                    tap(o.liked_by_current_user ? 'light' : 'success');
                    void like(o);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: o.liked_by_current_user }}
                  accessibilityLabel={o.liked_by_current_user ? 'Unlike this tip' : 'Like this tip'}
                  style={[styles.like, o.liked_by_current_user && { backgroundColor: palette.rose }]}
                >
                  <Icon name={o.liked_by_current_user ? 'heartFill' : 'heart'} size={16} color={o.liked_by_current_user ? '#D6456B' : palette.inkMuted} />
                  <Text style={[styles.likeText, o.liked_by_current_user && { color: fgc('#D6456B') }]}>{o.likes}</Text>
                </Pressable>
                <View style={{ flex: 1 }} />
                {mine || feed.can_moderate ? (
                  confirm === o.id ? (
                    <View style={styles.confirm}>
                      <Text style={type.small}>Delete this tip?</Text>
                      <Pressable onPress={() => setConfirm(null)} accessibilityRole="button" style={styles.smallBtn}><Text style={styles.smallText}>Cancel</Text></Pressable>
                      <Pressable onPress={() => void remove(o.id)} accessibilityRole="button" style={[styles.smallBtn, { backgroundColor: palette.danger }]}><Text style={[styles.smallText, { color: fgc('#fff') }]}>Delete</Text></Pressable>
                    </View>
                  ) : (
                    <Pressable onPress={() => setConfirm(o.id)} accessibilityRole="button" accessibilityLabel="Delete this tip" hitSlop={8} style={styles.ghost}>
                      <Icon name="trash" size={15} color={palette.inkMuted} />
                      <Text style={styles.ghostText}>Delete</Text>
                    </Pressable>
                  )
                ) : o.reported_by_me ? (
                  <Text style={type.small}>Reported</Text>
                ) : (
                  <Pressable onPress={() => void report(o)} accessibilityRole="button" accessibilityLabel="Report this tip" hitSlop={8} style={styles.ghost}>
                    <Icon name="flag" size={15} color={palette.inkMuted} />
                    <Text style={styles.ghostText}>Report</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })
      )}
      {feed?.has_more ? (
        <Pressable onPress={loadMore} accessibilityRole="button" style={styles.more}>
          {more ? <ActivityIndicator color={palette.blue} /> : <Text style={styles.moreText}>Show more tips</Text>}
        </Pressable>
      ) : null}

      <Sheet visible={sheet === 'tag'} onClose={() => setSheet(null)} title="Category">
        {POST_TAGS.map((t) => (
          <ChoiceRow key={t.v} title={t.l} selected={tag === t.v} onPress={() => { setTag(t.v); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort tips">
        <ChoiceRow title="Newest" selected={sort === 'new'} onPress={() => { setSort('new'); setSheet(null); }} />
        <ChoiceRow title="Most liked" selected={sort === 'top'} onPress={() => { setSort('top'); setSheet(null); }} />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: palette.surface, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: 'transparent' },
  h2: { fontFamily: font.textBold, fontSize: 16.5, color: palette.ink },
  h3: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  area: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 100, textAlignVertical: 'top' },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.paper },
  selectText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, color: palette.inkSoft },
  primary: { height: 48, borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { height: 34, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center', alignItems: 'center' },
  pillOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  pillText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkSoft },
  empty: { alignItems: 'center', gap: 6, padding: 30, backgroundColor: palette.surface, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: palette.lineStrong },
  tip: { backgroundColor: palette.surface, borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: 'transparent' },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.lilac, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: font.textBold, fontSize: 14, color: '#6A55C8' },
  author: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  tag: { backgroundColor: palette.paper, borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3 },
  tagText: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkSoft },
  tipText: { ...type.body, fontSize: 15, lineHeight: 22, color: palette.ink },
  tipFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  like: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.paper },
  likeText: { fontFamily: font.textBold, fontSize: 13, color: palette.inkMuted },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ghostText: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkMuted },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallBtn: { height: 32, paddingHorizontal: 12, borderRadius: 11, backgroundColor: palette.paper, justifyContent: 'center' },
  smallText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.ink },
  more: { height: 46, borderRadius: radii.button, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: font.textBold, fontSize: 14.5, color: palette.blue },
});
