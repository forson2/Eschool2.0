import type { LearnerShell } from '@eschool/shared';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useDerivedValue, withSpring } from 'react-native-reanimated';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { AccountsGroup } from '@/components/settings/Accounts';
import { Group, NavRow, ROW_PRESSED, SettingsPage, ToggleRow, useConfirm } from '@/components/settings/kit';
import { font, isDark, motion, palette, statusBar, type } from '@/constants/theme';
import { useNotesButton } from '@/lib/notes';
import { useSession } from '@/lib/session';
import {
  CAREER_AREAS,
  labelOf,
  loadDetails,
  VISIBILITY,
  type Details,
  type NotifPrefs,
  type PrivacyData,
  type Security,
} from '@/lib/settings';
import { screenMode, TEXT_SIZES, textSize } from '@/lib/appearance';

type Hub = {
  shell: LearnerShell | null;
  details: Details | null;
  security: Security | null;
  privacy: PrivacyData | null;
  notifs: NotifPrefs | null;
};

const settled = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : null);

/** Settings: who you are at the top, how safe the account is, then each area in its own group. */
/** Also the Profile tab (`tab`: no back button, and room for the tab bar). */
export function SettingsHome({ tab = false }: { tab?: boolean }) {
  const { api, user, signOut } = useSession();
  const [hub, setHub] = useState<Hub | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { confirm, element: confirmSheet } = useConfirm();
  const learner = (user?.role ?? 'student') === 'student';
  const [notesOn, setNotesOn] = useNotesButton(user?.id);

  const load = useCallback(async () => {
    const [shell, details, security, privacy, notifs] = await Promise.allSettled([
      api.learnerShell(),
      loadDetails(api).then((d) => d.details),
      api.old<Security>('/api/account/security'),
      api.old<PrivacyData>('/api/privacy'),
      api.old<NotifPrefs>('/api/notification-prefs'),
    ]);
    setHub({ shell: settled(shell), details: settled(details), security: settled(security), privacy: settled(privacy), notifs: settled(notifs) });
  }, [api]);

  // read again whenever the page shows (after a change on a page below)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const d = hub?.details;
  const sec = hub?.security;
  const pv = hub?.privacy;
  const notifOn = hub?.notifs ? hub.notifs.categories.filter((c) => hub.notifs!.prefs[c.key]).length : null;
  const notifAll = hub?.notifs?.categories.length ?? 0;
  const waiting = (pv?.requests.length ?? 0) + (pv?.parents.reduce((n, p) => n + (p.pending.length ? 1 : 0), 0) ?? 0);
  const name = `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim();

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage
        title={tab ? 'Profile' : 'Settings'}
        back={!tab}
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true);
          await load().finally(() => setRefreshing(false));
        }}
      >
        <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
          {/* who you are */}
          <Pressable
            testID="identity"
            onPress={() => {
              tap('light');
              router.push('/settings/profile');
            }}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${user?.email}. Edit your details`}
            style={({ pressed }) => [styles.identity, pressed && { backgroundColor: ROW_PRESSED }]}
          >
            <Avatar url={hub?.shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={64} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{name || 'Your account'}</Text>
              <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
              <View style={styles.metaRow}>
                {[sec?.details.eschool_id, sec?.details.role, sec ? `${sec.details.plan} plan` : null].filter(Boolean).map((m) => (
                  <View key={m} style={styles.meta}>
                    <Text style={styles.metaText}>{m}</Text>
                  </View>
                ))}
              </View>
            </View>
            <Icon name="pen" size={18} color={palette.inkFaint} />
          </Pressable>

          {/* how safe the account is */}
          {sec ? <Protection score={sec.score} total={sec.total} next={sec.checks.find((c) => !c.ok)?.label} /> : null}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).springify().dampingRatio(1)}>
          {learner ? (
            <Group title="Learning">
              <NavRow testID="row-progress" icon="chart" color={palette.teal} title="Progress & grades" value="Grades, EP goal, streaks and study time" onPress={() => router.navigate('/progress')} />
            </Group>
          ) : null}

          <Group title="You">
            {learner ? (
              <NavRow testID="row-open-profile" icon="user" color="#6550C4" title="Open my profile" value="What others see: your badge, friends, progress and career" onPress={() => router.push('/profile')} />
            ) : null}
            <NavRow
              testID="row-profile"
              icon="user"
              color={palette.blue}
              title="Personal details"
              value={d ? [d.grade_level, d.school].filter(Boolean).join(' · ') || 'Add your grade and school' : null}
              onPress={() => router.push('/settings/profile')}
            />
            {learner ? (
              <NavRow
                testID="row-career"
                icon="rocket"
                color="#D9480F"
                title="Learning & career"
                value={d ? d.dream_career || labelOf(CAREER_AREAS, d.career_area) || 'Tell us your dream career' : null}
                onPress={() => router.push('/settings/career')}
              />
            ) : null}
          </Group>

          {learner ? <AccountsGroup /> : null}

          <Group title="Preferences">
            <NavRow
              testID="row-appearance"
              icon={isDark ? 'moon' : 'sun'}
              color="#6550C4"
              title="Appearance"
              value={`${TEXT_SIZES.find((t) => t.key === textSize)!.label} text · ${screenMode === 'system' ? 'Auto screen' : screenMode === 'dark' ? 'Dark screen' : 'Light screen'}`}
              onPress={() => router.push('/settings/appearance')}
            />
            <NavRow
              testID="row-notifications"
              icon="bell"
              color="#E8590C"
              title="Notifications"
              value={notifOn === null ? null : notifOn === notifAll ? 'All on' : notifOn === 0 ? 'All off' : `${notifOn} of ${notifAll} on`}
              onPress={() => router.push('/settings/notifications')}
            />
            <NavRow
              testID="row-privacy"
              icon="eye"
              color={palette.teal}
              title="Privacy & safety"
              value={pv ? `Profile: ${labelOf(VISIBILITY.map(([k, l]) => [k, l] as [string, string]), pv.privacy.profile_visibility)}` : null}
              onPress={() => router.push('/settings/privacy')}
            />
            {learner ? (
              <ToggleRow title="Show the Notes button" desc="The Notes button sits in the corner of every screen so you can write short notes while you learn." value={notesOn} onChange={setNotesOn} />
            ) : null}
          </Group>

          {learner ? (
            <Group title="Family">
              <NavRow
                testID="row-parents"
                icon="family"
                color="#C2255C"
                title="Parents & guardians"
                value={pv ? (pv.parents.length ? pv.parents.map((p) => p.name).join(', ') : 'Not linked yet') : null}
                badge={waiting}
                onPress={() => router.push('/settings/parents')}
              />
            </Group>
          ) : null}

          <Group title="Account">
            <NavRow
              testID="row-security"
              icon="shield"
              color={palette.ink}
              title="Account & security"
              value={sec ? `${sec.devices.length} device${sec.devices.length === 1 ? '' : 's'} signed in` : null}
              onPress={() => router.push('/settings/security')}
            />
          </Group>

          <Group footer={`Signed in as ${user?.email ?? ''}`}>
            <NavRow
              testID="row-signout"
              icon="logout"
              title="Sign out"
              danger
              chevron={false}
              onPress={async () => {
                const a = await confirm({ title: 'Sign out?', message: 'You can sign in again any time with your email and password.', confirm: 'Sign out', danger: true });
                if (a.ok) await signOut();
              }}
            />
          </Group>
        </Animated.View>
      </SettingsPage>
      {confirmSheet}
    </>
  );
}

/** "Account protection": one segment per safety step, filled on a spring; tap to see the steps. */
function Protection({ score, total, next }: { score: number; total: number; next?: string }) {
  return (
    <Pressable
      testID="protection"
      onPress={() => {
        tap('light');
        router.push('/settings/security');
      }}
      accessibilityRole="button"
      accessibilityLabel={`Account protection: ${score} of ${total} steps done.${next ? ` Next: ${next}` : ''}`}
      style={({ pressed }) => [styles.protect, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.protectHead}>
        <Icon name="shield" size={18} color={palette.blue} />
        <Text style={styles.protectTitle}>Account protection</Text>
        <Text style={styles.protectScore}>{score}/{total}</Text>
      </View>
      <View style={styles.segments}>
        {Array.from({ length: total }, (_, i) => (
          <Segment key={i} on={i < score} delay={i} />
        ))}
      </View>
      <Text style={styles.protectNext} numberOfLines={1}>
        {next ? `Next: ${next}` : 'Every safety step is done. Nice work.'}
      </Text>
    </Pressable>
  );
}

function Segment({ on, delay }: { on: boolean; delay: number }) {
  const fill = useDerivedValue(() => withSpring(on ? 1 : 0, { ...motion.springSlow, duration: motion.springSlow.duration + delay * 90 }), [on]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  return (
    <View style={styles.segment}>
      <Animated.View style={[styles.segmentFill, { transformOrigin: 'left' }, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: 'row', alignItems: 'center', gap: 15, padding: 16, borderRadius: 16,
    backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent',
  },
  name: { ...type.title, fontSize: 23, lineHeight: 28 },
  email: { ...type.small, marginTop: 1 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 },
  meta: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line },
  metaText: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkSoft, letterSpacing: 0.2 },
  protect: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  protectHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  protectTitle: { flex: 1, fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  protectScore: { fontFamily: font.display, fontSize: 20, color: palette.blueInk },
  segments: { flexDirection: 'row', gap: 5, marginTop: 13 },
  segment: { flex: 1, height: 7, borderRadius: 4, backgroundColor: 'rgba(61,110,245,0.14)', overflow: 'hidden' },
  segmentFill: { flex: 1, borderRadius: 4, backgroundColor: palette.teal },
  protectNext: { fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkSoft, marginTop: 11 },
});
