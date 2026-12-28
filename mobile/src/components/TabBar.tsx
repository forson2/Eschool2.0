import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { font, motion, palette } from '@/constants/theme';
import { useSession } from '@/lib/session';

const ICONS: Record<string, IconName> = { index: 'home', courses: 'book', progress: 'chart', children: 'users', goals: 'trophy', requests: 'mail', people: 'users', library: 'book', messages: 'message', menu: 'list' };
/** Each role's tabs: the first items of its old sidebar, Messages, and Menu for the rest. */
export const TABS: Record<string, string[]> = {
  student: ['index', 'courses', 'progress', 'messages', 'menu'],
  parent: ['index', 'children', 'progress', 'messages', 'menu'],
  teacher: ['index', 'requests', 'progress', 'messages', 'menu'],
  admin: ['index', 'people', 'library', 'messages', 'menu'],
};
/** Tab names that differ by role (the old admin sidebar says Overview and Users). */
const TITLES: Record<string, Record<string, string>> = {
  admin: { index: 'Overview', people: 'Users', menu: 'Profile' },
  student: { index: 'Home', menu: 'Profile' },
  parent: { menu: 'Profile' },
  teacher: { menu: 'Profile' },
};
/** Roles whose last tab is their profile (the rest of their pages are in the side menu). */
const PROFILE_TAB = ['student', 'parent', 'teacher', 'admin'];

/**
 * The bottom tab bar. Learners: the old sidebar's Dashboard, Courses, Progress and Messages (with the number unread),
 * and Menu (everything else; it shows parent requests waiting for an answer). Parents: Dashboard, Children, Goals
 * (with rewards waiting to be given), Messages and Menu. Teachers: Dashboard, Lesson requests (with the number waiting
 * for an answer, the old sidebar's badge), Messages and Menu. Admins: Overview, Users, Messages (the help-desk inbox, with
 * the number unread) and Menu (with open tickets and payments waiting, the old sidebar's numbers). A soft blue pill slides to the open tab. Hidden while the welcome
 * steps show, and for accounts whose screens aren't in the app yet.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { api, user, firstStep } = useSession();
  const [waiting, setWaiting] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);
  const [rewards, setRewards] = useState(0);
  const [width, setWidth] = useState(0);
  const [me, setMe] = useState<string | null>(null);
  const role = user?.role ?? '';
  const names = TABS[role] ?? [];
  // in the order each role lists them (a parent's Progress sits where Goals was, after Children)
  const routes = state.routes.filter((r) => names.includes(r.name)).sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
  const at = routes.findIndex((r) => r.key === state.routes[state.index]?.key);
  const x = useSharedValue(Math.max(at, 0));

  useEffect(() => {
    if (at < 0) return;
    x.set(reduce ? at : withSpring(at, motion.spring));
  }, [at, reduce, x]);

  // the unread counts: when the tab changes, and every 30 seconds
  useEffect(() => {
    let alive = true;
    const check = () => {
      if (PROFILE_TAB.includes(role)) api.learnerShell().then((sh) => alive && setMe(sh?.avatar_url ?? null)).catch(() => {});
      if (role === 'student') {
        api.old<{ requests?: unknown[] }>('/api/student/parent-requests')
          .then((r) => alive && setWaiting(Array.isArray(r?.requests) ? r.requests.length : 0))
          .catch(() => {});
      } else if (role === 'parent') {
        // goals reached whose reward hasn't been given yet
        api.old<{ goals?: { status: string }[] }>('/api/parent/goals')
          .then((r) => alive && setRewards((r?.goals ?? []).filter((g) => g.status === 'achieved').length))
          .catch(() => {});
      } else if (role === 'admin') {
        // the old admin sidebar's numbers: unread messages to the team, and tickets and payments waiting
        api.old<{ messages?: number; support?: number; payments?: number }>('/api/admin/badges')
          .then((b) => {
            if (!alive) return;
            setUnreadChats(Number(b?.messages) || 0);
            setWaiting((Number(b?.support) || 0) + (Number(b?.payments) || 0));
          })
          .catch(() => {});
        return;
      } else if (role === 'teacher') {
        // lesson requests waiting for an answer (the old sidebar's badge)
        api.old<{ pending?: number }>('/api/tutoring/teacher/count')
          .then((r) => alive && setWaiting(Number(r?.pending) || 0))
          .catch(() => {});
      }
      api.old<{ unread: number }[]>('/messages/conversations')
        .then((c) => alive && setUnreadChats(Array.isArray(c) ? c.reduce((s, x) => s + (Number(x.unread) || 0), 0) : 0))
        .catch(() => {});
    };
    check();
    const h = setInterval(check, 30000);
    return () => {
      alive = false;
      clearInterval(h);
    };
  }, [api, state.index, role]);

  const slot = width / Math.max(routes.length, 1);
  // a soft blue pill glides behind the open tab
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * slot + (slot - 64) / 2 }] }));

  if (firstStep === 'welcome' || !names.length) return null;

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width && at >= 0 ? <Animated.View style={[styles.pill, pill]} /> : null}
      {routes.map((route, i) => {
        const focused = at === i;
        const label = TITLES[role]?.[route.name] ?? descriptors[route.key].options.title ?? route.name;
        const badge = route.name === 'menu' ? (role === 'student' ? waiting : 0) : route.name === 'requests' ? waiting : route.name === 'messages' ? unreadChats : route.name === 'goals' ? rewards : 0;
        const badgeWord = route.name === 'messages' ? 'unread' : route.name === 'goals' ? 'rewards to give' : route.name === 'requests' ? 'new' : 'waiting';
        return (
          <Pressable
            key={route.key}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !e.defaultPrevented) {
                tap('select');
                navigateToTab(route.key);
              }
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${label}, ${badge} ${badgeWord}` : label}
            style={styles.item}
          >
            <View>
              {PROFILE_TAB.includes(role) && route.name === 'menu' ? (
                <View style={{ opacity: focused ? 1 : 0.85 }}>
                  <Avatar url={me} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={24} />
                </View>
              ) : (
                <Icon name={ICONS[route.name] ?? 'star'} size={24} color={focused ? palette.blueDeep : palette.inkMuted} stroke={2} />
              )}
              {badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, focused && { color: palette.blueDeep, fontFamily: font.textBold }]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 4, paddingHorizontal: 4,
  },
  pill: { position: 'absolute', top: 8, left: 4, width: 64, height: 34, borderRadius: 17, backgroundColor: palette.blueSoft },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 60 },
  label: { fontFamily: font.textSemi, fontSize: 12, lineHeight: 16, color: palette.inkMuted },
  badge: {
    position: 'absolute', top: -5, right: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5,
    backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: palette.surface,
  },
  badgeText: { fontFamily: font.textBold, fontSize: 10, color: '#fff' },
});
