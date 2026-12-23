import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/** Height of the sign-in hero (blue band) below the status bar, and how far the sheet overlaps it. */
export const HERO_BODY = 304;
export const SHEET_OVERLAP = 28;
export const heroHeight = (insetTop: number, body = HERO_BODY) => insetTop + body;

/**
 * The blue backdrop shared by the opening screen and the hero bands. It is always drawn at full screen size
 * and anchored to the top, so a shorter band simply shows its top part: the opening screen can shrink into
 * the hero without anything shifting.
 */
export function Backdrop() {
  const { width, height } = useWindowDimensions();
  return (
    <View style={[StyleSheet.absoluteFill, { height }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#2A63F0" />
            <Stop offset="0.55" stopColor="#2257E0" />
            <Stop offset="1" stopColor="#1A47C2" />
          </LinearGradient>
          <RadialGradient id="light" cx={width * 0.12} cy={-height * 0.04} r={width * 1.05} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.20" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#bg)" />
        <Rect width={width} height={height} fill="url(#light)" />
        {/* fine contour rings, like a map of where you're heading */}
        <G stroke="#FFFFFF" strokeOpacity={0.07} strokeWidth={1} fill="none">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Circle key={i} cx={width * 1.02} cy={height * 0.06} r={90 + i * 46} />
          ))}
        </G>
      </Svg>
    </View>
  );
}

/** Line drawing for the sign-in hero: an open book, a dotted path, and an orbit, with three sparks. */
export function Constellation({ size = 140 }: { size?: number }) {
  const spark = (x: number, y: number, s: number) =>
    `M${x} ${y - s} L${x + s * 0.28} ${y - s * 0.28} L${x + s} ${y} L${x + s * 0.28} ${y + s * 0.28} L${x} ${y + s} L${x - s * 0.28} ${y + s * 0.28} L${x - s} ${y} L${x - s * 0.28} ${y - s * 0.28} Z`;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={size} height={size} viewBox="0 0 180 180">
      <G stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.62}>
        {/* orbit */}
        <Ellipse cx={120} cy={62} rx={44} ry={15} transform="rotate(-24 120 62)" />
        <Ellipse cx={120} cy={62} rx={44} ry={15} transform="rotate(36 120 62)" />
        <Ellipse cx={120} cy={62} rx={44} ry={15} transform="rotate(96 120 62)" />
        {/* open book */}
        <Path d="M30 128c11-6 25-6 34 0v34c-9-6-23-6-34 0z" />
        <Path d="M64 128c9-6 23-6 34 0v34c-11-6-25-6-34 0z" />
        {/* the path from the book to the stars */}
        <Path d="M72 120c6-20 18-34 34-44" strokeDasharray="0.1 7" strokeWidth={2.8} />
      </G>
      <Circle cx={120} cy={62} r={5} fill="#FFFFFF" opacity={0.95} />
      <G fill="#FFFFFF">
        <Path d={spark(34, 52, 8)} opacity={0.85} />
        <Path d={spark(160, 128, 6)} opacity={0.6} />
        <Path d={spark(86, 22, 4)} opacity={0.5} />
      </G>
    </Svg>
    </View>
  );
}
