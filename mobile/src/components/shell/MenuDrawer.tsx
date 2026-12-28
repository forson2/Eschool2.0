import type { LearnerShell } from '@eschool/shared';
import { router, usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Wordmark } from '@/components/brand/Logo';
import { Avatar } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { useConfirm } from '@/components/settings/kit';
import { font, palette } from '@/constants/theme';
import type { Badges } from '@/lib/admin';
import { ADMIN_SIDEBAR, PARENT_SIDEBAR, TEACHER_SIDEBAR, type Page } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { Reveal, Turn, dragSpring } from '@/components/motion';
import { bgc } from '@/lib/appearance';

type Ctx = { open: () => void; close: () => void };
const MenuCtx = createContext<Ctx>({ open: () => {}, close: () => {} });
/** Opens the side menu (learners, parents and teachers) from any screen (the badge picture on the Dashboard, the menu button on Profile). */
export const useMenuDrawer = () => useContext(MenuCtx);

/** The menu's own three lines, as in a classic sidebar: long, shorter (right-aligned), long. */
function MenuLines({ color = palette.inkSoft }: { color?: string }) {
  return (
    <View style={{ width: 22, gap: 4.5, alignItems: 'flex-end' }}>
      <View style={[styles.line, { width: 22, backgroundColor: color }]} />
      <View style={[styles.line, { width: 14, backgroundColor: color }]} />
      <View style={[styles.line, { width: 22, backgroundColor: color }]} />
    </View>
  );
}

/** The menu button (the sidebar's three lines, in a soft round button like the bell): opens the side menu, top-left of the learner's tabs. */
export function MenuButton({ testID = 'open-menu', bare }: { testID?: string; bare?: boolean }) {
  const { open } = useMenuDrawer();
  return (
    <Pressable
      testID={testID}
      onPress={open}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Open the menu"
      style={({ pressed }) => [bare ? styles.menuBare : styles.menuBtn, pressed && { backgroundColor: palette.blueSoft }]}
    >
      <MenuLines color={palette.ink} />
    </Pressable>
  );
}

const TABS = ['/', '/courses', '/progress', '/messages', '/menu', '/children', '/goals', '/requests', '/people', '/library'];
const EASE = Easing.bezier(0.23, 1, 0.32, 1);

type Item = {
  key: string; label: string; icon: IconName; to: string; children?: { key: string; label: string; to: string }[];
  /** an admin's sidebar group heading, and the number waiting beside the page */
  group?: string; badge?: Page['badge'];
};
/** The learner's pages, in the old sidebar's order. Progress opens to the pages that go with it. */
const ITEMS: Item[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid', to: '/' },
  { key: 'courses', label: 'Explore Courses', icon: 'book', to: '/courses' },
  { key: 'schedule', label: 'Schedule', icon: 'calendar', to: '/schedule' },
  { key: 'career', label: 'Career growth', icon: 'briefcase', to: '/career' },
  {
    key: 'progress', label: 'Progress', icon: 'chart', to: '/progress',
    children: [
      { key: 'progress-overview', label: 'Grades & study time', to: '/progress' },
      { key: 'leaderboard', label: 'Leaderboard', to: '/leaderboard' },
      { key: 'achievements', label: 'Achievements', to: '/achievements' },
      { key: 'points', label: 'Eschool Points', to: '/points' },
    ],
  },
  { key: 'resources', label: 'Resources', icon: 'fileText', to: '/resources' },
  { key: 'live', label: 'Live classes', icon: 'video', to: '/live' },
  { key: 'strategies', label: 'Strategies', icon: 'bulb', to: '/strategies' },
  { key: 'messages', label: 'Messages', icon: 'message', to: '/messages' },
  { key: 'notifications', label: 'Notifications', icon: 'bell', to: '/notifications' },
];
const FOOT: Item[] = [
  { key: 'settings', label: 'Settings', icon: 'cog', to: '/settings' },
  { key: 'support', label: 'Help & Support', icon: 'headphones', to: '/help' },
];

/** A parent's or teacher's side menu: their old sidebar in its order, with Settings and Help at the foot. */
const FOOT_KEYS = ['parent-settings', 'parent-support', 'teacher-settings', 'teacher-support', 'admin-settings'];
const asItem = (p: Page): Item => ({ key: p.key, label: p.label, icon: p.key === 'dashboard' ? 'grid' : p.icon, to: p.to, group: p.group, badge: p.badge });
function itemsFor(role?: string): { items: Item[]; foot: Item[] } {
  const side = role === 'parent' ? PARENT_SIDEBAR : role === 'teacher' ? TEACHER_SIDEBAR : role === 'admin' ? ADMIN_SIDEBAR : null;
  if (!side) return { items: ITEMS, foot: FOOT };
  const notes: Item = { key: 'notifications', label: 'Notifications', icon: 'bell', to: '/notifications' };
  return {
    // their profile is the last tab, so it isn't listed twice
    items: [...side.filter((p) => !FOOT_KEYS.includes(p.key) && p.key !== 'teacher-profile').map(asItem), notes],
    foot: side.filter((p) => FOOT_KEYS.includes(p.key)).map(asItem).map((i) => (i.key.endsWith('support') ? { ...i, icon: 'headphones' as IconName } : i)),
  };
}

const startsWith = (path: string, to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(to + '/'));

/**
 * The learner's side menu, a clean sidebar that slides in from the left: the Eschool mark at the top, every page as a
 * plain row (the one you're on in soft blue), Progress opening to Leaderboard, Achievements and Points, then Settings,
 * Help and Log out under a line, and you at the bottom (tap to open your profile). Close it with the button at the top,
 * a tap on the dimmed screen, the back button, or a swipe to the left.
 */
export function MenuDrawerProvider({ children }: { children: ReactNode }) {
  const { api, user, signOut } = useSession();
  const path = usePathname();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { confirm, element } = useConfirm();
  const [shown, setShown] = useState(false);
  const [shell, setShell] = useState<LearnerShell | null>(null);
  const [unread, setUnread] = useState(0);
  const [badges, setBadges] = useState<Badges | null>(null);
  const [rewards, setRewards] = useState(0);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const panel = Math.min(Math.round(width * 0.84), 340);
  const { items, foot } = useMemo(() => itemsFor(user?.role), [user?.role]);
  const t = useSharedValue(0); // 0 closed, 1 open
  const drag = useSharedValue(0); // how far a swipe has pulled it left

  const open = useCallback(() => {
    tap('light');
    drag.set(0);
    // the group you're inside starts open
    setOpenGroup(items.find((i) => i.children?.some((c) => startsWith(path, c.to)))?.key ?? null);
    setShown(true);
    t.set(withTiming(1, { duration: reduce ? 150 : 320, easing: EASE }));
    api.learnerShell().then(setShell).catch(() => {});
    // an admin's pages show how many things wait for the team (the old sidebar's numbers)
    if (user?.role === 'admin') api.old<Badges>('/api/admin/badges').then(setBadges).catch(() => {});
    // a parent: goals reached whose reward hasn't been given yet
    if (user?.role === 'parent')
      api.old<{ goals?: { status: string }[] }>('/api/parent/goals').then((r) => setRewards((r?.goals ?? []).filter((g) => g.status === 'achieved').length)).catch(() => {});
    api.old<{ read?: boolean }[]>('/api/notifications')
      .then((n) => setUnread(Array.isArray(n) ? n.filter((x) => !x.read).length : 0))
      .catch(() => {});
  }, [api, drag, items, path, reduce, t, user?.role]);

  const close = useCallback(
    (then?: () => void) => {
      t.set(
        withTiming(0, { duration: reduce ? 120 : 240, easing: EASE }, (done) => {
          if (done) runOnJS(setShown)(false);
        }),
      );
      // what was tapped opens while the menu slides away
      if (then) setTimeout(then, 60);
    },
    [reduce, t],
  );

  const settleClosed = useCallback(() => {
    setShown(false);
    t.set(0);
    drag.set(0);
  }, [drag, t]);

  // a swipe to the left drags the menu with your finger; let go past a third (or flick) and it closes.
  // Either way it carries on at the speed your finger let go with, so a quick flick feels quick.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) => drag.set(Math.min(0, g.dx)),
        onPanResponderRelease: (_, g) => {
          const v = g.vx * 1000;
          if (g.dx < -panel / 3 || g.vx < -0.5) {
            drag.set(withSpring(-(panel + 24), { ...dragSpring(Math.min(v, 0)), overshootClamping: true }, (done) => {
              if (done) runOnJS(settleClosed)();
            }));
          } else drag.set(withSpring(0, { ...dragSpring(v), overshootClamping: true }));
        },
        onPanResponderTerminate: () => drag.set(withSpring(0, dragSpring(0))),
      }),
    [drag, panel, settleClosed],
  );

  const slide = useAnimatedStyle(() =>
    reduce
      ? { opacity: t.get(), transform: [{ translateX: drag.get() }] }
      : { transform: [{ translateX: (t.get() - 1) * (panel + 24) + drag.get() }] },
  );
  const dim = useAnimatedStyle(() => ({ opacity: t.get() * Math.max(0, 1 + drag.get() / panel) }));

  const go = (to: string) =>
    close(() => {
      if (TABS.includes(to)) router.navigate(to as never);
      else router.push(to as never);
    });

  const logout = () =>
    close(async () => {
      const a = await confirm({ title: 'Log out?', message: 'You can sign in again any time with your email and password.', confirm: 'Log out', danger: true });
      if (a.ok) await signOut();
    });

  const value = useMemo(() => ({ open, close: () => close() }), [open, close]);
  const name = `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim();

  const row = (it: Item) => {
    const group = !!it.children;
    const expanded = openGroup === it.key;
    const active = group ? it.children!.some((c) => startsWith(path, c.to)) : startsWith(path, it.to);
    const tint = active ? palette.blue : palette.inkMuted;
    const n = it.badge && badges ? Number(badges[it.badge]) || 0 : it.key === 'goals' && user?.role === 'parent' ? rewards : 0;
    const i = items.indexOf(it);
    const heading = it.group && i > 0 && items[i - 1].group !== it.group ? it.group : null;
    return (
      <View key={it.key}>
        {heading ? <Text style={styles.group} accessibilityRole="header">{heading}</Text> : null}
        <Pressable
          testID={`menu-${it.key}`}
          onPress={() => {
            if (!group) return go(it.to);
            tap('select');
            setOpenGroup(expanded ? null : it.key);
          }}
          accessibilityRole="button"
          accessibilityState={group ? { expanded } : { selected: active }}
          accessibilityLabel={it.key === 'notifications' && unread ? `${it.label}, ${unread} unread` : n ? `${it.label}, ${n} ${it.key === 'goals' ? 'rewards to give' : 'waiting'}` : it.label}
          style={({ pressed }) => [styles.row, active && !group && styles.rowOn, pressed && !active && styles.rowPressed]}
        >
          <View>
            <Icon name={it.icon} size={20} color={tint} stroke={active ? 2.2 : 1.9} />
            {it.key === 'notifications' && unread ? <View style={styles.dot} /> : null}
          </View>
          <Text style={[styles.label, active && styles.labelOn]} numberOfLines={1}>{it.label}</Text>
          {n ? (
            <View style={styles.count}>
              <Text style={styles.countText}>{n > 99 ? '99+' : n}</Text>
            </View>
          ) : null}
          {group ? (
            <Turn deg={expanded ? -90 : 90}>
              <Icon name="chevronRight" size={15} color={active ? palette.blue : palette.inkFaint} stroke={2.4} />
            </Turn>
          ) : null}
        </Pressable>
        {group ? (
          <Reveal open={expanded}>
          <View style={styles.sub}>
            {it.children!.map((c) => {
              const on = c.key === 'progress-overview' ? path === '/progress' : startsWith(path, c.to);
              return (
                <Pressable
                  key={c.key}
                  testID={`menu-${c.key}`}
                  onPress={() => go(c.to)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => [styles.subRow, on && styles.rowOn, pressed && !on && styles.rowPressed]}
                >
                  <Text style={[styles.subLabel, on && styles.labelOn]} numberOfLines={1}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
          </Reveal>
        ) : null}
      </View>
    );
  };

  return (
    <MenuCtx.Provider value={value}>
      {children}
      <Modal visible={shown} transparent animationType="none" statusBarTranslucent onRequestClose={() => close()}>
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityRole="button" accessibilityLabel="Close the menu" testID="menu-dim" />
          </Animated.View>
          <Animated.View {...pan.panHandlers} style={[styles.panel, { width: panel, paddingTop: insets.top + 16 }, slide]} accessibilityViewIsModal testID="menu-drawer">
            {/* the mark, and the button that folds the menu away */}
            <View style={styles.top}>
              <Wordmark size={26} color={palette.ink} />
              <Pressable onPress={() => close()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close the menu" testID="menu-close" style={({ pressed }) => [styles.fold, pressed && { backgroundColor: palette.blueSoft }]}>
                <Icon name="x" size={22} color={palette.ink} stroke={2} />
              </Pressable>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
              {items.map(row)}
            </ScrollView>

            <View style={styles.foot}>
              <View style={styles.rule} />
              {foot.map(row)}
              <Pressable testID="menu-logout" onPress={logout} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                <Icon name="logout" size={20} color={palette.inkMuted} stroke={1.9} />
                <Text style={styles.label}>Log out</Text>
              </Pressable>
            </View>

            {/* you: tap to open your profile */}
            <Pressable
              testID="menu-me"
              onPress={() => go('/menu')}
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${user?.email ?? ''}. Open your profile`}
              style={({ pressed }) => [styles.me, { paddingBottom: Math.max(insets.bottom, 14) + 4 }, pressed && { backgroundColor: bgc('#EEF2FA') }]}
            >
              <Avatar url={shell?.avatar_url} initials={`${user?.firstname?.[0] ?? ''}${user?.lastname?.[0] ?? ''}`} id={user?.id} size={42} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{name}</Text>
                <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
              </View>
              <View style={styles.more}>
                {[0, 1, 2].map((i) => <View key={i} style={styles.moreDot} />)}
              </View>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>
      {element}
    </MenuCtx.Provider>
  );
}

const styles = StyleSheet.create({
  line: { height: 2.4, borderRadius: 2 },
  menuBare: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  menuBtn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dim: { backgroundColor: 'rgba(13, 23, 48, 0.36)' },
  panel: {
    position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: palette.surface, overflow: 'hidden',
    borderTopRightRadius: 26, borderBottomRightRadius: 26, boxShadow: '12px 0px 40px -12px rgba(13, 23, 48, 0.28)',
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingBottom: 18 },
  mark: { width: 44, height: 44, borderRadius: 12, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  fold: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 14, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, marginVertical: 0 },
  rowOn: { backgroundColor: palette.blueSoft },
  rowPressed: { backgroundColor: '#F3F5FA' },
  label: { flex: 1, fontFamily: font.textMedium, fontSize: 16, color: palette.ink },
  labelOn: { color: palette.ink, fontFamily: font.textSemi },
  dot: { position: 'absolute', top: -2, right: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: palette.danger, borderWidth: 1.5, borderColor: '#fff' },
  group: { fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft, marginTop: 16, marginBottom: 4, marginLeft: 12 },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: palette.danger, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: font.textSemi, fontSize: 12, color: '#FFFFFF' },
  sub: { marginLeft: 23, paddingLeft: 12, borderLeftWidth: 1.5, borderColor: palette.line, marginVertical: 2 },
  subRow: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, marginVertical: 1 },
  subLabel: { fontFamily: font.textMedium, fontSize: 14.5, color: palette.inkSoft },
  foot: { paddingHorizontal: 14, paddingBottom: 8 },
  rule: { height: 1, backgroundColor: palette.line, marginHorizontal: 8, marginBottom: 8 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: 14, backgroundColor: palette.paper },
  name: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  email: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, marginTop: 1 },
  more: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center', gap: 3 },
  moreDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: palette.inkMuted },
});
