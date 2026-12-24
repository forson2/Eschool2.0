import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chips, Empty, Kpi, KpiGrid, Loading, Problem, Row, SearchBox, Tag, s as a } from '@/components/admin/parts';
import { SettingsPage } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { CAT_WORD, ROLE_WORD, ago, num, useAdmin, type Ticket } from '@/lib/admin';

type Support = {
  tickets: Ticket[]; total: number; categories: string[];
  counts: { all: number; needs: number; waiting: number; resolved: number };
  kpis: { open: number; needs: number; urgent: number; urgent_cats: string[]; oldest_wait: string | null; first_reply_min: number | null; resolved_7: number; reopened_7: number; waiting_on_person: number; total: number };
};
type TabKey = 'needs' | 'waiting' | 'resolved' | 'all';
const PRI_TONE = { urgent: 'red', high: 'amber', medium: 'blue', low: 'grey' } as const;

/**
 * Support (the old /admin_support): every Help & Support ticket, the ones that need you first (urgent at the top),
 * the ones waiting on the person, and solved ones; search by subject, words, name or ticket number, and filter by
 * kind and priority. Opens the ticket to answer it.
 */
export default function SupportScreen() {
  const [tab, setTab] = useState<TabKey>('needs');
  const [cat, setCat] = useState('');
  const [pri, setPri] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const p = new URLSearchParams({ tab, sort: 'urgent' });
  if (cat) p.set('category', cat);
  if (pri) p.set('priority', pri);
  if (query) p.set('q', query);
  const { data: d, error, load, refresh, refreshing, now } = useAdmin<Support>(`/api/admin/support?${p}`);
  const k = d?.kpis;

  return (
    <SettingsPage title="Support" refreshing={refreshing} onRefresh={refresh}>
      {k ? (
        <KpiGrid>
          <Kpi label="Need you" value={num(k.needs)} sub={k.oldest_wait ? `oldest waiting ${ago(k.oldest_wait, now).replace(' ago', '')}` : 'no one waiting'} tone={k.needs ? 'red' : 'green'} onPress={() => setTab('needs')} selected={tab === 'needs'} />
          <Kpi label="Urgent" value={num(k.urgent)} sub={k.urgent_cats.length ? k.urgent_cats.map((c) => CAT_WORD[c] ?? c).join(', ') : 'none'} tone={k.urgent ? 'red' : undefined} onPress={() => setPri(pri === 'urgent' ? '' : 'urgent')} selected={pri === 'urgent'} />
          <Kpi label="First reply" value={k.first_reply_min === null ? '–' : k.first_reply_min < 60 ? `${k.first_reply_min} min` : `${Math.round(k.first_reply_min / 60)} h`} sub="typical time to the first answer" />
          <Kpi label="Solved this week" value={num(k.resolved_7)} sub={`${num(k.reopened_7)} reopened`} />
        </KpiGrid>
      ) : null}
      <View style={{ gap: 12, marginTop: 14 }}>
        <SearchBox value={q} onChange={setQ} placeholder="Search subject, words, name, ticket #" testID="support-search" />
        <Chips
          testPrefix="stab"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'needs', label: 'Need you', n: d?.counts.needs, red: true },
            { key: 'waiting', label: 'Waiting on them', n: d?.counts.waiting },
            { key: 'resolved', label: 'Solved', n: d?.counts.resolved },
            { key: 'all', label: 'All', n: d?.counts.all },
          ]}
        />
        {d ? (
          <Chips
            value={cat}
            onChange={setCat}
            items={[{ key: '', label: 'Every kind' }, ...d.categories.map((c) => ({ key: c, label: CAT_WORD[c] ?? c }))]}
          />
        ) : null}
      </View>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <View style={[a.card, { marginTop: 14 }]}>
          {d.tickets.length ? (
            d.tickets.map((t, i) => (
              <Row
                key={t.id}
                first={i === 0}
                testID={`ticket-${t.id}`}
                avatar={{ name: t.name, id: t.user_id }}
                title={`${t.new ? '● ' : ''}${t.subject}`}
                meta={`${t.name} · ${ROLE_WORD[t.role] ?? t.role} · #${t.id} · ${t.waiting_since && t.needs ? `waiting ${ago(t.waiting_since, now).replace(' ago', '')}` : ago(t.last_at, now)}`}
                right={
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Tag label={t.priority} tone={PRI_TONE[t.priority as keyof typeof PRI_TONE] ?? 'grey'} />
                    {t.status === 'resolved' ? <Tag label="Solved" tone="green" /> : t.waiting_on_person ? <Tag label="Waiting on them" /> : null}
                  </View>
                }
                onPress={() => router.push(`/admin/ticket/${t.id}` as never)}
                label={`${t.subject}, from ${t.name}, ${t.priority}`}
              />
            ))
          ) : (
            <Empty icon="headphones" text={tab === 'needs' ? 'Nothing needs you right now.' : 'No tickets here.'} />
          )}
        </View>
      ) : null}
      {d && d.total > d.tickets.length ? <Text style={[st.more]}>Showing {num(d.tickets.length)} of {num(d.total)}. Search to find older ones.</Text> : null}
    </SettingsPage>
  );
}

const st = StyleSheet.create({
  more: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkMuted, textAlign: 'center', marginTop: 12 },
});
