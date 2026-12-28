import type { LearnerShell } from '@eschool/shared';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Avatar, SectionTitle } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { Kid } from '@/components/parent/parts';
import { useConfirm } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { loadDashboard, type DashChild } from '@/lib/parent';
import { useSession } from '@/lib/session';

const go = (to: string) => {
  tap('light');
  if (to === '/children') router.navigate(to as never);
  else router.push(to as never);
};

/**
 * A parent's Profile tab (the learner app has the same: Profile at the bottom right, every other page in the side
 * menu). You, your children, and the pages about your account.
 */
export function ParentProfileTab() {
  const { api, user, signOut } = useSession();
  // an admin's Profile tab is the same page, without children and with the admin's own pages
  const admin = user?.role === 'admin';
  const { confirm, element } = useConfirm();
  const [shell, setShell] = useState<LearnerShell | null>(null);
  const [kids, setKids] = useState<DashChild[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      api.learnerShell().then(setShell).catch(() => {});
      if (!admin) loadDashboard(api).then((d) => setKids(d.children)).catch(() => setKids([]));
    }, [api, admin]),
  );

  const name = `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim();
  const rows: { key: string; icon: IconName; label: string; sub: string; to: string }[] = admin ? [
    { key: 'details', icon: 'user', label: 'Your details and security', sub: 'Name, password, sign-ins, notifications', to: '/admin/settings' },
    { key: 'team', icon: 'users', label: 'Admin team', sub: 'Who else runs Eschool', to: '/admin/settings' },
    { key: 'activity', icon: 'clock', label: 'Activity log', sub: 'Everything admins did, newest first', to: '/admin/activity' },
    { key: 'notifications', icon: 'bell', label: 'Notifications', sub: 'What happened while you were away', to: '/notifications' },
  ] : [
    { key: 'details', icon: 'user', label: 'Your details', sub: 'Name, phone, where you live', to: '/parent/profile' },
    { key: 'family', icon: 'family', label: 'Family', sub: 'Who else in your family is on Eschool', to: '/parent/family' },
    { key: 'settings', icon: 'cog', label: 'Settings', sub: 'Notifications, look, security', to: '/parent/settings' },
    { key: 'help', icon: 'headphones', label: 'Help & Support', sub: 'Answers and your tickets', to: '/parent/support' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader back={false} title="Profile" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={styles.me} testID="profile-me">
          <Avatar url={shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={72} />
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
          <View style={styles.role}>
            <Text style={styles.roleText}>{admin ? 'Administrator' : 'Parent'}</Text>
          </View>
        </View>

        {admin ? null : <SectionTitle title="My children" action="Manage" onAction={() => go('/children')} />}
        {admin ? null : <View style={styles.card}>
          {kids === null ? (
            <Text style={styles.muted}>Loading…</Text>
          ) : kids.length ? (
            kids.map((c, i) => (
              <Pressable key={c.id} onPress={() => go('/children')} accessibilityRole="button" style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.8 }]}>
                <Kid c={c} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{c.full_name}</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>{[c.grade, c.relationship ? `You are their ${c.relationship.toLowerCase()}` : ''].filter(Boolean).join(' · ')}</Text>
                </View>
                <Icon name="chevronRight" size={18} color={palette.inkMuted} />
              </Pressable>
            ))
          ) : (
            <Pressable onPress={() => go('/parent/link')} accessibilityRole="button" style={styles.row}>
              <View style={styles.tile}><Icon name="userPlus" size={20} color={palette.blueDeep} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Link a child</Text>
                <Text style={styles.rowSub}>Free. Your child agrees to it.</Text>
              </View>
              <Icon name="chevronRight" size={18} color={palette.inkMuted} />
            </Pressable>
          )}
        </View>}

        <SectionTitle title="Your account" />
        <View style={styles.card}>
          {rows.map((r, i) => (
            <Pressable key={r.key} testID={`profile-${r.key}`} onPress={() => go(r.to)} accessibilityRole="button" style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.8 }]}>
              <View style={styles.tile}><Icon name={r.icon} size={20} color={palette.blueDeep} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>{r.label}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>{r.sub}</Text>
              </View>
              <Icon name="chevronRight" size={18} color={palette.inkMuted} />
            </Pressable>
          ))}
        </View>

        <Pressable
          testID="profile-logout"
          onPress={async () => {
            const a = await confirm({ title: 'Log out?', message: 'You can sign in again any time with your email and password.', confirm: 'Log out', danger: true });
            if (a.ok) await signOut();
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.logout, pressed && { opacity: 0.85 }]}
        >
          <Icon name="logout" size={20} color={palette.danger} />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      </ScrollView>
      {element}
    </View>
  );
}

const styles = StyleSheet.create({
  me: { alignItems: 'center', gap: 4, paddingVertical: 24, borderRadius: 16, backgroundColor: palette.surface, marginTop: 8 },
  name: { ...type.title, marginTop: 8 },
  email: { fontFamily: font.text, fontSize: 14, color: palette.inkSoft },
  role: { marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: palette.blueSoft },
  roleText: { fontFamily: font.textSemi, fontSize: 12, color: palette.ink },
  card: { borderRadius: 16, backgroundColor: palette.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 64 },
  divider: { borderTopWidth: 1, borderTopColor: palette.line },
  tile: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 22, color: palette.ink },
  rowSub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: palette.inkSoft },
  muted: { fontFamily: font.text, fontSize: 14, color: palette.inkSoft, padding: 16 },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 12, backgroundColor: palette.dangerSoft, marginTop: 32 },
  logoutText: { fontFamily: font.textSemi, fontSize: 16, color: palette.danger },
});
