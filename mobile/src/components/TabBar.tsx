import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import { font, motion, palette } from '@/constants/theme';
import { useSession } from '@/lib/session';

const ICONS: Record<string, IconName> = { index: 'family', courses: 'book', progress: 'chart', children: 'users', goals: 'trophy', requests: 'mail', messages: 'message', menu: 'list' };
/** Each role's tabs: the first items of its old sidebar, Messages, and Menu for the rest. */
export const TABS: Record<string, string[]> = {
  student: ['index', 'courses', 'progress', 'messages', 'menu'],
  parent: ['index', 'children', 'goals', 'messages', 'menu'],
  teacher: ['index', 'requests', 'messages', 'menu'],
};

/**
 * The bottom tab bar. Learners: the old sidebar's Dashboard, Courses, Progress and Messages (with the number unread),
 * and Menu (everything else; it shows parent requests waiting for an answer). Parents: Dashboard, Children, Goals
 * (with rewards waiting to be given), Messages and Menu. Teachers: Dashboard, Lesson requests (with the number waiting
 * for an answer, the old sidebar's badge), Messages and Menu. A soft pill slides to the open tab. Hidden while the welcome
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
  const role = user?.role ?? '';
  const names = TABS[role] ?? [];
  const routes = state.routes.filter((r) => names.includes(r.name));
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
      if (role === 'student') {
        api.old<{ requests?: unknown[] }>('/api/student/parent-requests')
          .then((r) => alive && setWaiting(Array.isArray(r?.requests) ? r.requests.length : 0))
          .catch(() => {});
      } else if (role === 'parent') {
        // goals reached whose reward hasn't been given yet
        api.old<{ goals?: { status: string }[] }>('/api/parent/goals')
          .then((r) => alive && setRewards((r?.goals ?? []).filter((g) => g.status === 'achieved').length))
          .catch(() => {});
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
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * slot + (slot - 64) / 2 }] }));

  if (firstStep === 'welcome' || !names.length) return null;

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width && at >= 0 ? <Animated.View style={[styles.pill, pill]} /> : null}
      {routes.map((route, i) => {
        const focused = at === i;
        const label = descriptors[route.key].options.title ?? route.name;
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
              <Icon name={ICONS[route.name] ?? 'star'} size={23} color={focused ? palette.blue : palette.inkMuted} stroke={focused ? 2.2 : 1.8} />
              {badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, focused && { color: palette.blue, fontFamily: font.textBold }]} numberOfLines={1}>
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
    flexDirection: 'row', backgroundColor: 'rgba(255, 255, 255, 0.97)', borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 8,
    boxShadow: '0px -8px 24px -18px rgba(13, 23, 48, 0.25)',
  },
  pill: { position: 'absolute', top: 6, width: 64, height: 34, borderRadius: 17, backgroundColor: palette.blueSoft },
  item: { flex: 1, alignItems: 'center', gap: 3, paddingTop: 3, minHeight: 48 },
  label: { fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  badge: {
    position: 'absolute', top: -5, right: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5,
    backgroundColor: palette.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff',
  },
  badgeText: { fontFamily: font.textBold, fontSize: 10, color: '#fff' },
});
