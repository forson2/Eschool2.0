import { useEffect } from 'react';
import { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { motion } from '@/constants/theme';
import { useIntro } from '@/lib/intro';

const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Entrance for a block of a screen: rises 16px and fades in, each block a little after the one above it.
 * It waits for the opening animation to start leaving, so the screen arrives as the blue folds away.
 * With "reduce motion" on it only fades.
 */
export function useEntrance(order: number, distance = 16) {
  const { phase } = useIntro();
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  const go = phase !== 'splash';

  useEffect(() => {
    if (!go) return;
    p.set(reduce ? withTiming(1, { duration: motion.fadeMs }) : withDelay(order * 55, withTiming(1, { duration: 520, easing: EASE_OUT })));
  }, [go, order, p, reduce]);

  return useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: reduce ? 0 : (1 - p.value) * distance }],
  }));
}
