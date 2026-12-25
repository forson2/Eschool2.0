import { StatusBar } from 'expo-status-bar';
import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Surface } from '@/components/home/parts';
import { SettingsPage } from '@/components/settings/kit';
import PARENT from '@/data/parentPolicies.json';
import TEACHER from '@/data/teacherPolicies.json';
import { useSession } from '@/lib/session';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { fgc } from '@/lib/appearance';

/** Policies: the privacy policy and the terms of service, word for word from the old parent (or teacher) Settings page. */
export default function Policies() {
  const { user } = useSession();
  const teacher = user?.role === 'teacher';
  const POLICIES = teacher ? TEACHER : PARENT;
  const [doc, setDoc] = useState<'privacy' | 'terms'>('privacy');
  const blocks = POLICIES[doc] as [string, string][];
  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title="Policies">
        <Text style={styles.lead}>{teacher ? 'The rules for teaching on Eschool, and how your data and your learners’ data are handled.' : 'The rules for using Eschool, and how your family’s data is handled.'}</Text>
        <View style={styles.tabs} accessibilityRole="tablist">
          {([['privacy', 'Privacy policy'], ['terms', 'Terms of service']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => { tap('select'); setDoc(k); }} accessibilityRole="tab" accessibilityState={{ selected: doc === k }} aria-selected={doc === k} style={[styles.tab, doc === k && styles.tabOn]}>
              <Text style={[styles.tabText, doc === k && { color: fgc('#fff') }]}>{l}</Text>
            </Pressable>
          ))}
        </View>
        <Surface style={{ padding: 18, gap: 8, marginTop: 14 }}>
          <Text style={type.small}>Last updated: {POLICIES.updated}</Text>
          {blocks.map(([kind, text], i) => (
            <View key={i} style={kind === 'li' ? { flexDirection: 'row', gap: 8, paddingLeft: 4 } : undefined}>
              {kind === 'li' ? <Text style={styles.body}>•</Text> : null}
              <Text style={[kind === 'h' ? styles.h : styles.body, kind === 'li' && { flex: 1 }]}>
                {text.split(/(\*\*[^*]+\*\*)/g).map((p, k) => (p.startsWith('**') ? <Text key={k} style={{ fontFamily: font.textBold, color: palette.ink }}>{p.slice(2, -2)}</Text> : <Fragment key={k}>{p}</Fragment>))}
              </Text>
            </View>
          ))}
        </Surface>
      </SettingsPage>
    </>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22 },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 14 },
  tab: { height: 38, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong, justifyContent: 'center' },
  tabOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  tabText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.inkSoft },
  h: { fontFamily: font.textBold, fontSize: 16, color: palette.ink, marginTop: 10 },
  body: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkSoft },
});
