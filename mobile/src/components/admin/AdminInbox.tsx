import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Chips, Empty, Kpi, KpiGrid, Problem, Row, SearchBox, Tag, s as a } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Sheet } from '@/components/settings/kit';
import { font, palette, statusBar } from '@/constants/theme';
import { ROLE_WORD, ago, num, useAdmin } from '@/lib/admin';
import { useSession } from '@/lib/session';

type Conv = {
  id: number; name: string; role: string; avatar_url: string | null; last: string; last_at: string; last_from_me: boolean; last_kind: string;
  unread: number; count: number; online: boolean; waiting_since: string | null;
};
type Inbox = {
  conversations: Conv[]; counts: Record<string, number>;
  kpis: { waiting: number; unread: number; unread_convs: number; median_reply_min: number | null; oldest_wait: string | null; replied_7: number; replied_people_7: number };
};
type Filter = 'all' | 'waiting' | 'unread' | 'student' | 'teacher' | 'parent';
const ROLE_TONE = { student: 'blue', teacher: 'green', parent: 'amber', admin: 'red' } as const;

/**
 * Messages for an admin (the old /admin_messages): everyone who wrote to the Eschool team, waiting and unread first,
 * with how fast the team replies; search, filters, and a new message to anyone. Each chat opens with who the person is
 * and the saved replies.
 */
export function AdminInbox() {
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data: d, error, load, refresh, refreshing, now } = useAdmin<Inbox>(`/api/admin/inbox?filter=${filter}${query ? `&q=${encodeURIComponent(query)}` : ''}`);
  // new messages come in while it's open
  useEffect(() => {
    const t = setInterval(() => void load(), 20000);
    return () => clearInterval(t);
  }, [load]);
  const k = d?.kpis;
  const c = d?.counts ?? {};

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Messages" right={<PillButton testID="inbox-new" label="New" tone="soft" onPress={() => setFinding(true)} />} />
      <FlatList
        data={d?.conversations ?? []}
        keyExtractor={(x) => String(x.id)}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.blue} />}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 12 }}>
            {k ? (
              <KpiGrid>
                <Kpi label="Waiting for a reply" value={num(k.waiting)} sub={k.oldest_wait ? `oldest ${ago(k.oldest_wait, now)}` : 'no one waiting'} tone={k.waiting ? 'red' : 'green'} onPress={() => setFilter('waiting')} selected={filter === 'waiting'} />
                <Kpi label="Unread" value={num(k.unread)} sub={`in ${num(k.unread_convs)} chats`} onPress={() => setFilter('unread')} selected={filter === 'unread'} />
                <Kpi label="Typical reply time" value={k.median_reply_min === null ? '–' : k.median_reply_min < 60 ? `${k.median_reply_min} min` : `${Math.round(k.median_reply_min / 60)} h`} sub="half of replies are faster" />
                <Kpi label="Replied this week" value={num(k.replied_7)} sub={`to ${num(k.replied_people_7)} people`} />
              </KpiGrid>
            ) : null}
            <SearchBox value={q} onChange={setQ} placeholder="Search a name or message" testID="inbox-search" />
            <Chips
              testPrefix="inbox"
              value={filter}
              onChange={setFilter}
              items={[
                { key: 'all', label: 'All', n: c.all },
                { key: 'waiting', label: 'Waiting', n: c.waiting, red: true },
                { key: 'unread', label: 'Unread', n: c.unread },
                { key: 'student', label: 'Learners', n: c.student },
                { key: 'teacher', label: 'Teachers', n: c.teacher },
                { key: 'parent', label: 'Parents', n: c.parent },
              ]}
            />
            {error ? <Problem text={error} onRetry={() => void load()} /> : null}
          </View>
        }
        renderItem={({ item: x, index }) => (
          <View style={[st.item, index === 0 && st.top, index === (d?.conversations.length ?? 0) - 1 && st.bottom]}>
            <Row
              first
              testID={`conv-${x.id}`}
              avatar={{ url: x.avatar_url, name: x.name, id: x.id }}
              title={x.name}
              meta={`${x.last_from_me ? 'You: ' : ''}${x.last_kind === 'file' ? 'Sent a file' : x.last}`}
              right={
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={st.time}>{ago(x.last_at, now)}</Text>
                  {x.unread ? (
                    <View style={st.unread}><Text style={st.unreadText}>{x.unread}</Text></View>
                  ) : x.waiting_since ? (
                    <Tag label="Waiting" tone="red" />
                  ) : (
                    <Tag label={ROLE_WORD[x.role] ?? x.role} tone={ROLE_TONE[x.role as keyof typeof ROLE_TONE] ?? 'grey'} />
                  )}
                </View>
              }
              onPress={() => router.push(`/chat/${x.id}` as never)}
              label={`${x.name}${x.unread ? `, ${x.unread} unread` : ''}`}
            />
          </View>
        )}
        ListEmptyComponent={d ? <Empty icon="mail" text={filter === 'all' && !query ? 'No messages yet. When someone writes to the Eschool team, it shows here.' : 'No chats match.'} /> : undefined}
      />
      <FindSheet open={finding} onClose={() => setFinding(false)} />
    </View>
  );
}

/** Start a message to anyone (the old page's "New message": search by name or email). */
function FindSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<{ id: number; name: string; role: string; avatar_url: string | null }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(() => {
      api.old<{ people: typeof people }>(`/api/admin/inbox/find?q=${encodeURIComponent(q.trim())}`).then((r) => setPeople(r.people ?? [])).catch(() => setPeople([]));
    }, 250);
    return () => clearTimeout(t);
  }, [api, q]);
  const shown = q.trim().length < 2 ? [] : people;
  return (
    <Sheet visible={open} onClose={onClose} title="New message">
      <SearchBox value={q} onChange={setQ} placeholder="Search a name or email" testID="find-person" />
      <View style={[a.card, { marginTop: 12, maxHeight: 360 }]}>
        {shown.map((p, i) => (
          <Row
            key={p.id}
            first={i === 0}
            avatar={{ url: p.avatar_url, name: p.name, id: p.id }}
            title={p.name}
            meta={ROLE_WORD[p.role] ?? p.role}
            onPress={() => {
              onClose();
              router.push(`/chat/${p.id}` as never);
            }}
          />
        ))}
        {q.trim().length >= 2 && !shown.length ? <Empty icon="search" text="No one found." /> : null}
        {q.trim().length < 2 ? <Text style={[a.muted, { padding: 14 }]}>Type at least 2 letters.</Text> : null}
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  item: { backgroundColor: palette.surface, borderLeftWidth: 1, borderRightWidth: 1, borderColor: palette.line, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  top: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderTopColor: palette.line, overflow: 'hidden' },
  bottom: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20, borderBottomWidth: 1, overflow: 'hidden' },
  time: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },
  unread: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  unreadText: { fontFamily: font.textHeavy, fontSize: 11.5, color: '#fff' },
});
