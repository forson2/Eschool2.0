import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { ChoiceRow, Group, NavRow, PageState, SettingsPage, ToggleRow, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import { exportData, LOCK_DOWN, MESSAGES_FROM, PROFILE_PARTS, VISIBILITY, type Privacy, type PrivacyData } from '@/lib/settings';

export default function PrivacySettings() {
  const { api, user, freshToken } = useSession();
  const load = useCallback(() => api.old<PrivacyData>('/api/privacy'), [api]);
  const q = useQueryLike(load);
  const [local, setLocal] = useState<Privacy | null>(null);
  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();
  const pv = local ?? q.data?.privacy;
  const learner = (q.data?.role ?? user?.role ?? 'student') === 'student';

  /** Changes at once; goes back if the server says no (it has the last word, e.g. on who may message learners). */
  const change = async (patch: Partial<Privacy>, said?: string) => {
    if (!pv) return;
    const before = pv;
    setLocal({ ...pv, ...patch });
    try {
      const d = await api.old<PrivacyData>('/api/privacy', { method: 'POST', body: patch });
      setLocal(d.privacy);
      if (said) toast.show(said);
    } catch (e) {
      setLocal(before);
      toast.show(e instanceof Error ? e.message : 'That could not be saved.', true);
    }
  };

  const isPrivate = pv?.profile_visibility === 'private';

  return (
    <>
      <StatusBar style="dark" />
      <SettingsPage title="Privacy & safety" refreshing={q.loading && !!q.data} onRefresh={q.reload}>
        {!pv ? (
          <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Group title="Who can open your profile">
              {VISIBILITY.map(([k, label, desc]) => (
                <ChoiceRow key={k} title={label} desc={desc} selected={pv.profile_visibility === k} onPress={() => change({ profile_visibility: k })} />
              ))}
            </Group>

            <Group
              title="What people see on your profile"
              footer={isPrivate ? 'Your profile is set to "Only me", so nobody else can open it. These choices apply if you open it up again.' : undefined}
            >
              {PROFILE_PARTS.map(([k, label, desc]) => (
                <ToggleRow key={k} title={label} desc={desc} value={pv[k] !== false} onChange={(on) => change({ [k]: on })} />
              ))}
            </Group>

            <Group title="Leaderboard and search">
              <ToggleRow
                title="Show me on the leaderboard"
                desc="Turn off to hide your name and EP from other learners on the monthly leaderboard. You still earn EP and achievements."
                value={pv.show_on_leaderboard}
                onChange={(on) => change({ show_on_leaderboard: on })}
              />
              <ToggleRow
                title="Let people find me in search"
                desc="When off, you won't show up when others search for learners or people to message. Your friends can still find you."
                value={pv.searchable}
                onChange={(on) => change({ searchable: on })}
              />
            </Group>

            <Group title="Who can message you" footer={learner ? 'For your safety, learners can only get messages from friends, teachers and parents.' : undefined}>
              {MESSAGES_FROM.filter(([k]) => !(learner && k === 'everyone')).map(([k, label, desc]) => (
                <ChoiceRow key={k} title={label} desc={desc} selected={pv.messages_from === k} onPress={() => change({ messages_from: k })} />
              ))}
            </Group>

            <Group title="Quick actions">
              <NavRow
                testID="lock-down"
                icon="lock"
                color={palette.ink}
                title="Make my account private"
                value="Only teachers and parents can see or message you"
                chevron={false}
                onPress={async () => {
                  const a = await confirm({
                    title: 'Make your account private?',
                    message: 'Only teachers and your parents can open your profile or message you, and you leave the leaderboard and search. You can change each one again later.',
                    confirm: 'Make it private',
                  });
                  if (a.ok) await change(LOCK_DOWN, 'Your account is now private');
                }}
              />
              {learner ? <NavRow icon="family" color="#C2255C" title="Parents & guardians" value="What your parents can see" onPress={() => router.push('/settings/parents')} /> : null}
              <NavRow
                testID="export"
                icon="download"
                color={palette.teal}
                title={exporting ? 'Preparing your data…' : 'Download my data'}
                value="A copy of everything Eschool keeps about you"
                chevron={false}
                onPress={async () => {
                  if (exporting) return;
                  setExporting(true);
                  try {
                    await exportData(api, freshToken, API_URL);
                    toast.show('Your data is ready');
                  } catch (e) {
                    toast.show(e instanceof Error ? e.message : 'Please try again.', true);
                  } finally {
                    setExporting(false);
                  }
                }}
              />
            </Group>

            <View style={styles.note}>
              <Icon name="shield" size={15} color={palette.inkMuted} />
              <Text style={styles.noteText}>You, Eschool’s admins and your linked parents can always see your whole profile.</Text>
            </View>
          </Animated.View>
        )}
      </SettingsPage>
      {confirmSheet}
      {toast.element}
    </>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', gap: 8, marginTop: 22, marginHorizontal: 4 },
  noteText: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 19, color: palette.inkMuted, flex: 1 },
});
