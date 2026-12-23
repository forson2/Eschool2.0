import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { font } from '@/constants/theme';

/** Eschool's graduation-cap mark (the same drawing as the website's logo). */
export function CapMark({ size = 28, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3L1 8l11 5 9-4.09V17h2V8L12 3z" fill={color} />
      <Path d="M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z" fill={color} opacity={0.72} />
    </Svg>
  );
}

/** The name's text style at a given mark size (used by Wordmark and the opening animation). */
export function nameStyle(size: number, color = '#fff') {
  return [styles.name, { color, fontSize: size * 0.82, letterSpacing: -size * 0.02 }];
}
export const wordmarkGap = (size: number) => size * 0.32;

/** Mark + name, in one row. `size` is the mark's size; the name scales with it. */
export function Wordmark({
  size = 26,
  color = '#fff',
  style,
}: {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.row, { gap: wordmarkGap(size) }, style]} accessible accessibilityRole="image" accessibilityLabel="Eschool">
      <CapMark size={size} color={color} />
      <Text style={nameStyle(size, color)}>Eschool</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { fontFamily: font.textHeavy, includeFontPadding: false },
});
