import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { tap } from '@/components/auth/Buttons';
import { Avatar, Bar } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { Group, NavRow, ROW_PRESSED, SettingsPage, useConfirm } from '@/components/settings/kit';
import { font, palette, radii, statusBar } from '@/constants/theme';
import { useSession } from '@/lib/session';
import type { NotifPrefs, PrivacyData, Security } from '@/lib/settings';
import { money, type Profile } from '@/lib/teacher';

type Details = { firstname: string; lastname: string; email: string; phone: string; country: string; city: string; bio: string };
type Stats = { followers: number; resources: number; rating: number; ratings: number };
const VIS: Record<string, string> = { everyone: 'Everyone', teachers: 'Teachers only', private: 'Only me' };

/**
 * The teacher's Settings, as the old teacher Settings page groups it: profile, teaching, earnings, notifications,
 * sign-in & security, privacy & data, policies. (Its Appearance part is the website's look; the app has its own.)
 */
export default function TeacherSettings() {
  const { api, user, signOut } = useSession();
  const { confirm, element } = useConfirm();
  const [d, setD] = useState<Details | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [tp, setTp] = useState<Profile | null>(null);
  const [owed, setOwed] = useState<number | null>(null);
  const [sec, setSec] = useState<Security | null>(null);
  const [pv, setPv] = useState<PrivacyData | null>(null);
  const [notifs, setNotifs] = useState<NotifPrefs | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    await Promise.allSettled([
      api.old<{ details: Details }>('/api/profile/details').then((r) => setD(r.details)),
      api.page<{ stats: Stats }>('/teacher-settings').then((c) => setStats(c.stats)),
      api.old<{ profile?: Profile }>('/api/tutor-profile').then((r) => setTp(r.profile ?? {})),
      api.old<{ owed?: { net: number }[]; this_month?: { net: number } }>('/api/teacher/payout-info').then((r) => setOwed((r.owed ?? []).reduce((a, o) => a + (o.net || 0), 0) + (r.this_month?.net || 0))),
      api.old<Security>('/api/account/security').then(setSec),
      api.old<PrivacyData>('/api/privacy').then(setPv),
      api.old<NotifPrefs>('/api/notification-prefs').then(setNotifs),
    ]);
  }, [api]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // the old page's "Profile complete" checks
  const checks: [unknown, string][] = d
    ? [[d.firstname && d.lastname, 'Add your full name'], [d.phone, 'Add a phone number'], [d.country, 'Choose your country'], [d.city, 'Add your town or city'], [d.bio, 'Write a line about you']]
    : [];
  const done = checks.filter((c) => c[0]).length;
  const pct = checks.length ? Math.round((done / checks.length) * 100) : 0;
  const next = checks.find((c) => !c[0]);
  const on = notifs ? notifs.categories.filter((c) => notifs.prefs[c.key]).length : null;
  const name = d ? `${d.firstname} ${d.lastname}`.trim() : `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim();
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title="Settings" refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
        <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
          <Pressable
            testID="identity"
            onPress={() => { tap('light'); router.push('/parent/profile'); }}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${user?.email}. Edit your details`}
            style={({ pressed }) => [styles.identity, pressed && { backgroundColor: ROW_PRESSED }]}
          >
            <Avatar url={user?.id ? `/teacher-dp/${user.id}.svg` : null} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={64} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{name || 'Your account'}</Text>
              <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
              <View style={styles.metaRow}>
                <Text style={styles.meta}>Teacher account</Text>
                {stats ? (
                  <>
                    <Text style={styles.meta}>{stats.followers} learner{stats.followers === 1 ? '' : 's'} following</Text>
                    <Text style={styles.meta}>{plural(stats.resources, 'resource')}</Text>
                    <Text style={styles.meta}>{Number(stats.rating || 0).toFixed(1)} / 5 from {plural(stats.ratings || 0, 'rating')}</Text>
                  </>
                ) : null}
              </View>
            </View>
            <Icon name="pen" size={18} color={palette.inkFaint} />
          </Pressable>
          {d ? (
            <View style={styles.complete} accessible accessibilityLabel={`Profile complete: ${pct}%. ${next ? `Next: ${next[1]}` : 'Your profile is complete.'}`}>
              <View style={styles.between}>
                <Text style={styles.completeTitle}>Profile complete</Text>
                <Text style={styles.completePct}>{pct}%</Text>
              </View>
              <Bar value={pct} color={palette.teal} height={8} />
              <Text style={styles.tip}>{next ? `Next: ${next[1]}.` : 'Your profile is complete.'}</Text>
            </View>
          ) : null}
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(60).springify().dampingRatio(1)}>
          <Group title="Profile">
            <NavRow testID="row-profile" icon="user" color={palette.blue} title="Personal details" value="Your name, phone, location and time zone" onPress={() => router.push('/parent/profile')} />
          </Group>
          <Group title="Teaching">
            <NavRow
              testID="row-teaching"
              icon="briefcase"
              color="#7048E8"
              title="Private lessons"
              value={tp ? `${tp.accepting === 0 ? 'Not taking new learners' : 'Taking new learners'}${tp.rate ? ` · ${money(tp.rate)} a lesson` : ''}` : null}
              onPress={() => router.push('/teacher/teaching')}
            />
            <NavRow
              testID="row-earnings"
              icon="coins"
              color="#2B8A3E"
              title="Earnings"
              value={owed == null ? null : owed ? `${money(owed)} to come` : 'How and when Eschool pays you'}
              onPress={() => router.push('/teacher/earnings')}
            />
          </Group>
          <Group title="Preferences">
            <NavRow
              testID="row-notifications"
              icon="bell"
              color="#E8590C"
              title="Notifications"
              value={on == null ? null : on === notifs?.categories.length ? 'All on' : on === 0 ? 'All off' : `${on} of ${notifs?.categories.length} on`}
              onPress={() => router.push('/settings/notifications')}
            />
            <NavRow
              testID="row-privacy"
              icon="eye"
              color={palette.teal}
              title="Privacy & data"
              value={pv ? `Profile: ${VIS[pv.privacy.profile_visibility] ?? pv.privacy.profile_visibility}` : null}
              onPress={() => router.push('/settings/privacy')}
            />
          </Group>
          <Group title="Account">
            <NavRow
              testID="row-security"
              icon="shield"
              color={palette.ink}
              title="Sign-in & security"
              value={sec ? `${sec.devices.length} device${sec.devices.length === 1 ? '' : 's'} signed in` : null}
              onPress={() => router.push('/settings/security')}
            />
            <NavRow testID="row-policies" icon="fileText" color={palette.inkSoft} title="Policies" value="Privacy policy and terms for teachers" onPress={() => router.push('/parent/policies')} />
          </Group>
          <Group footer={`Signed in as ${user?.email ?? ''}`}>
            <NavRow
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
      {element}
    </>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  name: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  email: { fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkMuted, marginTop: 2 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  meta: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkSoft, backgroundColor: palette.paper, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.pill, overflow: 'hidden' },
  complete: { marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: palette.mint, gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  completeTitle: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  completePct: { fontFamily: font.textHeavy, fontSize: 15, color: '#1F8A6A' },
  tip: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkSoft },
});
