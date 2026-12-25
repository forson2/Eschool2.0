/**
 * Appearance (Settings > Appearance): text size and light / dark screen.
 *
 * Both are read once, synchronously, when the app starts, before any screen builds its styles, so every
 * StyleSheet in the app comes out at the right size and in the right colours. Changing them saves the choice
 * and restarts the app for a moment (see applyAppearance).
 */
import * as SecureStore from 'expo-secure-store';
import { Appearance, Platform, StyleSheet } from 'react-native';

export type ScreenMode = 'light' | 'dark' | 'system';
export type TextSize = 'small' | 'default' | 'large' | 'xlarge';

export const TEXT_SIZES: { key: TextSize; label: string; scale: number }[] = [
  { key: 'small', label: 'Small', scale: 0.9 },
  { key: 'default', label: 'Default', scale: 1 },
  { key: 'large', label: 'Large', scale: 1.12 },
  { key: 'xlarge', label: 'Extra large', scale: 1.25 },
];

const MODE_KEY = 'eschool.appearance.mode';
const SIZE_KEY = 'eschool.appearance.text';

function readSync(key: string): string | null {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItem(key);
  } catch {
    return null;
  }
}

function writeSync(key: string, value: string) {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
    else SecureStore.setItem(key, value);
  } catch {
    // storage blocked: the choice just doesn't stick
  }
}

const savedMode = readSync(MODE_KEY);
const savedSize = readSync(SIZE_KEY);

/** What was chosen (as saved). */
export const screenMode: ScreenMode = savedMode === 'dark' || savedMode === 'system' ? savedMode : 'light';
export const textSize: TextSize = TEXT_SIZES.some((t) => t.key === savedSize) ? (savedSize as TextSize) : 'default';

/** What the app is showing right now. */
export const isDark = screenMode === 'dark' || (screenMode === 'system' && Appearance.getColorScheme() === 'dark');
export const textScale = TEXT_SIZES.find((t) => t.key === textSize)!.scale;

/** Save new choices and restart the app so every screen uses them. */
export async function applyAppearance(mode: ScreenMode, size: TextSize) {
  writeSync(MODE_KEY, mode);
  writeSync(SIZE_KEY, size);
  if (Platform.OS === 'web') {
    globalThis.location?.reload();
    return;
  }
  const { reloadAppAsync } = await import('expo');
  await reloadAppAsync('Appearance changed');
}

// ---------------------------------------------------------------- colours for the dark screen

type RGBA = [number, number, number, number];

function parse(c: string): RGBA | null {
  const s = c.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
  return null;
}

function toHsl([r, g, b]: RGBA) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s, l };
}

function fromHsl(h: number, s: number, l: number, a: number) {
  const k = (n: number) => (n + h / 30) % 12;
  const q = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - q * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return a < 1 ? `rgba(${f(0)}, ${f(8)}, ${f(4)}, ${+a.toFixed(3)})` : `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

const BACKGROUND_PROPS = new Set(['backgroundColor', 'borderColor', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor']);
const TEXT_PROPS = new Set(['color', 'tintColor', 'textDecorationColor']);

/**
 * A colour written straight into a screen, turned for the dark screen: light backgrounds and hairlines go dark
 * (keeping their tint), dark text goes light. Brand colours in the middle (blue, green, amber) stay as they are.
 */
export function darkenColor(prop: string, value: string): string {
  const c = parse(value);
  if (!c) return value;
  const [r, g, b, a] = c;
  // the navy hairlines (ink at low opacity) become white at low opacity
  if (a < 1 && r < 80 && g < 80 && b < 110 && BACKGROUND_PROPS.has(prop) && a <= 0.3) return `rgba(255, 255, 255, ${+(Math.min(1, a * 1.15)).toFixed(3)})`;
  const { h, s, l } = toHsl(c);
  if (BACKGROUND_PROPS.has(prop)) {
    if (a < 1 && l < 0.5) return value; // dim scrims stay dim
    if (l >= 0.8) return fromHsl(h, s * 0.55, 0.1 + (1 - l) * 0.55, a);
    return value;
  }
  if (TEXT_PROPS.has(prop)) {
    // dark text goes light; coloured text (purple, green, deep blue) is lifted so it reads on dark cards
    if (l <= 0.4) return fromHsl(h, Math.min(1, s * 0.85), Math.min(0.94, 1.02 - l), a);
    if (l < 0.62 && s > 0.15) return fromHsl(h, Math.min(1, s * 0.9), 0.74, a);
    return value;
  }
  return value;
}

// ---------------------------------------------------------------- applying both to every StyleSheet

/** Marks the shared text styles (constants/theme `type`) as already sized, so they aren't enlarged twice. */
export const SIZED = Symbol('sized');

function adjust(style: Record<string | symbol, unknown>) {
  const out: Record<string | symbol, unknown> = { ...style };
  if (textScale !== 1 && typeof out.fontSize === 'number') {
    const sized = out[SIZED] as { fontSize?: number } | undefined;
    if (!sized || sized.fontSize !== out.fontSize) {
      out.fontSize = Math.round(out.fontSize * textScale * 10) / 10;
      if (typeof out.lineHeight === 'number') out.lineHeight = Math.round(out.lineHeight * textScale);
    }
  }
  if (isDark) {
    for (const k of Object.keys(out)) {
      const v = out[k];
      if (typeof v === 'string' && (BACKGROUND_PROPS.has(k) || TEXT_PROPS.has(k))) out[k] = darkenColor(k, v);
    }
  }
  return out;
}

let installed = false;
/** Runs from constants/theme before any screen's styles are built. */
export function installAppearance() {
  if (installed || (textScale === 1 && !isDark)) return;
  installed = true;
  const create = StyleSheet.create.bind(StyleSheet);
  (StyleSheet as { create: typeof StyleSheet.create }).create = ((styles: Record<string, Record<string, unknown>>) => {
    const next: Record<string, Record<string, unknown>> = {};
    for (const k of Object.keys(styles)) {
      const s = styles[k];
      next[k] = s && typeof s === 'object' && !Array.isArray(s) ? adjust(s) : s;
    }
    return create(next as never);
  }) as typeof StyleSheet.create;
}

/** A background colour written straight into a screen, as it should show on the current screen (light or dark). */
export const bgc = (value: string) => (isDark ? darkenColor('backgroundColor', value) : value);
/** A text or icon colour written straight into a screen, as it should show on the current screen. */
export const fgc = (value: string) => (isDark ? darkenColor('color', value) : value);
