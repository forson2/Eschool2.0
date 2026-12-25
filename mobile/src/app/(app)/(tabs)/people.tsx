import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Chips, Empty, Problem, Row, SearchBox, Tag, s as a } from '@/components/admin/parts';
import { PillButton } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { font, palette, statusBar } from '@/constants/theme';
import { ROLE_WORD, ago, errText, num, type PeopleList, type PersonRow } from '@/lib/admin';
import { useSession } from '@/lib/session';

type Filter = '' | 'student' | 'teacher' | 'parent' | 'admin' | 'reported' | 'suspended' | 'inactive' | 'deactivated';
const ROLE_TONE = { student: 'blue', teacher: 'green', parent: 'amber', admin: 'red' } as const;

/**
 * Users (the old /admin-users): everyone, with search by name, email or ID and the old page's filters (learners,
 * teachers, parents, admins, reported, suspended, inactive 30 days, deactivated), 25 at a time. Opens the person.
 */
export default function People() {
  const { api, user } = useSession();
  const params = useLocalSearchParams<{ role?: string }>();
  const [filter, setFilter] = useState<Filter>((params.role as Filter) || '');
  const [q, setQ] = useState('');
  const [list, setList] = useState<PeopleList | null>(null);
  const [more, setMore] = useState<PersonRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(0);
  const [lastParam, setLastParam] = useState(params.role);
  // the Overview's "Learners" card opens this tab on that filter
  if (params.role !== lastParam) {
    setLastParam(params.role);
    setFilter((params.role as Filter) || '');
  }

  const query = (page: number) => {
    const p = new URLSearchParams({ sort: 'newest', page: String(page) });
    if (q.trim()) p.set('q', q.trim());
    if (['student', 'teacher', 'parent', 'admin'].includes(filter)) p.set('role', filter);
    else if (filter) p.set('status', filter);
    return `/api/admin/people?${p}`;
  };

  const load = async (page = 1) => {
    setBusy(true);
    try {
      const d = await api.old<PeopleList>(query(page));
      if (page === 1) {
        setList(d);
        setMore([]);
      } else {
        setList((x) => (x ? { ...x, page: d.page, pages: d.pages } : d));
        setMore((m) => [...m, ...d.people]);
      }
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(errText(e, 'load the people'));
    }
    setBusy(false);
  };
  // a short pause after typing before searching, as the old page did
  useEffect(() => {
    if (user?.role !== 'admin') return;
    const t = setTimeout(() => void load(1), q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, filter, user?.role]);

  if (user?.role !== 'admin') return null;
  const c = list?.counts ?? {};
  const people = [...(list?.people ?? []), ...more];

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Users" />
      <FlatList
        data={people}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load(1);
              setRefreshing(false);
            }}
            tintColor={palette.blue}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 12 }}>
            <Text style={a.muted}>
              {list ? `${num(c.all)} accounts · ${num(c.active7)} active this week · ${num(c.new7)} new this week · ${num(c.paid)} on a paid plan` : 'Everyone on Eschool.'}
            </Text>
            <SearchBox testID="people-search" value={q} onChange={setQ} placeholder="Search name, email or ID" />
            <Chips
              testPrefix="ppl"
              value={filter}
              onChange={setFilter}
              items={[
                { key: '', label: 'All', n: c.all },
                { key: 'student', label: 'Learners', n: c.student },
                { key: 'teacher', label: 'Teachers', n: c.teacher },
                { key: 'parent', label: 'Parents', n: c.parent },
                { key: 'admin', label: 'Admins', n: c.admin },
                { key: 'reported', label: 'Reported', n: c.reported ?? 0, red: true },
                { key: 'suspended', label: 'Suspended', n: c.suspended ?? 0 },
                { key: 'inactive', label: 'Inactive 30 days', n: c.inactive ?? 0 },
                { key: 'deactivated', label: 'Deactivated', n: c.deactivated ?? 0 },
              ]}
            />
            {error ? <Problem text={error} onRetry={() => void load(1)} /> : null}
          </View>
        }
        renderItem={({ item: p, index }) => (
          <View style={[styles.item, index === 0 && styles.top, index === people.length - 1 && styles.bottom]}>
            <Row
              first
              testID={`person-${p.id}`}
              avatar={{ url: p.avatar_url, name: p.name, id: p.id }}
              title={`${p.name}${p.id === list?.me ? ' (you)' : ''}`}
              meta={`${p.last_active ? `active ${ago(p.last_active, now)}` : 'never active'} · ${p.email}`}
              metaLines={1}
              right={
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Tag label={ROLE_WORD[p.role] ?? p.role} tone={ROLE_TONE[p.role] ?? 'grey'} />
                  {p.status === 'suspended' ? <Tag label="Suspended" tone="red" /> : p.status === 'deactivated' ? <Tag label="Deactivated" /> : p.reported ? <Tag label="Reported" tone="red" /> : p.plan_active ? <Tag label={p.plan === 'pro' ? 'Pro' : 'Basic'} tone="lilac" /> : null}
                </View>
              }
              onPress={() => router.push(`/admin/person/${p.id}` as never)}
              label={`${p.name}, ${ROLE_WORD[p.role] ?? p.role}`}
            />
          </View>
        )}
        ListEmptyComponent={list && !busy ? <Empty icon="users" text="No one matches. Try another search or filter." /> : busy ? <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} /> : undefined}
        ListFooterComponent={
          list && list.page < list.pages ? (
            <View style={{ alignItems: 'center', marginTop: 16 }}>
              <PillButton label={busy ? 'Loading…' : `Show more (${num(people.length)} of ${num(list.total)})`} tone="soft" disabled={busy} onPress={() => void load(list.page + 1)} />
            </View>
          ) : list?.total ? (
            <Text style={[a.muted, { textAlign: 'center', marginTop: 14 }]}>{num(list.total)} {list.total === 1 ? 'person' : 'people'}</Text>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  item: { backgroundColor: palette.surface, borderLeftWidth: 1, borderRightWidth: 1, borderColor: palette.line, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  top: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderTopColor: palette.line, overflow: 'hidden' },
  bottom: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20, borderBottomWidth: 1, overflow: 'hidden' },
  count: { fontFamily: font.textSemi },
});
