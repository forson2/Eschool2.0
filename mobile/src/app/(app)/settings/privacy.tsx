import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { ChoiceRow, Group, NavRow, PageState, SettingsPage, ToggleRow, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, statusBar } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import { exportData, LOCK_DOWN, MESSAGES_FROM, PROFILE_PARTS, VISIBILITY, type Privacy, type PrivacyData } from '@/lib/settings';

/** A parent's choices, as on the old parent Settings page (their own children can always see and message them). */
const PARENT_VIS: [Privacy['profile_visibility'], string, string][] = [
  ['everyone', 'Everyone', 'Anyone signed in to Eschool.'],
  ['teachers', 'Teachers', 'Teachers, plus your own children.'],
  ['private', 'Only my children', 'Nobody else can open your profile.'],
];
/** A teacher's choices, as on the old teacher Settings page. */
const TEACHER_VIS: [Privacy['profile_visibility'], string, string][] = [
  ['everyone', 'Everyone', 'Learners, parents and teachers. Recommended.'],
  ['teachers', 'Teachers only', "Other teachers. Learners and parents can't open it."],
  ['private', 'Only me', 'Nobody else can open your profile.'],
];
const TEACHER_VIS_SAVED: Record<string, string> = {
  everyone: 'Learners, parents and teachers can see your profile.',
  teachers: "Only other teachers can see your profile. Parents can't find you to hire you.",
  private: 'Your profile is hidden from everyone else.',
};
const TEACHER_MSG: [Privacy['messages_from'], string, string][] = [
  ['everyone', 'Everyone', 'Learners, parents and teachers.'],
  ['following', 'People I follow', 'Plus teachers.'],
  ['teachers', 'Teachers only', 'Plus people you messaged first.'],
];
const PARENT_MSG: [Privacy['messages_from'], string, string][] = [
  ['everyone', 'Everyone', 'Anyone on Eschool.'],
  ['following', 'People I follow', 'Plus teachers and your children.'],
  ['teachers', 'Teachers only', 'Plus your children.'],
];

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
  const role = q.data?.role ?? user?.role;
  const teacher = role === 'teacher';
  const parent = role === 'parent' || teacher;   // grown-ups' choices (the teacher's wording below)
  const copy = teacher
    ? {
        lead: "These choices are checked on Eschool's servers and save straight away. Learners in your live classes still see your name while the class runs.",
        vis: TEACHER_VIS, visFoot: 'Your profile is where parents decide to hire you and learners find your resources.',
        msg: TEACHER_MSG, msgFoot: 'Other teachers can always message you, and anyone you messaged first can reply.',
        search: 'Learners and parents can find you by name to follow you or ask about lessons.',
      }
    : {
        lead: "These choices are checked on Eschool's servers and save straight away. Your own children can always see and message you.",
        vis: PARENT_VIS, visFoot: 'Your linked children can always open it.',
        msg: PARENT_MSG, msgFoot: 'Teachers and your own children can always reach you.',
        search: 'Teachers can find you by name to message you about your child.',
      };
  const exportRow = (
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
  );

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title={parent ? 'Privacy & data' : 'Privacy & safety'} refreshing={q.loading && !!q.data} onRefresh={q.reload}>
        {!pv ? (
          <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
        ) : parent ? (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Text style={styles.lead}>{copy.lead}</Text>
            <Group title="Who can see your profile" footer={copy.visFoot}>
              {copy.vis.map(([k, label, desc]) => (
                <ChoiceRow key={k} title={label} desc={desc} selected={pv.profile_visibility === k} onPress={() => change({ profile_visibility: k }, teacher ? TEACHER_VIS_SAVED[k] : 'Saved.')} />
              ))}
            </Group>
            <Group title="Who can message and call you" footer={copy.msgFoot}>
              {copy.msg.map(([k, label, desc]) => (
                <ChoiceRow key={k} title={label} desc={desc} selected={pv.messages_from === k} onPress={() => change({ messages_from: k }, 'Saved.')} />
              ))}
              <ToggleRow title="Show me in people search" desc={copy.search} value={pv.searchable} onChange={(on) => change({ searchable: on }, 'Saved.')} />
            </Group>
            <Group title="Your data" footer="What Eschool keeps about you, and a copy you can take with you.">
              {exportRow}
            </Group>
          </Animated.View>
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
              {exportRow}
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
  lead: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft, marginBottom: 6, marginHorizontal: 4 },
  note: { flexDirection: 'row', gap: 8, marginTop: 22, marginHorizontal: 4 },
  noteText: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 19, color: palette.inkMuted, flex: 1 },
});
