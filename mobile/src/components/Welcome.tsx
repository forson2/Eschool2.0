import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArrowRight, PrimaryButton } from '@/components/auth/Buttons';
import { Backdrop, Constellation } from '@/components/auth/Hero';
import { useEntrance } from '@/components/auth/useEntrance';
import { font, palette, type } from '@/constants/theme';
import { useSession } from '@/lib/session';

/**
 * Shown right after a learner creates an account. The three first steps from the website
 * (grade, dream career, badge picture) come to the app in a later part.
 */
export function Welcome() {
  const insets = useSafeAreaInsets();
  const { user, finishFirstStep } = useSession();
  const art = useEntrance(0, 10);
  const text = useEntrance(1);
  const action = useEntrance(3);
  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + 24 }]}>
      <StatusBar style="light" />
      <Backdrop />
      <View style={styles.center}>
        <Animated.View style={art}>
          <Constellation size={168} />
        </Animated.View>
        <Animated.View style={[{ alignItems: 'center' }, text]}>
          <Text style={styles.title} accessibilityRole="header">
            You’re in, <Text style={styles.italic}>{user?.firstname}.</Text>
          </Text>
          <Text style={styles.text}>Your Eschool account is ready. Let’s get you to your dashboard.</Text>
        </Animated.View>
      </View>
      <Animated.View style={[{ paddingHorizontal: 24 }, action]}>
        <PrimaryButton title="Go to my dashboard" onPress={finishFirstStep} icon={<ArrowRight color={palette.blue} />} color={palette.blue} style={styles.button} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.blue },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 28 },
  title: { ...type.hero, color: palette.onBlue, textAlign: 'center' },
  italic: { fontFamily: font.displayItalic },
  text: { fontFamily: font.textMedium, fontSize: 16, lineHeight: 24, color: palette.onBlueSoft, textAlign: 'center', marginTop: 12 },
  button: { backgroundColor: palette.surface, boxShadow: '0px 12px 28px -14px rgba(0, 0, 0, 0.45)' },
});
