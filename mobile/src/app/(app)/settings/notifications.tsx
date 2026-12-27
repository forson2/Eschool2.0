import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Group, PageState, SettingsPage, SmallButton, ToggleRow, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import { notifTitle, type NotifPrefs } from '@/lib/settings';

export default function NotificationSettings() {
  const { api } = useSession();
  const load = useCallback(() => api.old<NotifPrefs>('/api/notification-prefs'), [api]);
  const q = useQueryLike(load);
  const [prefs, setPrefs] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState<'read' | 'clear' | null>(null);
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();
  const shown = prefs ?? q.data?.prefs ?? {};

  /** Switches at once; goes back if the server says no. */
  const flip = async (key: string, on: boolean) => {
    const before = { ...shown };
    setPrefs({ ...shown, [key]: on });
    try {
      const d = await api.old<NotifPrefs>('/api/notification-prefs', { method: 'POST', body: { [key]: on } });
      setPrefs(d.prefs);
    } catch (e) {
      setPrefs(before);
      toast.show(e instanceof Error ? e.message : 'That could not be saved.', true);
    }
  };

  const inbox = async (kind: 'read' | 'clear') => {
    if (kind === 'clear') {
      const a = await confirm({ title: 'Clear read notifications?', message: 'Notifications you have already read are deleted. Unread ones stay.', confirm: 'Clear them', danger: true });
      if (!a.ok) return;
    }
    setBusy(kind);
    try {
      const r = await api.old<{ deleted?: number }>(kind === 'read' ? '/notifications/read-all' : '/notifications/clear-read', { method: 'POST' });
      toast.show(kind === 'read' ? 'All marked as read' : `${r.deleted ?? 0} cleared`);
      await q.reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title="Notifications" refreshing={q.loading && !!q.data} onRefresh={q.reload}>
        {!q.data ? (
          <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <View style={styles.inbox}>
              <View style={styles.stat}>
                <Text style={styles.statNum}>{q.data.unread}</Text>
                <Text style={styles.statLabel}>unread</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.stat}>
                <Text style={styles.statNum}>{q.data.total}</Text>
                <Text style={styles.statLabel}>in total</Text>
              </View>
              <View style={{ flex: 1, alignItems: 'flex-end', gap: 8 }}>
                <SmallButton title="Mark all read" icon="check" busy={busy === 'read'} onPress={() => inbox('read')} />
                <SmallButton title="Clear read" icon="trash" danger busy={busy === 'clear'} onPress={() => inbox('clear')} />
              </View>
            </View>

            <Group title="Tell me when" footer="Important things about your account and your safety always reach you, whatever you choose here.">
              {q.data.categories.map((c) => (
                <ToggleRow key={c.key} title={notifTitle(c.key)} desc={c.desc} value={!!shown[c.key]} onChange={(on) => flip(c.key, on)} />
              ))}
            </Group>
          </Animated.View>
        )}
      </SettingsPage>
      {confirmSheet}
      {toast.element}
    </>
  );
}

const styles = StyleSheet.create({
  inbox: {
    flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, borderRadius: 16,
    backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent',
  },
  stat: { alignItems: 'flex-start' },
  statNum: { ...type.title, fontSize: 32, lineHeight: 36 },
  statLabel: { fontFamily: font.textSemi, fontSize: 12.5, color: palette.inkMuted, letterSpacing: 0.3 },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: palette.lineStrong },
});
