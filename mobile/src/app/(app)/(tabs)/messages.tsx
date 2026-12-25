import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { AdminInbox } from '@/components/admin/AdminInbox';
import { GroupCallSheet } from '@/components/calls/GroupCallSheet';
import { tap } from '@/components/auth/Buttons';
import { Avatar, IconBadge, PillButton, Surface } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { font, palette, statusBar, type } from '@/constants/theme';
import { conversations, searchPeople, shortTime, type Conversation, type Person } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc } from '@/lib/appearance';

type Quick = { id: number; name: string; group: 'child' | 'teacher' | string; note: string; avatar_url: string | null };

/**
 * Chats with friends and teachers (the website's Messages page): recent chats, and search to start a new one.
 * A parent also sees their quick contacts first, as on the old parent Messages page: their children and the
 * teachers they hired.
 */
/** Admins get the help-desk inbox here (the old admin Messages page); everyone else their chats. */
export default function MessagesTab() {
  const { user } = useSession();
  return user?.role === 'admin' ? <AdminInbox /> : <Messages />;
}

function Messages() {
  const fabRoom = useFabRoom();
  const { api, user } = useSession();
  const [quick, setQuick] = useState<Quick[]>([]);
  const reduce = useReducedMotion();
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ q: string; people: Person[] } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [groupCall, setGroupCall] = useState(false);
  const latest = useRef(0);

  const isParent = user?.role === 'parent';
  const load = useCallback(
    () => {
      if (isParent) api.old<{ contacts: Quick[] }>('/api/parent/quick-contacts').then((r) => setQuick(r.contacts ?? [])).catch(() => {});
      return conversations(api)
        .then((c) => {
          setList(c.filter((x) => x.id > 0));
          setError(null);
        })
        .catch(() => setError('Couldn’t load your chats. Pull down to try again.'));
    },
    [api, isParent],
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
      <Text style={styles.hint}>Friends, teachers and family who can message you.</Text>
      {isParent && quick.length && !found ? (
        <>
          <Text style={[type.overline, { paddingHorizontal: 20, marginTop: 18, marginBottom: 8 }]}>Quick contacts</Text>
          <View style={styles.quick}>
            {quick.map((c) => (
              <Pressable
                key={`${c.group}-${c.id}`}
                testID="quick-contact"
                onPress={() => open(c.id)}
                accessibilityRole="button"
                accessibilityLabel={`Message ${c.name}, ${c.note}`}
                style={({ pressed }) => [styles.quickItem, pressed && { opacity: 0.8 }]}
              >
                <Avatar url={c.avatar_url} initials={c.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()} id={c.id} size={52} />
                <Text style={styles.quickName} numberOfLines={1}>{c.name.split(' ')[0]}</Text>
                <Text style={styles.quickNote} numberOfLines={1}>{c.note}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.listHead}>{found ? 'People' : 'Recent chats'}</Text>
    </View>
  );

  const data: (Conversation | Person)[] = found ?? list ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader
        back={false}
        title="Messages"
        right={
          // learners and teachers can start a group call here, as on their old Messages pages
          user?.role === 'student' || user?.role === 'teacher' ? (
            <Pressable
              testID="group-call"
              onPress={() => {
                tap('light');
                setGroupCall(true);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Group call"
              style={({ pressed }) => [styles.callBtn, pressed && { backgroundColor: palette.blueSoft }]}
            >
              <Icon name="users" size={18} color={palette.blue} stroke={2.1} />
              <Text style={styles.callText}>Group call</Text>
            </Pressable>
          ) : undefined
        }
      />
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
          contentContainerStyle={{ paddingBottom: 32 + fabRoom }}
          renderItem={({ item, index }) => {
            const c = item as Conversation;
            const isChat = !found;
            return (
              <Animated.View entering={reduce ? FadeIn.duration(120) : FadeInDown.delay(Math.min(index, 8) * 30).springify().dampingRatio(1)}>
                <Pressable
                  onPress={() => open(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={isChat ? `${c.name}. ${c.unread ? `${c.unread} unread. ` : ''}${c.lastMessage ?? ''}` : `Message ${item.name}`}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: bgc('#F7F9FC') }]}
                >
                  <Avatar url={item.avatar_url} initials={item.avatar} id={item.id} size={48} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.between}>
                      <Text style={[styles.name, isChat && c.unread ? { fontFamily: font.textHeavy } : null]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {isChat ? <Text style={[styles.time, c.unread ? { color: palette.blue, fontFamily: font.textBold } : null]}>{shortTime(c.lastTimestamp)}</Text> : null}
                    </View>
                    <View style={styles.between}>
                      {isChat ? (
                        <LastLine text={c.lastMessage ?? ''} bold={!!c.unread} />
                      ) : (
                        <Text style={styles.last} numberOfLines={1}>{capitalise((item as Person).role ?? '')}</Text>
                      )}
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
      <GroupCallSheet open={groupCall} onClose={() => setGroupCall(false)} />
    </View>
  );
}

/** The last message, with a small icon in place of a leading 📞 / 📎 / 🎤 / 📷. */
const LEAD: [string, IconName][] = [['📞', 'phone'], ['📹', 'video'], ['📎', 'paperclip'], ['🎤', 'mic'], ['📷', 'image'], ['🖼️', 'image']];
function LastLine({ text, bold }: { text: string; bold: boolean }) {
  let t = text;
  let icon: IconName | null = null;
  for (const [e, ic] of LEAD) {
    const i = t.indexOf(e);
    if (i !== -1 && i < 8) {
      icon = ic;
      t = (t.slice(0, i) + t.slice(i + e.length)).replace(/\s{2,}/g, ' ').replace(/:\s+/, ': ');
      break;
    }
  }
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      {icon ? <Icon name={icon} size={14} color={bold ? palette.ink : palette.inkMuted} stroke={2} /> : null}
      <Text style={[styles.last, bold && { color: palette.ink, fontFamily: font.textSemi }]} numberOfLines={1}>
        {t.trim()}
      </Text>
    </View>
  );
}

const capitalise = (s: string) => (s === 'student' ? 'Learner' : s ? s[0].toUpperCase() + s.slice(1) : '');

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 14, padding: 32 },
  muted: { ...type.body, textAlign: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, height: 52, paddingHorizontal: 16,
    borderRadius: 26, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
  },
  callBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  callText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  listHead: { fontFamily: font.textBold, fontSize: 15, color: palette.ink, paddingHorizontal: 20, marginTop: 22, marginBottom: 2 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 16, color: palette.ink, height: '100%', outlineStyle: 'none' } as object,
  hint: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, paddingHorizontal: 24, marginTop: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 20, marginTop: 10, paddingHorizontal: 14, paddingVertical: 13,
    borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
  },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { flex: 1, fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  time: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted },
  last: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkMuted },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 7, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.textBold, fontSize: 12, color: '#fff' },
  empty: { marginHorizontal: 20, marginTop: 10, alignItems: 'center', padding: 28, gap: 6 },
  emptyTitle: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink, marginTop: 10, textAlign: 'center' },
  emptyText: { ...type.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center' },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 20 },
  quickItem: { width: 84, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  quickName: { fontFamily: font.textBold, fontSize: 13, color: palette.ink, maxWidth: 76 },
  quickNote: { fontFamily: font.textMedium, fontSize: 11, color: palette.inkMuted, maxWidth: 76 },
});
