/**
 * Eschool app design system: "clean and calm", made for students.
 *
 * The "Eschool learner app" design kit: 60% calm neutrals (page #F1F4FC, white cards), 30% blue and navy, 10%
 * tassel amber for progress and rewards. Gabarito for headings, Open Sans for reading. 32 between sections, 24 at
 * the screen edges, 16 inside cards; corners 12 for controls and 16 for cards.
 */
import { installAppearance, isDark, SIZED, textScale } from '@/lib/appearance';

export const lightPalette = {
  /** Eschool blue: main buttons, the selected tab, active states. */
  blue: '#4361EE',
  /** Link text and pressed blue. */
  blueDeep: '#3451D9',
  /** Navy: headings on tints, the "key moment" cards. */
  blueInk: '#14193B',
  /** Blue tint: quiet buttons, selected rows, icon tiles. */
  blueSoft: '#E4EAFD',
  blueGlow: 'rgba(67, 97, 238, 0.16)',
  /** Success. */
  teal: '#14713A',
  tealSoft: '#DDF5E5',
  /** Tassel amber: progress and rewards only. */
  amber: '#F9B233',
  danger: '#C42B2B',
  dangerSoft: '#FDE5E5',

  /** Quiet tints for icon tiles and message boxes. */
  sky: '#E4EAFD',
  mint: '#DDF5E5',
  peach: '#FDEBDD',
  butter: '#FFF1D2',
  lilac: '#ECE6FA',
  rose: '#FBE6EF',

  /** Background and surfaces. */
  paper: '#F1F4FC',
  surface: '#FFFFFF',
  /** Text, from strongest to faintest. */
  ink: '#14193B',
  inkSoft: '#555C7D',
  inkMuted: '#555C7D',
  inkFaint: '#8A91B0',
  /** Dividers, progress tracks and field borders. */
  line: '#DDE2F0',
  /** Quiet buttons and soft insets. */
  fill: '#EDF0F9',
  lineStrong: '#8A91B0',
  onBlue: '#FFFFFF',
  onBlueSoft: 'rgba(255, 255, 255, 0.82)',
} as const;

/** The same colours for the dark screen (Settings > Appearance). */
export const darkPalette: { readonly [K in keyof typeof lightPalette]: string } = {
  blue: '#4361EE',
  blueDeep: '#9DB0FF',
  blueInk: '#C3CAEB',
  blueSoft: '#28315C',
  blueGlow: 'rgba(67, 97, 238, 0.24)',
  teal: '#6FD69A',
  tealSoft: '#173626',
  amber: '#F9B233',
  danger: '#FF9E9E',
  dangerSoft: '#421F29',
  sky: '#232B52',
  mint: '#173626',
  peach: '#3A2A20',
  butter: '#3D3013',
  lilac: '#2C2650',
  rose: '#3A2030',
  paper: '#0E1122',
  surface: '#1A1F38',
  ink: '#EDF0FB',
  inkSoft: '#A9B1D3',
  inkMuted: '#A9B1D3',
  inkFaint: '#7079A3',
  line: '#2E3557',
  fill: '#262C4A',
  lineStrong: '#7079A3',
  onBlue: '#FFFFFF',
  onBlueSoft: 'rgba(255, 255, 255, 0.82)',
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
  /** Headings: Gabarito. */
  display: 'Gabarito_700Bold',
  displayMedium: 'Gabarito_600SemiBold',
  displayItalic: 'Nunito_800ExtraBold_Italic',
  /** Everything you read: Open Sans. */
  text: 'OpenSans_400Regular',
  textMedium: 'OpenSans_500Medium',
  textSemi: 'OpenSans_600SemiBold',
  textBold: 'OpenSans_700Bold',
  /** Big numbers and grades. */
  textHeavy: 'Gabarito_700Bold',
  /** The Eschool wordmark keeps its own rounded face. */
  brand: 'Nunito_800ExtraBold',
} as const;

/** Type scale: friendly and roomy; titles are heavy but not shouty. */
const baseType = {
  hero: { fontFamily: font.display, fontSize: 28, lineHeight: 32, color: palette.ink },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: palette.ink },
  h3: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: palette.ink },
  body: { fontFamily: font.text, fontSize: 16, lineHeight: 24, color: palette.inkSoft },
  label: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.ink },
  small: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: palette.inkMuted },
  /** Small group labels ("Learning", "Your recent results"): sentence case, no shouting capitals. */
  overline: { fontFamily: font.textSemi, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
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
export const radii = { field: 12, button: 12, card: 16, sheet: 24, pill: 999 } as const;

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

/** The opening animation's blue (app icon, system splash, the logo screen): kept as it was. */
export const brandBlue = '#3D6EF5';
