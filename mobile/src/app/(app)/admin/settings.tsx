import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Head, Row, Tag, s as a } from '@/components/admin/parts';
import { FormField, Group, NavRow, SaveBar, SettingsPage, useToast } from '@/components/settings/kit';
import { palette } from '@/constants/theme';
import { ago, errText, plural, useAdmin, useAdminSend } from '@/lib/admin';
import { useSession } from '@/lib/session';

type Details = { details: { firstname: string; lastname: string; phone: string; email?: string } };
type Team = { me: number; team: { id: number; name: string; email: string; avatar_url: string | null; actions: number; last_at: string | null; last_action: string | null }[] };

/**
 * An admin's Settings (the old /admin-settings): your details (name and phone), your password and sign-in security
 * (the app's Security screen: password, sign-in alerts, devices, sign out everywhere), and the admin team with how
 * much each has done. The old page's appearance options only changed the website's admin pages, so they stay there.
 */
export default function AdminSettings() {
  const { user, reloadUser } = useSession();
  const details = useAdmin<Details>('/api/profile/details');
  const team = useAdmin<Team>('/api/admin/team');
  const send = useAdminSend();
  const toast = useToast();
  const [form, setForm] = useState<{ firstname: string; lastname: string; phone: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const base = details.data?.details;
  const f = form ?? (base ? { firstname: base.firstname ?? '', lastname: base.lastname ?? '', phone: base.phone ?? '' } : null);
  const dirty = !!f && !!base && (f.firstname.trim() !== (base.firstname ?? '') || f.lastname.trim() !== (base.lastname ?? '') || f.phone.trim() !== (base.phone ?? ''));
  const set = (k: 'firstname' | 'lastname' | 'phone', v: string) => f && setForm({ ...f, [k]: v });

  const save = async () => {
    if (!f) return;
    if (!f.firstname.trim() || !f.lastname.trim()) {
      toast.show('First and last name are both needed.', true);
      return;
    }
    setBusy(true);
    try {
      await send('/api/profile/details', { firstname: f.firstname.trim(), lastname: f.lastname.trim(), phone: f.phone.trim() });
      await details.load();
      setForm(null);
      await reloadUser();
      toast.show('Details saved.');
    } catch (e) {
      toast.show(errText(e, 'save your details'), true);
    }
    setBusy(false);
  };

  return (
    <SettingsPage
      title="Settings"
      refreshing={details.refreshing || team.refreshing}
      onRefresh={() => {
        void details.refresh();
        void team.refresh();
      }}
      footer={<SaveBar visible={dirty} busy={busy} onSave={save} onDiscard={() => setForm(null)} />}
    >
      <Head title="Your details" />
      {f ? (
        <View style={[a.card, { padding: 16, paddingBottom: 4 }]}>
          <FormField testID="as-first" label="First name" value={f.firstname} onChangeText={(v) => set('firstname', v)} autoComplete="given-name" />
          <FormField label="Last name" value={f.lastname} onChangeText={(v) => set('lastname', v)} autoComplete="family-name" />
          <FormField label="Email" value={user?.email ?? ''} editable={false} hint="Change it from Security." />
          <FormField label="Phone" value={f.phone} onChangeText={(v) => set('phone', v)} keyboardType="phone-pad" autoComplete="tel" />
        </View>
      ) : details.error ? (
        <Text style={a.err}>{details.error}</Text>
      ) : null}

      <Group title="Password and security">
        <NavRow testID="as-security" icon="shield" color={palette.teal} title="Password and sign-ins" value="Password, sign-in alerts, devices, sign out everywhere" onPress={() => router.push('/settings/security')} />
        <NavRow icon="bell" color={palette.amber} title="Notifications" value="What reaches your notification bell" onPress={() => router.push('/settings/notifications')} />
      </Group>

      <Head title="Admin team" />
      <View style={a.card}>
        {(team.data?.team ?? []).map((t, i) => (
          <Row
            key={t.id}
            first={i === 0}
            avatar={{ url: t.avatar_url, name: t.name, id: t.id }}
            title={t.name}
            meta={`${t.email} · ${plural(t.actions, 'action')}${t.last_at ? ` · last ${ago(t.last_at, team.now)}` : ''}`}
            right={t.id === team.data?.me ? <Tag label="You" tone="blue" /> : undefined}
            onPress={() => router.push(`/admin/person/${t.id}` as never)}
          />
        ))}
      </View>
      <Text style={[a.muted, { marginTop: 10 }]}>To add an admin, open the person under Users and change their account type to Admin.</Text>
      {toast.element}
    </SettingsPage>
  );
}
