import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CapMark, nameStyle as wordStyle, wordmarkGap } from '@/components/brand/Logo';
import { Backdrop, heroHeight, SHEET_OVERLAP } from '@/components/auth/Hero';
import { motion } from '@/constants/theme';
import { useIntro } from '@/lib/intro';

/** The logo's size on the opening screen, compared with its size in the hero. */
const START_SCALE = 2.1;
/** Shortest time the opening screen stays, so the logo is seen settling (about a second in all). */
const MIN_MS = 950;
const LOGO_LEFT = 24;
const LOGO_TOP = 16;
const LOGO_SIZE = 24;

/**
 * Opening animation. The app opens on Eschool blue (the same colour as the system splash, so there's no flash),
 * the logo eases in and settles without bouncing, then:
 *  - signed out: the blue folds up into the sign-in hero and the logo glides to its place in the corner;
 *  - signed in: the blue fades away to the home screen.
 * With "reduce motion" on, both are short fades.
 */
export function Splash({ ready, target }: { ready: boolean; target: 'auth' | 'app' }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { phase, setPhase } = useIntro();
  const [logo, setLogo] = useState<{ w: number; h: number } | null>(null);
  const [waited, setWaited] = useState(false);
  const started = useRef(false);

  const appear = useSharedValue(0);
  const name = useSharedValue(0);
  const fold = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (reduce) {
      appear.set(withTiming(1, { duration: motion.fadeMs }));
      name.set(withTiming(1, { duration: motion.fadeMs }));
    } else {
      appear.set(withSpring(1, { dampingRatio: 1, duration: 620 }));
      name.set(withDelay(140, withTiming(1, { duration: 420, easing: Easing.bezier(0.22, 1, 0.36, 1) })));
    }
    const t = setTimeout(() => setWaited(true), MIN_MS);
    return () => clearTimeout(t);
  }, [appear, name, reduce]);

  useEffect(() => {
    if (!ready || !waited || !logo || started.current) return;
    started.current = true;
    setPhase('leaving');
    const done = () => setPhase('done');
    if (target === 'auth' && !reduce) {
      fold.set(
        withSpring(1, motion.springSlow, (finished) => {
          if (finished) runOnJS(done)();
        }),
      );
    } else {
      fade.set(
        withTiming(0, { duration: reduce ? motion.fadeMs : 280, easing: Easing.out(Easing.quad) }, (finished) => {
          if (finished) runOnJS(done)();
        }),
      );
    }
  }, [ready, waited, logo, target, reduce, fold, fade, setPhase]);

  const endHeight = heroHeight(insets.top) - SHEET_OVERLAP;

  const sheetStyle = useAnimatedStyle(() => ({
    height: interpolate(fold.value, [0, 1], [height, endHeight]),
    opacity: fade.value,
  }));

  const dx = logo ? width / 2 - (LOGO_LEFT + logo.w / 2) : 0;
  const dy = logo ? height / 2 - (insets.top + LOGO_TOP + logo.h / 2) - 18 : 0;
  const logoStyle = useAnimatedStyle(() => {
    const scale = interpolate(fold.value, [0, 1], [START_SCALE, 1]) * interpolate(appear.value, [0, 1], [0.9, 1]);
    return {
      opacity: logo ? appear.value : 0,
      transform: [
        { translateX: interpolate(fold.value, [0, 1], [dx, 0]) },
        { translateY: interpolate(fold.value, [0, 1], [dy, 0]) + interpolate(appear.value, [0, 1], [8, 0]) },
        { scale: scale * interpolate(fade.value, [0, 1], [1.06, 1]) },
      ],
    };
  });
  const nameStyle = useAnimatedStyle(() => ({
    opacity: name.value,
    transform: [{ translateX: interpolate(name.value, [0, 1], [-6, 0]) }],
  }));

  if (phase === 'done') return null;

  return (
    <Animated.View style={[styles.sheet, sheetStyle]} pointerEvents={phase === 'leaving' ? 'none' : 'auto'}>
      <Backdrop />
      <Animated.View
        style={[styles.logo, { left: LOGO_LEFT, top: insets.top + LOGO_TOP }, logoStyle]}
        onLayout={(e) => setLogo({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        <View style={[styles.row, { gap: wordmarkGap(LOGO_SIZE) }]}>
          <CapMark size={LOGO_SIZE} />
          <Animated.Text style={[wordStyle(LOGO_SIZE), nameStyle]}>Eschool</Animated.Text>
        </View>
      </Animated.View>
      <View accessible accessibilityLabel="Eschool is opening" style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', zIndex: 100 },
  logo: { position: 'absolute' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
