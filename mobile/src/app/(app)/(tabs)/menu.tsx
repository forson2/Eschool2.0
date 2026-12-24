import type { LearnerShell } from '@eschool/shared';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon } from '@/components/Icon';
import { useConfirm } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import type { Badges } from '@/lib/admin';
import { pageByKey, sidebarFor, type Page } from '@/lib/pages';
import { useSession } from '@/lib/session';

const TINTS = [palette.sky, palette.mint, palette.butter, palette.lilac, palette.peach, palette.rose];
const INKS = ['#2F6FC2', '#1E8E74', '#B7791F', '#6550C4', '#C8602D', '#C24A6E'];

/**
 * The Menu: the old website's sidebar for your role (learner, parent, teacher or admin), every item in its order, with
 * your account at the top and Log Out at the end. An admin's is in the old sidebar's groups, with its numbers (tickets
 * open, payments waiting...).
 */
export default function MenuTab() {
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
  const items = sidebarFor(user?.role);
  const groups: { title?: string; pages: Page[] }[] = admin
    ? items.reduce<{ title?: string; pages: Page[] }[]>((acc, p) => {
        const last = acc[acc.length - 1];
        if (last && last.title === p.group) last.pages.push(p);
        else acc.push({ title: p.group, pages: [p] });
        return acc;
      }, [])
    : [{ pages: items }];
  const settingsTo =
    user?.role === 'parent' ? pageByKey('parent-settings')?.to : user?.role === 'teacher' ? pageByKey('teacher-settings')?.to : admin ? pageByKey('admin-settings')?.to : '/settings';

  const open = (to: string) => {
    tap('light');
    if (['/', '/courses', '/progress', '/messages', '/children', '/goals', '/requests', '/people'].includes(to)) router.navigate(to as never);
    else router.push(to as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader back={false} title="Menu" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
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

        {groups.map((g, gi) => (
          <View key={g.title ?? gi}>
            {g.title ? <Text style={styles.group} accessibilityRole="header">{g.title}</Text> : null}
            <View style={[styles.list, g.title ? { marginTop: 8 } : null]}>
              {g.pages.map((p, i) => {
                const n = p.badge && badges ? Number(badges[p.badge]) || 0 : 0;
                const tint = items.indexOf(p);
                return (
                  <Pressable
                    key={p.key}
                    testID={`menu-${p.key}`}
                    onPress={() => open(p.to)}
                    accessibilityRole="button"
                    accessibilityLabel={p.soon ? `${p.label}, coming soon` : n ? `${p.label}, ${n} waiting` : p.label}
                    style={({ pressed }) => [styles.row, i > 0 && styles.rule, pressed && { backgroundColor: '#F3F5FA' }]}
                  >
                    <View style={[styles.icon, { backgroundColor: TINTS[tint % TINTS.length] }]}>
                      <Icon name={p.icon} size={19} color={INKS[tint % INKS.length]} />
                    </View>
                    <Text style={styles.label}>{p.label}</Text>
                    {n ? (
                      <View style={styles.count}>
                        <Text style={styles.countText}>{n > 99 ? '99+' : n}</Text>
                      </View>
                    ) : null}
                    {p.soon ? (
                      <View style={styles.soon}>
                        <Text style={styles.soonText}>Soon</Text>
                      </View>
                    ) : null}
                    <Icon name="chevronRight" size={17} color={palette.inkFaint} stroke={2.2} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}

        <Pressable
          testID="menu-logout"
          onPress={async () => {
            const a = await confirm({ title: 'Log out?', message: 'You can sign in again any time with your email and password.', confirm: 'Log out', danger: true });
            if (a.ok) await signOut();
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.logout, pressed && { backgroundColor: palette.dangerSoft }]}
        >
          <Icon name="logout" size={19} color={palette.danger} />
          <Text style={styles.logoutText}>Log Out</Text>
        </Pressable>
      </ScrollView>
      {element}
    </View>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  name: { fontFamily: font.textBold, fontSize: 18, color: palette.ink },
  sub: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted, marginTop: 2 },
  list: { marginTop: 16, borderRadius: 22, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, paddingVertical: 12, minHeight: 58 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontFamily: font.textSemi, fontSize: 15.5, color: palette.ink },
  group: { fontFamily: font.textBold, fontSize: 12, letterSpacing: 0.8, color: palette.inkMuted, textTransform: 'uppercase', marginTop: 22, marginLeft: 6 },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: palette.dangerSoft, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: font.textHeavy, fontSize: 11.5, color: palette.danger },
  soon: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: palette.paper },
  soonText: { fontFamily: font.textBold, fontSize: 11.5, color: palette.inkMuted },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, height: 54, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'rgba(217,83,74,0.25)' },
  logoutText: { fontFamily: font.textBold, fontSize: 15.5, color: palette.danger },
});
