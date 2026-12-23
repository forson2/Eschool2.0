import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { tap } from '@/components/auth/Buttons';
import { Avatar, IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon } from '@/components/Icon';
import { font, palette, radii, type } from '@/constants/theme';
import { conversations, searchPeople, shortTime, type Conversation, type Person } from '@/lib/messages';
import { useSession } from '@/lib/session';

/** Chats with friends and teachers (the website's Messages page): recent chats, and search to start a new one. */
export default function Messages() {
  const { api } = useSession();
  const reduce = useReducedMotion();
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ q: string; people: Person[] } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(
    () =>
      conversations(api)
        .then((c) => {
          setList(c.filter((x) => x.id > 0));
          setError(null);
        })
        .catch(() => setError('Couldn’t load your chats. Pull down to try again.')),
    [api],
  );
  // when the tab opens, then every 15 seconds while it's open
  useFocusEffect(
    useCallback(() => {
      load();
      const h = setInterval(load, 15000);
      return () => clearInterval(h);
    }, [load]),
  );

  // the website searches once 2 letters are typed
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const id = ++latest.current;
    const t = setTimeout(() => {
      searchPeople(api, term)
        .then((r) => id === latest.current && setResults({ q: term, people: Array.isArray(r) ? r : [] }))
        .catch(() => id === latest.current && setResults({ q: term, people: [] }));
    }, 300);
    return () => clearTimeout(t);
  }, [term, api]);
  // results only for what's typed now (fewer than 2 letters shows the chats again)
  const found = term.length >= 2 ? (results?.q === term ? results.people : (results?.people ?? null)) : null;

  const open = (id: number) => {
    tap('light');
    setQ('');   // back from the chat, the chat list shows again
    router.push({ pathname: '/chat/[id]', params: { id: String(id) } });
  };

  const header = (
    <View>
      <View style={styles.search}>
        <Icon name="search" size={19} color={palette.inkMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search people by name"
          placeholderTextColor={palette.inkFaint}
          autoCorrect={false}
          style={styles.searchInput}
          accessibilityLabel="Search people by name"
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Icon name="xCircle" size={19} color={palette.inkFaint} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.hint}>You can find people who are allowed to message you: friends, teachers and family.</Text>
      <Text style={[type.overline, { paddingHorizontal: 20, marginTop: 18, marginBottom: 6 }]}>{found ? 'PEOPLE' : 'RECENT CHATS'}</Text>
    </View>
  );

  const data: (Conversation | Person)[] = found ?? list ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader back={false} title="Messages" />
      {error && !list ? (
        <View style={styles.center}>
          <Text style={styles.muted}>{error}</Text>
          <PillButton label="Try again" tone="soft" onPress={load} />
        </View>
      ) : !list ? (
        <ActivityIndicator color={palette.blue} style={{ marginTop: 48 }} />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(x) => String(x.id)}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={palette.blue}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: 32 }}
          renderItem={({ item, index }) => {
            const c = item as Conversation;
            const isChat = !found;
            return (
              <Animated.View entering={reduce ? FadeIn.duration(120) : FadeInDown.delay(Math.min(index, 8) * 30).springify().dampingRatio(1)}>
                <Pressable
                  onPress={() => open(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={isChat ? `${c.name}. ${c.unread ? `${c.unread} unread. ` : ''}${c.lastMessage ?? ''}` : `Message ${item.name}`}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: '#EFECE4' }]}
                >
                  <Avatar url={item.avatar_url} initials={item.avatar} id={item.id} size={50} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.between}>
                      <Text style={[styles.name, isChat && c.unread ? { fontFamily: font.textHeavy } : null]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {isChat ? <Text style={[styles.time, c.unread ? { color: palette.blue, fontFamily: font.textBold } : null]}>{shortTime(c.lastTimestamp)}</Text> : null}
                    </View>
                    <View style={styles.between}>
                      <Text style={[styles.last, isChat && c.unread ? { color: palette.ink, fontFamily: font.textSemi } : null]} numberOfLines={1}>
                        {isChat ? (c.lastMessage ?? '') : capitalise((item as Person).role ?? '')}
                      </Text>
                      {isChat && c.unread ? (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{c.unread > 99 ? '99+' : c.unread}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              </Animated.View>
            );
          }}
          ListEmptyComponent={
            <Surface style={styles.empty}>
              <IconBadge name={found ? 'search' : 'message'} size={52} />
              <Text style={styles.emptyTitle}>{found ? 'No one found' : 'No chats yet'}</Text>
              <Text style={styles.emptyText}>
                {found
                  ? 'Only people who allow you to message them show up. Add them as a friend first.'
                  : 'Search for a friend or teacher above to start chatting. Activities you share with friends show up here too.'}
              </Text>
            </Surface>
          }
        />
      )}
    </View>
  );
}

const capitalise = (s: string) => (s === 'student' ? 'Learner' : s ? s[0].toUpperCase() + s.slice(1) : '');

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 14, padding: 32 },
  muted: { ...type.body, textAlign: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, height: 50, paddingHorizontal: 16,
    borderRadius: radii.field, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
  },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 16, color: palette.ink, height: '100%', outlineStyle: 'none' } as object,
  hint: { ...type.small, paddingHorizontal: 20, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { flex: 1, fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  time: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  last: { flex: 1, fontFamily: font.text, fontSize: 14.5, color: palette.inkMuted },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 7, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.textBold, fontSize: 12, color: '#fff' },
  empty: { marginHorizontal: 20, marginTop: 10, alignItems: 'center', padding: 28, gap: 6 },
  emptyTitle: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink, marginTop: 10, textAlign: 'center' },
  emptyText: { ...type.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center' },
});
