/**
 * Eschool app design system: "clean and calm", made for students.
 *
 * White and near-white surfaces, soft pastel tints to tell areas apart, one friendly blue for actions, mint for
 * success. Text is a soft navy, never pure black. One rounded typeface (Nunito) everywhere: heavier weights for
 * titles, so nothing looks like a bank statement. Colour is used sparingly; space does most of the work.
 */
import { installAppearance, isDark, SIZED, textScale } from '@/lib/appearance';

export const lightPalette = {
  /** Eschool blue, a little softer: buttons, links, the selected tab. */
  blue: '#3D6EF5',
  blueDeep: '#2F5BD8',
  /** Headings on pastel blue (was a dark navy card colour). */
  blueInk: '#24418F',
  blueSoft: '#EAF0FF',
  blueGlow: 'rgba(61, 110, 245, 0.16)',
  teal: '#22A88E',
  tealSoft: '#E2F6F0',
  amber: '#F2A33A',
  danger: '#D9534A',
  dangerSoft: '#FDEDEB',

  /** Pastel tints for cards and icon tiles. */
  sky: '#E6F3FF',
  mint: '#E3F6EE',
  peach: '#FFEEE4',
  butter: '#FFF6DA',
  lilac: '#EFEDFB',
  rose: '#FDECF1',

  /** Background and surfaces. */
  paper: '#F6F8FC',
  surface: '#FFFFFF',
  /** Text, from strongest to faintest. */
  ink: '#1F2A44',
  inkSoft: '#4A5572',
  inkMuted: '#7A839A',
  inkFaint: '#A8AFC0',
  /** Hairlines and field borders. */
  line: 'rgba(31, 42, 68, 0.07)',
  lineStrong: 'rgba(31, 42, 68, 0.14)',
  onBlue: '#FFFFFF',
  onBlueSoft: 'rgba(255, 255, 255, 0.78)',
} as const;

/** The same colours for the dark screen (Settings > Appearance). */
export const darkPalette: { readonly [K in keyof typeof lightPalette]: string } = {
  blue: '#5B86FF',
  blueDeep: '#4A74F0',
  blueInk: '#B4C6FF',
  blueSoft: '#1D2A4A',
  blueGlow: 'rgba(91, 134, 255, 0.22)',
  teal: '#34C4A6',
  tealSoft: '#15352F',
  amber: '#F2A33A',
  danger: '#EF6B62',
  dangerSoft: '#3A2022',
  sky: '#172A40',
  mint: '#16322A',
  peach: '#3A2A20',
  butter: '#383120',
  lilac: '#262340',
  rose: '#3A2029',
  paper: '#0E131D',
  surface: '#171E2B',
  ink: '#E9EDF6',
  inkSoft: '#BAC2D5',
  inkMuted: '#8B94AA',
  inkFaint: '#5F687E',
  line: 'rgba(255, 255, 255, 0.08)',
  lineStrong: 'rgba(255, 255, 255, 0.16)',
  onBlue: '#FFFFFF',
  onBlueSoft: 'rgba(255, 255, 255, 0.78)',
};

export const palette: { readonly [K in keyof typeof lightPalette]: string } = isDark ? darkPalette : lightPalette;
/** Status bar icons: dark on the light screen, light on the dark one. */
export const statusBar = isDark ? 'light' : 'dark';
export { isDark };

// every StyleSheet built after this point follows the chosen text size and screen
installAppearance();


/**
 * Weights, one step lighter than before: most text was ExtraBold, which made every screen look loud.
 * Titles are Bold, labels SemiBold, body Medium; ExtraBold is kept for big numbers only.
 */
export const font = {
  display: 'Nunito_700Bold',
  displayItalic: 'Nunito_800ExtraBold_Italic',
  text: 'Nunito_500Medium',
  textMedium: 'Nunito_500Medium',
  textSemi: 'Nunito_600SemiBold',
  textBold: 'Nunito_700Bold',
  textHeavy: 'Nunito_800ExtraBold',
} as const;

/** Type scale: friendly and roomy; titles are heavy but not shouty. */
const baseType = {
  hero: { fontFamily: font.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.4, color: palette.ink },
  title: { fontFamily: font.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.3, color: palette.ink },
  body: { fontFamily: font.text, fontSize: 16, lineHeight: 24, color: palette.inkSoft },
  label: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  small: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, letterSpacing: 0.1, color: palette.inkMuted },
  /** Small group labels ("Learning", "Your recent results"): sentence case, no shouting capitals. */
  overline: { fontFamily: font.textSemi, fontSize: 13, lineHeight: 18, letterSpacing: 0.1, color: palette.inkMuted },
} as const;

/** Sized to the chosen text size, and marked so StyleSheets that spread them don't size them again. */
function sized<T extends Record<string, { fontSize: number; lineHeight: number }>>(t: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(t)) {
    const fontSize = Math.round(v.fontSize * textScale * 10) / 10;
    out[k] = { ...v, fontSize, lineHeight: Math.round(v.lineHeight * textScale), [SIZED]: { fontSize } };
  }
  return out as T;
}
export const type = sized(baseType);

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radii = { field: 16, button: 18, sheet: 30, pill: 999 } as const;

/**
 * Motion. Springs settle without overshoot (damping ratio 1) unless a gesture threw them; press feedback
 * starts on touch-down. With "reduce motion" on, movement is replaced by short fades.
 */
export const motion = {
  spring: { dampingRatio: 1, duration: 400 },
  springSlow: { dampingRatio: 1, duration: 650 },
  pressScale: 0.97,
  pressMs: 150,
  fadeMs: 200,
} as const;

/** Kept for the screens not redesigned yet (home, welcome). */
export const colors = {
  primary: palette.blue,
  primaryDark: palette.blueDeep,
  primarySoft: palette.blueSoft,
  secondary: palette.teal,
  accent: palette.amber,
  success: palette.teal,
  danger: palette.danger,
  dangerSoft: palette.dangerSoft,
  successSoft: palette.tealSoft,
  bg: palette.paper,
  card: palette.surface,
  border: palette.lineStrong,
  ink: palette.ink,
  inkSoft: palette.inkSoft,
  muted: palette.inkMuted,
} as const;

export const radius = { md: 12, lg: 16 } as const;
