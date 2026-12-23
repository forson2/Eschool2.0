import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ROLE_LABELS, type Dashboard } from '@eschool/shared';
import { useCallback } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Alert, Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { useQueryLike } from '@/lib/use-query-like';

/** Home for teachers, parents and admins until their parts are moved (learners have LearnerHome). */
export function RoleHome() {
  const { user, api, signOutEverywhere } = useSession();
  const load = useCallback(() => api.dashboard(), [api]);
  const { data, error, loading, reload } = useQueryLike<Dashboard>(load);

  if (!user) return null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <StatusBar style="dark" />
      <View style={h.header}>
        <View style={{ flex: 1 }}>
          <Text style={h.name}>{user.firstname} {user.lastname}</Text>
          <Text style={h.meta}>{ROLE_LABELS[user.role]} · {user.plan} plan</Text>
        </View>
        <Button title="Settings" variant="outline" onPress={() => router.push('/settings')} />
      </View>

      <FlatList
        data={data?.sections ?? []}
        keyExtractor={(x) => x.key}
        numColumns={2}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={h.list}
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={reload} />}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={h.greeting}>{data?.greeting ?? `Hello, ${user.firstname}`} 👋</Text>
            <Text style={h.meta}>Your {ROLE_LABELS[user.role].toLowerCase()} dashboard</Text>
            {error && <View style={{ marginTop: 12 }}><Alert>{error}</Alert></View>}
            {loading && !data && <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />}
          </View>
        }
        renderItem={({ item }) => (
          <View style={h.card}>
            <Text style={h.cardTitle}>{item.label}</Text>
            <Text style={h.cardNote}>Coming in a later part</Text>
          </View>
        )}
        ListFooterComponent={
          data ? <Button title="Sign out on all devices" variant="link" onPress={signOutEverywhere} /> : undefined
        }
      />
    </SafeAreaView>
  );
}

const h = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  name: { fontSize: 16, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  list: { padding: 20, gap: 12 },
  greeting: { fontSize: 26, fontWeight: '700', color: colors.ink },
  card: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 16,
    minHeight: 84,
  },
  cardTitle: { fontWeight: '600', color: colors.ink, fontSize: 15 },
  cardNote: { fontSize: 12, color: colors.muted, marginTop: 4 },
});
