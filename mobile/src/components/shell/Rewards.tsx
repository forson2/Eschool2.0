import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgUri } from 'react-native-svg';

import { tap } from '@/components/auth/Buttons';
import { Icon, fromFa } from '@/components/Icon';
import { font, motion, palette, radii } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { useSession } from '@/lib/session';
import { getItem, setItem } from '@/lib/storage';
import { bgc } from '@/lib/appearance';

type Ep = { ep: number; label: string; sub: string };
type Badge = { key: string; title: string; desc: string; icon: string; color: string };
type Legendary = { key: string; title: string; motto?: string; theme: string; serial: number | null; ep: number };
type Check = { success: boolean; ep?: Ep[]; badges?: Badge[]; legendary?: Legendary[]; ep_cursor?: number; ach_cursor?: string };
type Toast = { id: number; kind: 'ep' | 'badge'; title: string; sub: string; color?: string; icon?: string; to: string; label: string };

const EVERY_MS = 90_000;
let seq = 0;

/**
 * The old learner pages' reward pop-ups: "+10 EP" and "New badge" cards at the bottom, and a full-screen moment for a
 * Legendary badge. Asks /api/rewards/check when the app opens, every 90 seconds while it is open, and shortly after
 * moving to another screen (after finishing a module, a quiz or a mission). The place it got to is kept for each
 * learner, so nothing shows twice; the first check only notes where things are, so old rewards never pop up.
 */
export function RewardPopups() {
  const { api, user } = useSession();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [legend, setLegend] = useState<Legendary[]>([]);
  const busy = useRef(false);
  const learner = !!user && (user.role ?? 'student') === 'student';
  const key = user ? `esRewards.${user.id}` : '';

  const show = useCallback((items: Omit<Toast, 'id'>[]) => {
    items.forEach((t, i) => {
      setTimeout(() => {
        const id = ++seq;
        tap('success');
        setToasts((all) => [...all, { ...t, id }].slice(-4));
        setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), t.kind === 'badge' ? 9000 : 6000);
      }, i * 450);
    });
  }, []);

  const check = useCallback(async () => {
    if (!learner || busy.current) return;
    busy.current = true;
    try {
      const saved = await getItem(key).then((v) => (v ? (JSON.parse(v) as { ep: number; ach: string }) : null)).catch(() => null);
      const q = saved ? `?ep_after=${encodeURIComponent(saved.ep)}&ach_after=${encodeURIComponent(saved.ach)}` : '';
      const d = await api.old<Check>(`/api/rewards/check${q}`);
      if (!d.success || d.ep_cursor == null) return;
      await setItem(key, JSON.stringify({ ep: d.ep_cursor, ach: d.ach_cursor ?? '0' }));
      if (d.legendary?.length) setLegend((l) => [...l, ...d.legendary!]);
      const ep = d.ep ?? [];
      const items: Omit<Toast, 'id'>[] = [];
      if (ep.length > 3) {
        const total = ep.reduce((a, x) => a + (x.ep || 0), 0);
        items.push({ kind: 'ep', title: `+${total} EP earned`, sub: `${ep.length} rewards`, to: '/points', label: 'See them' });
      } else {
        for (const x of ep) items.push({ kind: 'ep', title: `+${x.ep} EP · ${x.label}`, sub: x.sub, to: '/points', label: '' });
      }
      for (const b of d.badges ?? []) items.push({ kind: 'badge', title: `New badge: ${b.title}`, sub: b.desc, color: b.color, icon: b.icon, to: '/achievements', label: 'View' });
      show(items);
    } catch {
      // a missed check just waits for the next one
    } finally {
      busy.current = false;
    }
  }, [api, key, learner, show]);

  // when the app opens, every 90 seconds while it's in front, and when it comes back to the front
  useEffect(() => {
    if (!learner) return;
    const first = setTimeout(() => void check(), 0);
    const t = setInterval(() => { if (AppState.currentState === 'active') void check(); }, EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => { clearTimeout(first); clearInterval(t); sub.remove(); };
  }, [learner, check]);
  // shortly after moving to another screen (what the page just saved has been counted by then)
  useEffect(() => {
    if (!learner) return;
    const t = setTimeout(() => void check(), 1500);
    return () => clearTimeout(t);
  }, [pathname, learner, check]);

  if (!learner) return null;
  return (
    <>
      <View pointerEvents="box-none" style={[styles.stack, { bottom: insets.bottom + 140 }]}>
        {toasts.map((t) => (
          <Animated.View key={t.id} entering={FadeInDown.springify().dampingRatio(1)} exiting={FadeOut.duration(200)} style={[styles.toast, t.kind === 'badge' && { borderColor: palette.blueSoft }]} accessibilityLiveRegion="polite" testID={`reward-${t.kind}`}>
            <View style={[styles.ic, { backgroundColor: t.kind === 'ep' ? palette.butter : `${t.color ?? palette.blue}22` }]}>
              {t.kind === 'ep' ? <Text style={styles.icText}>EP</Text> : <Icon name={fromFa(t.icon)} size={20} color={t.color ?? palette.blue} />}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={2}>{t.title}</Text>
              {t.sub || t.label ? (
                <Text style={styles.sub} numberOfLines={2}>
                  {t.sub}{t.sub && t.label ? ' · ' : ''}
                  {t.label ? <Text style={styles.link} onPress={() => router.push(t.to as never)}>{t.label}</Text> : null}
                </Text>
              ) : null}
            </View>
            <Pressable onPress={() => setToasts((all) => all.filter((x) => x.id !== t.id))} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
              <Icon name="x" size={16} color={palette.inkFaint} />
            </Pressable>
          </Animated.View>
        ))}
      </View>
      {legend[0] ? <LegendaryMoment key={legend[0].key} l={legend[0]} onDone={() => setLegend((l) => l.slice(1))} /> : null}
    </>
  );
}

/** A Legendary badge unlocked: one quiet full-screen moment per badge (several wait their turn). */
function LegendaryMoment({ l, onDone }: { l: Legendary; onDone: () => void }) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(reduce ? 1 : 0.6);
  const glow = useSharedValue(0);
  useEffect(() => {
    tap('success');
    scale.set(reduce ? 1 : withSpring(1, motion.springSlow));
    glow.set(withDelay(250, withTiming(1, { duration: 900 })));
  }, [reduce, scale, glow]);
  const pic = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const halo = useAnimatedStyle(() => ({ opacity: glow.value * 0.9, transform: [{ scale: 0.8 + glow.value * 0.25 }] }));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      <View style={styles.lgx} accessibilityViewIsModal accessibilityLabel={`Legendary badge unlocked: ${l.title}`} testID="legendary">
        <Animated.View entering={FadeIn.duration(300)} style={{ alignItems: 'center', gap: 10, paddingHorizontal: 28 }}>
          <View style={{ width: 220, height: 220, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={[styles.halo, halo]} />
            <Animated.View style={[{ width: 190, height: 190 }, pic]}>
              <SvgUri uri={`${API_URL}/badge-art/${encodeURIComponent(l.theme || 'prism')}.svg?d=16`} width="100%" height="100%" />
            </Animated.View>
          </View>
          <Text style={styles.eyebrow}>LEGENDARY BADGE UNLOCKED</Text>
          <Text style={styles.lgTitle}>{l.title}</Text>
          {l.motto ? <Text style={styles.motto}>“{l.motto}”</Text> : null}
          <Text style={styles.lgEp}>+{l.ep || 500} EP</Text>
          <Text style={styles.motto}>It’s now your profile picture{l.serial ? ` · Learner No. ${Number(l.serial).toLocaleString()} to hold it` : ''}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Pressable onPress={() => { onDone(); router.push('/achievements'); }} accessibilityRole="button" style={[styles.lgBtn, { backgroundColor: bgc('rgba(255,255,255,0.14)') }]}>
              <Text style={styles.lgBtnText}>See it in the vault</Text>
            </Pressable>
            <Pressable onPress={onDone} accessibilityRole="button" style={[styles.lgBtn, { backgroundColor: bgc('#fff') }]} testID="legendary-continue">
              <Text style={[styles.lgBtnText, { color: palette.ink }]}>Continue</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stack: { position: 'absolute', left: 12, right: 12, gap: 8 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
    shadowColor: '#1F2A44', shadowOpacity: 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 5,
  },
  ic: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  icText: { fontFamily: font.textHeavy, fontSize: 13, color: '#9A6A10' },
  title: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  sub: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, marginTop: 2 },
  link: { fontFamily: font.textBold, color: palette.blue },
  lgx: { flex: 1, backgroundColor: '#1A2238', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255, 214, 120, 0.22)' },
  eyebrow: { fontFamily: font.textHeavy, fontSize: 12, letterSpacing: 1.6, color: '#FFD678', marginTop: 6 },
  lgTitle: { fontFamily: font.display, fontSize: 30, lineHeight: 36, color: '#fff', textAlign: 'center' },
  motto: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  lgEp: { fontFamily: font.textHeavy, fontSize: 20, color: '#FFD678' },
  lgBtn: { height: 46, paddingHorizontal: 20, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  lgBtnText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
});
