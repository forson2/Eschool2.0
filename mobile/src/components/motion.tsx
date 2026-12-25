/**
 * Shared motion pieces, so every screen moves the same calm way:
 *  - PopIn / popIn: pop-ups grow from 97% while fading in (never from nothing).
 *  - Tap: anything tappable eases down to 97% on touch and settles back.
 *  - useShake: a short side-to-side shake when something is wrong.
 *  - Reveal: opens and closes to the content's real height instead of snapping.
 *  - FillBar: progress bars that move with transform, not by changing width.
 *  - dragSpring / rubber: gestures hand their speed to the spring, and pulling past the end meets resistance.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type GestureResponderEvent, type LayoutChangeEvent, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, {
  Easing, Keyframe, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import { usePress } from '@/components/auth/Buttons';
import { motion } from '@/constants/theme';

/** Fast start, gentle stop: things arrive quickly and settle softly. */
export const EASE_OUT = Easing.bezier(0.32, 0.72, 0, 1);
/** For things that change shape in place (open/close). */
export const EASE_INOUT = Easing.bezier(0.77, 0, 0.175, 1);
export const POP_MS = 250;

/** Entering animation for pop-ups and results: fade in while growing from 97%. */
export function popIn(delay = 0) {
  return new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.97 }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT.factory() },
  })
    .duration(POP_MS)
    .delay(delay);
}

/**
 * Use in place of a dialog card's View. It grows from 97% and fades in each time it appears.
 * With from="bottom" (for sheets pinned to the bottom) it slides up from below the screen instead.
 */
export function PopIn({ children, style, from = 'scale', ...rest }: ViewProps & { from?: 'scale' | 'bottom' }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: reduce ? 150 : from === 'bottom' ? 340 : POP_MS, easing: EASE_OUT }));
  }, [p, reduce, from]);
  const anim = useAnimatedStyle(() => {
    if (reduce) return { opacity: p.get() };
    if (from === 'bottom') return { transform: [{ translateY: (1 - p.get()) * 480 }] };
    return { opacity: p.get(), transform: [{ scale: 0.97 + 0.03 * p.get() }] };
  });
  return <Animated.View {...rest} style={[style, anim]}>{children}</Animated.View>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that eases down on touch and settles back, instead of jumping to a pressed size.
 * Takes the same props as Pressable (style may be a function of { pressed }).
 */
export function Tap({ style, onPressIn, onPressOut, scaleTo, ...rest }: PressableProps & { scaleTo?: number }) {
  const press = usePress(scaleTo);
  const [pressed, setPressed] = useState(false);
  const resolved = typeof style === 'function' ? style({ pressed, hovered: false } as PressableStateCallbackType) : style;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        press.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        press.onPressOut();
        onPressOut?.(e);
      }}
      style={[resolved as StyleProp<ViewStyle>, press.style]}
    />
  );
}

/** Shake sideways (0, -10, 10, -6, 6, -3, 0 px over 360 ms), for a wrong password or a missing field. */
export function useShake() {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const shake = () => {
    if (reduce) return;
    const step = (to: number) => withTiming(to, { duration: 60, easing: Easing.out(Easing.quad) });
    x.set(withSequence(step(-10), step(10), step(-6), step(6), step(-3), step(0)));
  };
  return { style, shake };
}

/**
 * Opens to the content's real height and closes back, instead of snapping. The content stays mounted
 * while it closes, then goes away (so screen readers and tests only see it when it's open).
 */
export function Reveal({ open, children, style }: { open: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const [kept, setKept] = useState(open);
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) setKept(true);
  }
  const h = useSharedValue(0);
  const p = useSharedValue(open ? 1 : 0);
  const openNow = useRef(open);
  // only hide it if it's still meant to be closed (it may have been opened again while closing)
  const finishClose = useCallback(() => {
    if (!openNow.current) setKept(false);
  }, []);
  useEffect(() => {
    openNow.current = open;
    const ms = reduce ? 0 : POP_MS;
    if (open) p.set(withTiming(1, { duration: ms, easing: EASE_INOUT }));
    else if (p.get() > 0) p.set(withTiming(0, { duration: ms, easing: EASE_INOUT }, (done) => {
      if (done) runOnJS(finishClose)();
    }));
  }, [open, p, reduce, finishClose]);
  const outer = useAnimatedStyle(() => ({ height: h.get() * p.get(), opacity: 0.4 + 0.6 * p.get() }));
  if (!kept) return null;
  return (
    <Animated.View style={[{ overflow: 'hidden' }, outer]}>
      <View style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, style]} onLayout={(e: LayoutChangeEvent) => h.set(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}

/**
 * A progress bar's fill that slides in with transform (smooth on any phone) rather than growing its width.
 * `value` is 0 to 100. Put it inside the track (which should have overflow: 'hidden').
 */
export function FillBar({ value, color, style, delay = 0, vertical }: { value: number; color: string; style?: StyleProp<ViewStyle>; delay?: number; vertical?: boolean }) {
  const reduce = useReducedMotion();
  const [size, setSize] = useState(0);
  const p = useSharedValue(0);
  const v = Math.max(0, Math.min(100, value));
  useEffect(() => {
    p.set(reduce ? v : withDelay(delay, withSpring(v, motion.springSlow)));
  }, [v, p, reduce, delay]);
  const anim = useAnimatedStyle(() => {
    const off = (1 - p.get() / 100) * size;
    return { transform: vertical ? [{ translateY: off }] : [{ translateX: -off }] };
  });
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} onLayout={(e) => setSize(vertical ? e.nativeEvent.layout.height : e.nativeEvent.layout.width)} pointerEvents="none">
      <Animated.View style={[{ width: '100%', height: '100%', backgroundColor: color, opacity: size ? 1 : 0 }, style, anim]} />
    </View>
  );
}

/** Spring for after a drag: no bounce, and it starts at the speed the finger let go with (px per second). */
export function dragSpring(velocity: number) {
  return { mass: 1, stiffness: 320, damping: 36, velocity };
}

/** Pulling past the end: the further you go, the less it follows, up to a small limit. */
export function rubber(over: number, limit = 64) {
  'worklet';
  const o = Math.max(0, over);
  return (limit * o) / (o + 150);
}

/** Turns its child (a chevron, say) smoothly to `deg` instead of snapping. */
export function Turn({ deg, children }: { deg: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  const r = useSharedValue(deg);
  useEffect(() => {
    r.set(reduce ? deg : withTiming(deg, { duration: POP_MS, easing: EASE_INOUT }));
  }, [deg, r, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get()}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
