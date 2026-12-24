import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Chips, Empty, Loading, Problem, Row, SearchBox, s as a } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { type IconName } from '@/components/Icon';
import { SettingsPage, ToggleRow } from '@/components/settings/kit';
import { palette } from '@/constants/theme';
import { dayTime, errText, num, useAdmin, type LogItem } from '@/lib/admin';
import { useSession } from '@/lib/session';

type Log = { log: LogItem[]; total: number; more: boolean; counts: Record<string, number>; admins: { id: number; name: string }[] };
type TypeKey = '' | 'user' | 'payment' | 'live' | 'content' | 'community' | 'support';
const ICON: Record<string, IconName> = {
  user: 'user', payment: 'coins', live: 'video', resource: 'book', content: 'book', ticket: 'headphones', announcement: 'megaphone',
  review: 'star', opinion: 'message', message: 'mail', planner: 'calendar', lesson: 'calendar',
};

/**
 * The Activity log (the old /admin-activity): everything any admin did (confirming payments, suspending accounts,
 * removing content, answering tickets, sending announcements), newest first; by kind, by admin, by period, with a
 * search, and, if wanted, the times someone only looked at a person's file. Tapping an account entry opens it.
 */
export default function Activity() {
  const { api } = useSession();
  const [type, setType] = useState<TypeKey>('');
  const [admin, setAdmin] = useState('');
  const [days, setDays] = useState('30');
  const [views, setViews] = useState(false);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [more, setMore] = useState<LogItem[]>([]);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreErr, setMoreErr] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const params = (offset: number) => {
    const p = new URLSearchParams({ offset: String(offset) });
    if (type) p.set('type', type);
    if (admin) p.set('admin', admin);
    if (days) p.set('days', days);
    if (views) p.set('views', '1');
    if (query) p.set('q', query);
    return p;
  };
  const path = `/api/admin/log?${params(0)}`;
  const { data: d, error, load, refresh, refreshing } = useAdmin<Log>(path);
  const [shownFor, setShownFor] = useState(path);
  // a new filter starts the list again
  if (shownFor !== path) {
    setShownFor(path);
    setMore([]);
    setHasMore(null);
  }
  const items = [...(d?.log ?? []), ...more];
  const canMore = hasMore ?? d?.more ?? false;

  const loadMore = async () => {
    setMoreBusy(true);
    try {
      const r = await api.old<Log>(`/api/admin/log?${params(items.length)}`);
      setMore((m) => [...m, ...r.log]);
      setHasMore(r.more);
      setMoreErr(null);
    } catch (e) {
      setMoreErr(errText(e, 'load more'));
    }
    setMoreBusy(false);
  };

  const c = d?.counts ?? {};
  return (
    <SettingsPage title="Activity log" refreshing={refreshing} onRefresh={refresh}>
      <Text style={a.muted}>Everything admins did on Eschool, newest first.</Text>
      <View style={{ gap: 12, marginTop: 12 }}>
        <SearchBox value={q} onChange={setQ} placeholder="Search what was done or to whom" testID="log-search" />
        <Chips
          testPrefix="log"
          value={type}
          onChange={setType}
          items={[
            { key: '', label: 'Everything', n: Object.values(c).reduce((s, n) => s + n, 0) },
            { key: 'user', label: 'Accounts', n: c.user },
            { key: 'payment', label: 'Payments', n: c.payment },
            { key: 'live', label: 'Live classes', n: c.live },
            { key: 'content', label: 'Content', n: c.content },
            { key: 'community', label: 'Reviews & community', n: c.community },
            { key: 'support', label: 'Support', n: c.support },
          ]}
        />
        <Chips value={days} onChange={setDays} items={[{ key: '1', label: 'Today' }, { key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '90', label: '90 days' }, { key: '', label: 'All time' }]} />
        {d?.admins && d.admins.length > 1 ? (
          <Chips value={admin} onChange={setAdmin} items={[{ key: '', label: 'Every admin' }, ...d.admins.map((x) => ({ key: String(x.id), label: x.name }))]} />
        ) : null}
        <View style={[a.card, { paddingHorizontal: 14 }]}>
          <ToggleRow title="Show when a file was only opened" desc="“Viewed person file” entries" value={views} onChange={setViews} />
        </View>
      </View>
      {error ? <Problem text={error} onRetry={() => void load()} /> : null}
      {!d && !error ? <Loading /> : null}
      {d ? (
        <View style={[a.card, { marginTop: 14 }]}>
          {items.length ? (
            items.map((x, i) => (
              <Row
                key={`${x.id}-${i}`}
                first={i === 0}
                icon={ICON[x.type] ?? 'clock'}
                iconBg={palette.lilac}
                title={x.action}
                meta={[x.detail, `${x.admin} · ${dayTime(x.at)}`].filter(Boolean).join('\n')}
                onPress={x.type === 'user' && x.target_id ? () => router.push(`/admin/person/${x.target_id}` as never) : x.type === 'ticket' && x.target_id ? () => router.push(`/admin/ticket/${x.target_id}` as never) : undefined}
              />
            ))
          ) : (
            <Empty icon="clock" text={query || type || days ? 'Nothing that matches.' : 'Nothing yet. Confirming payments, suspending accounts, removing content and answering tickets show up here.'} />
          )}
        </View>
      ) : null}
      {moreErr ? <Text style={a.err}>{moreErr}</Text> : null}
      {d && canMore ? (
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <PillButton label={moreBusy ? 'Loading…' : `Show more (${num(items.length)} of ${num(d.total)})`} tone="soft" disabled={moreBusy} onPress={() => void loadMore()} />
        </View>
      ) : null}
    </SettingsPage>
  );
}
