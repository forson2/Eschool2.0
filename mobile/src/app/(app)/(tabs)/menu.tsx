import type { LearnerShell } from '@eschool/shared';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon } from '@/components/Icon';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useConfirm } from '@/components/settings/kit';
import { MenuList } from '@/components/shell/MenuList';
import { ParentProfileTab } from '@/components/parent/ProfileTab';
import TeacherProfile from '@/app/(app)/teacher/profile';
import { font, palette, statusBar } from '@/constants/theme';
import type { Badges } from '@/lib/admin';
import { pageByKey } from '@/lib/pages';
import { useSession } from '@/lib/session';

export default function MenuTab() {
  const { user } = useSession();
  // a learner's fifth tab is their profile; the rest of the old sidebar is in the side menu (useMenuDrawer)
  if (user?.role === 'student') return <ProfileScreen tab />;
  // parents and teachers work the same way: Profile here, everything else in the side menu
  if (user?.role === 'teacher') return <TeacherProfile tab />;
  if (user?.role === 'parent' || user?.role === 'admin') return <ParentProfileTab />;
  return <MenuPage />;
}

function MenuPage() {
  const { api, user, signOut } = useSession();
  const [shell, setShell] = useState<LearnerShell | null>(null);
  const [badges, setBadges] = useState<Badges | null>(null);
  const { confirm, element } = useConfirm();
  const admin = user?.role === 'admin';

  useFocusEffect(
    useCallback(() => {
      api.learnerShell().then(setShell).catch(() => {});
      if (admin) api.old<Badges>('/api/admin/badges').then(setBadges).catch(() => {});
    }, [api, admin]),
  );
  const settingsTo =
    user?.role === 'parent' ? pageByKey('parent-settings')?.to : user?.role === 'teacher' ? pageByKey('teacher-settings')?.to : admin ? pageByKey('admin-settings')?.to : '/settings';

  const open = (to: string) => {
    tap('light');
    if (['/', '/courses', '/progress', '/messages', '/children', '/goals', '/requests', '/people'].includes(to)) router.navigate(to as never);
    else router.push(to as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Menu" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <Pressable
          testID="menu-me"
          onPress={() => open(settingsTo ?? '/settings')}
          accessibilityRole="button"
          accessibilityLabel={`${user?.firstname} ${user?.lastname}, ${shell?.country_name ?? ''}. Open your settings`}
          style={({ pressed }) => [styles.me, pressed && { opacity: 0.85 }]}
        >
          <Avatar url={shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={54} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>{user?.firstname} {user?.lastname}</Text>
            <Text style={styles.sub} numberOfLines={1}>{admin ? 'Administrator' : shell?.country_name || (user?.role === 'parent' ? 'Parent' : user?.role === 'teacher' ? 'Teacher' : 'Learner')} · {user?.email}</Text>
          </View>
          <Icon name="chevronRight" size={18} color={palette.inkFaint} stroke={2.2} />
        </Pressable>

        <MenuList
          role={user?.role}
          badges={badges}
          onOpen={open}
          onLogout={async () => {
            const a = await confirm({ title: 'Log out?', message: 'You can sign in again any time with your email and password.', confirm: 'Log out', danger: true });
            if (a.ok) await signOut();
          }}
        />
      </ScrollView>
      {element}
    </View>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  name: { fontFamily: font.textBold, fontSize: 18, color: palette.ink },
  sub: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted, marginTop: 2 },
});
