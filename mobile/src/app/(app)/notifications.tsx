import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { IconBadge, PillButton, timeAgo } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { fromFa } from '@/components/Icon';
import { font, palette, statusBar } from '@/constants/theme';
import type { Notification } from '@/lib/learner';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';
import { bgc, fgc } from '@/lib/appearance';

/** The old app's notification colours, as a soft background and a strong icon colour. */
const TONES: Record<string, [string, string]> = {
  blue: [bgc('#E8EFFE'), fgc('#2563EB')],
  green: [bgc('#E3F5F2'), fgc('#0F9F8F')],
  red: [bgc('#FCECEA'), fgc('#C8372D')],
  purple: [bgc('#F0EBFE'), fgc('#7C3AED')],
  orange: [bgc('#FFF1E2'), fgc('#D9730D')],
  yellow: [bgc('#FEF6DC'), fgc('#B7791F')],
  amber: [bgc('#FEF6DC'), fgc('#B7791F')],
};

/** Notifications, newest first (the old bell's list): tap to mark read; friend requests can be answered here. */
export default function Notifications() {
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const { api } = useSession();
  const [list, setList] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api
        .old<Notification[]>('/api/notifications')
        .then((l) => {
          setList(l);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load notifications.')),
    [api],
  );
  useEffect(() => {
    api
      .old<Notification[]>('/api/notifications')
      .then(setList)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Couldn’t load notifications.'));
  }, [api]);

  const markRead = (n: Notification) => {
    if (n.read) return;
    setList((l) => l?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? l);
    api.old(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
  };

  const readAll = async () => {
    tap('light');
    setList((l) => l?.map((x) => ({ ...x, read: true })) ?? l);
    await api.old('/notifications/read-all', { method: 'POST' }).catch(() => {});
  };

  const respond = async (n: Notification, action: 'accept' | 'decline') => {
    try {
      const d = await api.old<{ success: boolean; message?: string }>(`/api/friend-requests/${n.ref_id}/respond`, { method: 'POST', body: { action } });
      if (!d.success) throw new ApiError(400, d.message || 'Couldn’t answer this request.');
      tap('success');
      setList((l) => l?.map((x) => (x.id === n.id ? { ...x, read: true, request_status: action === 'accept' ? 'accepted' : 'declined' } : x)) ?? l);
      api.old(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
    } catch (e) {
      tap('error');
      setError(e instanceof ApiError ? e.message : 'Couldn’t answer this request.');
    }
  };

  const unread = list?.filter((n) => !n.read).length ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader
        title="Notifications"
        right={unread ? <PillButton label="Mark all as read" tone="soft" onPress={readAll} /> : undefined}
      />
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {!list && !error ? <ActivityIndicator color={palette.blue} style={{ marginTop: 40 }} /> : null}
      {list ? (
        <FlatList
          data={list}
          keyExtractor={(n) => String(n.id)}
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 24 + fabRoom, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <IconBadge name="bell" size={60} />
              <Text style={styles.emptyTitle}>You’re all caught up</Text>
              <Text style={styles.emptyText}>Friend requests, rewards and news from Eschool will show up here.</Text>
            </View>
          }
          renderItem={({ item: n, index }) => {
            const [bg, fg] = TONES[n.color ?? ''] ?? TONES.blue;
            const pending = n.action === 'friend_request' && n.request_status === 'pending';
            const label = [n.read ? '' : 'Unread.', n.title, n.message, timeAgo(n.time)]
              .filter(Boolean)
              .map((x) => (/[.!?]$/.test(x) ? x : `${x}.`))
              .join(' ');
            // a card with Accept / Decline isn't itself a button (answering it marks it read)
            const Card = pending ? View : Pressable;
            return (
              <Animated.View entering={FadeIn.duration(240).delay(Math.min(index, 8) * 30)}>
                <Card
                  {...(pending
                    ? { style: [styles.item, !n.read && styles.unread] }
                    : {
                        onPress: () => markRead(n),
                        accessibilityRole: 'button' as const,
                        accessibilityLabel: label,
                        style: ({ pressed }: { pressed: boolean }) => [styles.item, !n.read && styles.unread, pressed && { opacity: 0.85 }],
                      })}
                >
                  <IconBadge name={fromFa(n.icon)} color={fg} bg={bg} size={42} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.title, !n.read && { fontFamily: font.textHeavy }]} numberOfLines={2}>
                        {n.title}
                      </Text>
                      {!n.read ? <View style={styles.dot} /> : null}
                    </View>
                    {n.message ? <Text style={styles.message}>{n.message}</Text> : null}
                    <Text style={styles.time}>{timeAgo(n.time)}</Text>
                    {pending ? (
                      <View style={styles.actions}>
                        <PillButton label="Accept" onPress={() => respond(n, 'accept')} />
                        <PillButton label="Decline" tone="quiet" onPress={() => respond(n, 'decline')} />
                      </View>
                    ) : n.action === 'friend_request' && n.request_status && n.request_status !== 'pending' ? (
                      <Text style={[styles.time, { color: n.request_status === 'accepted' ? palette.teal : palette.inkMuted, marginTop: 6 }]}>
                        {n.request_status === 'accepted' ? 'You are now friends' : n.request_status === 'declined' ? 'Declined' : 'Cancelled'}
                      </Text>
                    ) : null}
                    {n.from_user_id ? (
                      <Pressable
                        onPress={() => router.push({ pathname: '/profile/[id]', params: { id: String(n.from_user_id) } })}
                        accessibilityRole="link"
                        hitSlop={8}
                        style={{ marginTop: 6, alignSelf: 'flex-start' }}
                        testID={`view-profile-${n.id}`}
                      >
                        <Text style={styles.viewProfile}>View profile</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </Card>
              </Animated.View>
            );
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  viewProfile: { fontFamily: font.textBold, fontSize: 13.5, color: palette.blue },
  error: { marginHorizontal: 24, marginBottom: 10, padding: 12, borderRadius: 12, backgroundColor: palette.dangerSoft, color: palette.danger, fontFamily: font.textMedium },
  item: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  unread: { borderColor: '#C9D7FB', backgroundColor: '#FAFCFF' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: palette.blue, marginTop: 6 },
  message: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 3 },
  time: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkFaint, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 32, paddingBottom: 80 },
  emptyTitle: { fontFamily: font.display, fontSize: 22, color: palette.ink, marginTop: 6 },
  emptyText: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkMuted, textAlign: 'center' },
});
