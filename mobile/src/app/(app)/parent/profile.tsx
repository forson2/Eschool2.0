import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { FormField, Group, Pill, SaveBar, SettingsPage, useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar } from '@/constants/theme';
import { useSession } from '@/lib/session';

type D = Record<'firstname' | 'lastname' | 'email' | 'phone' | 'gender' | 'bio' | 'country' | 'city' | 'address' | 'timezone', string>;
const PERSONAL = ['firstname', 'lastname', 'phone', 'gender', 'bio'] as const;
const LOCATION = ['country', 'city', 'address', 'timezone'] as const;
const GENDERS: [string, string][] = [['', 'Prefer not to say'], ['female', 'Female'], ['male', 'Male'], ['other', 'Other']];
const TIMEZONES = ['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'Africa/Kigali', 'Africa/Addis_Ababa', 'Africa/Lagos', 'Africa/Accra', 'Africa/Johannesburg', 'Europe/London', 'America/New_York', 'America/Toronto', 'Asia/Kolkata', 'Australia/Sydney'];

/** A parent's (or a teacher's) personal details and location, as on the old parent and teacher Settings pages. */
export default function ParentProfile() {
  const { api, reloadUser, user } = useSession();
  const teacher = user?.role === 'teacher';
  const toast = useToast();
  const [saved, setSaved] = useState<D | null>(null);
  const [v, setV] = useState<D | null>(null);
  const [countries, setCountries] = useState<[string, string][]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [cq, setCq] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .old<{ details: D; countries: Record<string, string> }>('/api/profile/details')
      .then((r) => {
        const d = Object.fromEntries([...PERSONAL, ...LOCATION, 'email'].map((k) => [k, String((r.details as Record<string, unknown>)[k] ?? '')])) as D;
        setSaved(d);
        setV(d);
        setCountries(Object.entries(r.countries ?? {}).sort((a, b) => a[1].localeCompare(b[1])));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your details"));
  }, [api]);

  const set = (k: keyof D, val: string) => {
    setV((x) => (x ? { ...x, [k]: val } : x));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const changed = v && saved ? [...PERSONAL, ...LOCATION].filter((k) => v[k].trim() !== saved[k]) : [];
  const save = async () => {
    if (!v) return;
    const e: Record<string, string> = {};
    if (!v.firstname.trim()) e.firstname = 'First name is required.';
    if (!v.lastname.trim()) e.lastname = 'Last name is required.';
    setErrors(e);
    if (Object.keys(e).length) return toast.show('Please fix the highlighted fields.', true);
    const body = Object.fromEntries(changed.map((k) => [k, v[k].trim()]));
    setBusy(true);
    try {
      const r = await api.old<{ details: D }>('/api/profile/details', { method: 'POST', body });
      const d = Object.fromEntries([...PERSONAL, ...LOCATION, 'email'].map((k) => [k, String((r.details as Record<string, unknown>)[k] ?? '')])) as D;
      setSaved(d);
      setV(d);
      toast.show('Details saved.');
      await reloadUser().catch(() => {});
    } catch (err) {
      const errs = err instanceof ApiError ? ((err.body as { errors?: Record<string, string> })?.errors ?? {}) : {};
      setErrors(errs);
      toast.show(err instanceof Error ? err.message : 'Please try again.', true);
    } finally {
      setBusy(false);
    }
  };

  const shownCountries = cq.trim() ? countries.filter(([, n]) => n.toLowerCase().includes(cq.trim().toLowerCase())).slice(0, 8) : [];
  const tz = v?.timezone && !TIMEZONES.includes(v.timezone) ? [v.timezone, ...TIMEZONES] : TIMEZONES;

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage
        title="Personal details"
        footer={<SaveBar visible={changed.length > 0} busy={busy} onSave={() => void save()} onDiscard={() => { setV(saved); setErrors({}); toast.show('Changes discarded.'); }} />}
      >
        {!v ? (
          error ? <Text style={styles.err}>{error}</Text> : <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} />
        ) : (
          <>
            <Group title="Personal details" footer={teacher ? 'Your name is shown on your profile, your resources, your live classes and in messages.' : "Your name is shown to your children's teachers and on goals you set."}>
              <View style={{ padding: 14 }}>
                <FormField label="First name" value={v.firstname} onChangeText={(t) => set('firstname', t)} autoComplete="given-name" maxLength={50} error={errors.firstname} />
                <FormField label="Last name" value={v.lastname} onChangeText={(t) => set('lastname', t)} autoComplete="family-name" maxLength={50} error={errors.lastname} />
                <FormField label="Email address" value={v.email} editable={false} hint="Your sign-in email. To change it, go to Sign-in & security." />
                <FormField label="Phone number (optional)" value={v.phone} onChangeText={(t) => set('phone', t)} inputMode="tel" autoComplete="tel" placeholder="+254 712 345 678" maxLength={20} error={errors.phone} hint="Teachers you hire can use this to reach you about lessons." />
                <Text style={styles.label}>Gender (optional)</Text>
                <View style={styles.pills}>
                  {GENDERS.map(([k, l]) => <Pill key={k || 'none'} label={l} selected={v.gender === k} onPress={() => set('gender', k)} />)}
                </View>
                <FormField label="About you (optional)" value={v.bio} onChangeText={(t) => set('bio', t)} multiline max={300} maxLength={300} placeholder={teacher ? 'e.g. Mathematics teacher at a secondary school in Nakuru. I love making hard topics simple.' : "e.g. Mum of two. Happy to hear from my children's teachers any time."} error={errors.bio} hint="Shown on your profile." />
              </View>
            </Group>
            <Group title="Location & time zone" footer="Used for dates and times in your notifications and lesson bookings.">
              <View style={{ padding: 14 }}>
                <Text style={styles.label}>Country</Text>
                <Text style={styles.current}>{countries.find(([k]) => k === v.country)?.[1] ?? 'Choose a country'}</Text>
                <TextInput value={cq} onChangeText={setCq} placeholder="Type to change the country" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Search countries" />
                {shownCountries.map(([k, n]) => (
                  <Pressable key={k} onPress={() => { tap('select'); set('country', k); setCq(''); }} accessibilityRole="button" style={styles.country}>
                    <Text style={styles.countryText}>{n}</Text>
                  </Pressable>
                ))}
                {errors.country ? <Text style={styles.err}>{errors.country}</Text> : null}
                <View style={{ height: 14 }} />
                <FormField label="Town or city (optional)" value={v.city} onChangeText={(t) => set('city', t)} autoComplete="address-line2" maxLength={80} error={errors.city} />
                <FormField label="Address (optional)" value={v.address} onChangeText={(t) => set('address', t)} autoComplete="street-address" maxLength={200} error={errors.address} hint="Only used for in-person lessons you book." />
                <Text style={styles.label}>Time zone</Text>
                <View style={styles.pills}>
                  {tz.map((z) => <Pill key={z} label={z.replace(/_/g, ' ')} selected={v.timezone === z} onPress={() => set('timezone', z)} />)}
                </View>
              </View>
            </Group>
          </>
        )}
      </SettingsPage>
      {toast.element}
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: 8 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  current: { fontFamily: font.textBold, fontSize: 15, color: palette.blueInk, marginBottom: 8 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46 },
  country: { paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  countryText: { fontFamily: font.textSemi, fontSize: 14.5, color: palette.ink },
  err: { fontFamily: font.textSemi, fontSize: 13, color: palette.danger, marginTop: 6 },
});
