import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { useDetails } from '@/components/settings/useDetails';
import { ChoiceRow, FormField, Group, PageState, Pill, SaveBar, SettingsPage, styles as kit, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { AREA_TIPS, CAREER_AREAS, CAREER_IDEAS, LEARNING_GOALS, STUDY_TIMES, STUDY_TIPS } from '@/lib/settings';

/** A tip that fades in under a choice. */
function Tip({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <Animated.View key={text} entering={FadeIn.duration(220)} style={styles.tip}>
      <Icon name="bulb" size={16} color="#B7791F" />
      <Text style={styles.tipText}>{text}</Text>
    </Animated.View>
  );
}

export default function CareerSettings() {
  const p = useDetails();
  const [now] = useState(() => Date.now());
  const toast = useToast();
  const d = p.draft;
  const picked = d ? d.fav_subjects.split(',').map((x) => x.trim()).filter(Boolean) : [];
  const lockedUntil = p.saved?.career_change_after ? new Date(p.saved.career_change_after) : null;
  const locked = lockedUntil && lockedUntil.getTime() > now ? lockedUntil : null;

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage
        title="Learning & career"
        footer={
          <SaveBar
            visible={p.dirty}
            busy={p.saving}
            onDiscard={p.discard}
            onSave={async () => {
              const problem = await p.save();
              toast.show(problem ?? 'Saved', !!problem);
            }}
          />
        }
      >
        {!d ? (
          <PageState loading={p.loading} error={p.error} onRetry={p.reload} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Text style={[type.body, { fontSize: 15, marginBottom: 2 }]}>
              Eschool uses this to pick your Daily Quiz, suggest courses and show careers that fit you.
            </Text>

            <Group title="Dream career">
              <View style={styles.pad}>
                <FormField
                  label="Dream career"
                  value={d.dream_career}
                  onChangeText={(v) => p.set('dream_career', v)}
                  placeholder="e.g. Doctor, Engineer, Designer…"
                  max={60}
                  error={p.errors.dream_career}
                  hint={locked ? undefined : 'Not sure yet? That\'s fine, leave it empty or pick "I\'m not sure yet" below.'}
                />
                {locked ? (
                  <View style={[styles.tip, { backgroundColor: palette.blueSoft, marginTop: -4, marginBottom: 14 }]}>
                    <Icon name="clock" size={16} color={palette.blue} />
                    <Text style={[styles.tipText, { color: palette.blueInk }]}>
                      You can change your dream career once a week. You can choose a new one from{' '}
                      {locked.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.
                    </Text>
                  </View>
                ) : null}
                <Text style={kit.fieldLabel}>Ideas</Text>
                <View style={styles.pills}>
                  {CAREER_IDEAS.map((c) => (
                    <Pill key={c} label={c} selected={d.dream_career.toLowerCase() === c.toLowerCase()} onPress={() => p.set('dream_career', d.dream_career === c ? '' : c)} />
                  ))}
                </View>
              </View>
            </Group>

            <Group title="Career area" footer={<Tip text={AREA_TIPS[d.career_area]} />}>
              {CAREER_AREAS.map(([k, label]) => (
                <ChoiceRow key={k} title={label} selected={d.career_area === k} onPress={() => p.set('career_area', d.career_area === k ? '' : k)} />
              ))}
            </Group>

            <Group title={`Favourite subjects · ${picked.length} of 5`} footer={p.errors.fav_subjects ? <Text style={kit.fieldError}>{p.errors.fav_subjects}</Text> : undefined}>
              <View style={[styles.pad, { paddingBottom: 16 }]}>
                <View style={[styles.pills, { marginTop: 0, marginBottom: 0 }]}>
                  {p.subjects.map((s) => {
                    const on = picked.includes(s);
                    return (
                      <Pill
                        key={s}
                        label={s}
                        selected={on}
                        disabled={!on && picked.length >= 5}
                        onPress={() => p.set('fav_subjects', (on ? picked.filter((x) => x !== s) : [...picked, s]).join(', '))}
                      />
                    );
                  })}
                </View>
              </View>
            </Group>

            <Group title="My main goal">
              {LEARNING_GOALS.map(([k, label]) => (
                <ChoiceRow key={k} title={label} selected={d.learning_goal === k} onPress={() => p.set('learning_goal', d.learning_goal === k ? '' : k)} />
              ))}
            </Group>

            <Group title="When I study best" footer={<Tip text={STUDY_TIPS[d.study_time]} />}>
              <View style={[styles.pad, { paddingBottom: 16 }]}>
                <View style={[styles.pills, { marginTop: 0, marginBottom: 0 }]}>
                  {STUDY_TIMES.map(([k, label]) => (
                    <Pill key={k} label={label} selected={d.study_time === k} onPress={() => p.set('study_time', d.study_time === k ? '' : k)} />
                  ))}
                </View>
              </View>
            </Group>
          </Animated.View>
        )}
      </SettingsPage>
      {toast.element}
    </>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 16 },
  tip: { flexDirection: 'row', gap: 9, alignItems: 'flex-start', backgroundColor: '#FDF4DF', borderRadius: 14, padding: 12, marginTop: 10 },
  tipText: { flex: 1, fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: '#7A4E0A' },
});
