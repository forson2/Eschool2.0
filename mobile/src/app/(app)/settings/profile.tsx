import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { CountryField } from '@/components/auth/CountryPicker';
import { ProgressRing } from '@/components/courses/parts';
import { Icon } from '@/components/Icon';
import { completeKeys, useDetails } from '@/components/settings/useDetails';
import { ChoiceRow, FormField, Group, NavRow, PageState, Pill, SaveBar, SettingsPage, Sheet, styles as kit, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { GRADES, type Details } from '@/lib/settings';

const TIMEZONES: [string, string][] = [
  ['Africa/Nairobi', 'East Africa Time (Nairobi, GMT+3)'], ['Africa/Kampala', 'Kampala (GMT+3)'],
  ['Africa/Dar_es_Salaam', 'Dar es Salaam (GMT+3)'], ['Africa/Kigali', 'Kigali (GMT+2)'],
  ['Africa/Lagos', 'West Africa (Lagos, GMT+1)'], ['Africa/Johannesburg', 'South Africa (GMT+2)'],
  ['Europe/London', 'London (GMT/BST)'], ['America/New_York', 'Eastern Time (US)'],
  ['America/Chicago', 'Central Time (US)'], ['America/Los_Angeles', 'Pacific Time (US)'],
  ['Asia/Kolkata', 'India (GMT+5:30)'], ['Australia/Sydney', 'Sydney (AEST)'],
];
const NICE: Partial<Record<keyof Details, string>> = {
  firstname: 'first name', lastname: 'last name', date_of_birth: 'date of birth', bio: 'bio', dream_career: 'dream career',
  career_area: 'career area', fav_subjects: 'favourite subjects', learning_goal: 'main goal', school: 'school', grade_level: 'grade', country: 'country',
};

/** "2009-0" -> "2009-0", "200905" -> "2009-05": the dashes go in by themselves. */
function dateMask(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('-');
}

export default function ProfileSettings() {
  const { user } = useSession();
  const learner = (user?.role ?? 'student') === 'student';
  const p = useDetails();
  const toast = useToast();
  const [tzOpen, setTzOpen] = useState(false);
  const d = p.draft;

  const keys = completeKeys(learner);
  const done = p.saved ? keys.filter((k) => String(p.saved![k] ?? '').trim()).length : 0;
  const missing = p.saved ? keys.filter((k) => !String(p.saved![k] ?? '').trim()).map((k) => NICE[k]) : [];
  const pct = Math.round((done / keys.length) * 100);

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage
        title="Personal details"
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
            <View style={styles.complete} accessible accessibilityLabel={`Your profile is ${pct}% complete`}>
              <ProgressRing value={pct} size={58} stroke={6} color={pct === 100 ? palette.teal : palette.blue} label={`${pct}%`} />
              <View style={{ flex: 1 }}>
                <Text style={styles.completeTitle}>{pct === 100 ? 'Your profile is complete' : 'Finish your profile'}</Text>
                <Text style={styles.completeText} numberOfLines={2}>
                  {pct === 100 ? 'Teachers and friends can get to know you.' : `Still to add: ${missing.join(', ')}.`}
                </Text>
              </View>
            </View>

            <Group title="Name">
              <View style={styles.pad}>
                <FormField label="First name" value={d.firstname} onChangeText={(v) => p.set('firstname', v)} error={p.errors.firstname} max={50} autoComplete="given-name" textContentType="givenName" />
                <FormField label="Last name" value={d.lastname} onChangeText={(v) => p.set('lastname', v)} error={p.errors.lastname} max={50} autoComplete="family-name" textContentType="familyName" />
              </View>
            </Group>

            <Group title="About you">
              <View style={styles.pad}>
                <FormField
                  label="Date of birth"
                  value={d.date_of_birth}
                  onChangeText={(v) => p.set('date_of_birth', dateMask(v))}
                  placeholder="YYYY-MM-DD"
                  keyboardType="number-pad"
                  error={p.errors.date_of_birth}
                  hint="Only you see this. It helps Eschool show what suits your age."
                />
                <FormField
                  label="Bio"
                  value={d.bio}
                  onChangeText={(v) => p.set('bio', v)}
                  multiline
                  max={300}
                  placeholder="Tell other learners a little about yourself, what you love learning and your goals…"
                  error={p.errors.bio}
                  hint="Other learners can read your bio. Don't write your phone number, home address or social media names."
                />
              </View>
            </Group>

            <Group title="School">
              <View style={styles.pad}>
                <FormField label="School name" value={d.school} onChangeText={(v) => p.set('school', v)} placeholder="e.g. Alliance High School" max={120} error={p.errors.school} />
                <Text style={kit.fieldLabel}>Grade</Text>
                <View style={styles.pills}>
                  {GRADES.map((g) => (
                    <Pill key={g} label={g} selected={d.grade_level === g} onPress={() => p.set('grade_level', d.grade_level === g ? '' : g)} />
                  ))}
                </View>
                {p.errors.grade_level ? <Text style={kit.fieldError}>{p.errors.grade_level}</Text> : null}
              </View>
            </Group>

            <Group title="Where you study" footer="Your courses follow the school curriculum of this country. Change it here any time.">
              <View style={[styles.pad, { paddingBottom: 2 }]}>
                <CountryField value={d.country} onChange={(c) => p.set('country', c)} error={p.errors.country} />
              </View>
              <NavRow icon="clock" color={palette.inkSoft} title="Timezone" value={TIMEZONES.find((t) => t[0] === (d.timezone || 'Africa/Nairobi'))?.[1] ?? d.timezone} onPress={() => setTzOpen(true)} />
            </Group>

            <Group title="Sign-in email">
              <NavRow icon="mail" color={palette.inkSoft} title={d.email} value="Change it in Account & security" onPress={() => router.push('/settings/security')} />
            </Group>

            <View style={styles.note}>
              <Icon name="lock" size={15} color={palette.inkMuted} />
              <Text style={styles.noteText}>Your badge picture is your profile picture. Learners choose a badge instead of uploading a photo.</Text>
            </View>
          </Animated.View>
        )}
      </SettingsPage>

      <Sheet visible={tzOpen} onClose={() => setTzOpen(false)} title="Timezone">
        <Text style={[type.small, { marginBottom: 10 }]}>Used for reminders, live classes and your streak days.</Text>
        <View style={kit.group}>
          {TIMEZONES.map(([k, label], i) => (
            <View key={k}>
              {i > 0 ? <View style={kit.hairline} /> : null}
              <ChoiceRow
                title={label}
                selected={(d?.timezone || 'Africa/Nairobi') === k}
                onPress={() => {
                  p.set('timezone', k);
                  setTzOpen(false);
                }}
              />
            </View>
          ))}
        </View>
      </Sheet>
      {toast.element}
    </>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 14 },
  complete: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16,
    backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent',
  },
  completeTitle: { fontFamily: font.textBold, fontSize: 16, color: palette.ink },
  completeText: { ...type.small, marginTop: 3, lineHeight: 18 },
  note: { flexDirection: 'row', gap: 8, marginTop: 22, marginHorizontal: 4 },
  noteText: { ...type.small, flex: 1, lineHeight: 19 },
});
