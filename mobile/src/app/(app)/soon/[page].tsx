import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon } from '@/components/Icon';
import { font, palette, statusBar, type } from '@/constants/theme';
import { pageByKey } from '@/lib/pages';

/** A part of Eschool that the app doesn't have yet: what it is, and that it works on the website meanwhile. */
export default function ComingSoon() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const p = pageByKey(String(page));
  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title={p?.label ?? 'Coming soon'} />
      <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={styles.card}>
        <View style={styles.icon}>
          <Icon name={p?.icon ?? 'sparkle'} size={30} color={palette.blue} />
        </View>
        <Text style={styles.title}>Coming to the app soon</Text>
        {p?.blurb ? <Text style={styles.text}>{p.blurb}</Text> : null}
        <View style={styles.note}>
          <Icon name="laptop" size={16} color={palette.inkSoft} />
          <Text style={styles.noteText}>
            You can already use it on the Eschool website{p ? `, under ${p.label}` : ''}. Everything you do there shows up here too.
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { margin: 20, marginTop: 8, padding: 24, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', alignItems: 'center' },
  icon: { width: 72, height: 72, borderRadius: 16, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { ...type.title, fontSize: 22, textAlign: 'center' },
  text: { ...type.body, fontSize: 15, textAlign: 'center', marginTop: 8 },
  note: { flexDirection: 'row', gap: 8, marginTop: 20, padding: 14, borderRadius: 16, backgroundColor: palette.paper, alignItems: 'flex-start' },
  noteText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft },
});
