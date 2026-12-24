import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { FormField, Group, ROW_PRESSED, Sheet, useToast } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { useSession } from '@/lib/session';

type Account = { id: number; name: string; initials: string; email_masked: string; avatar_url: string | null; current: boolean };

/**
 * Switch account and Add account (the old header menu, for learners): the learner accounts added on this phone, the
 * current one ticked; tap another to become it without signing out. Add account signs in with another learner
 * account's email and password, with the old site's checks (only learner accounts, up to the limit, wrong-password
 * waits).
 */
export function AccountsGroup() {
  const { api, switchAccount } = useSession();
  const [list, setList] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () => api.old<{ accounts: Account[] }>('/api/accounts').then((d) => { setList(d.accounts || []); setError(null); }).catch(() => setError('Couldn’t load accounts')),
    [api],
  );
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const go = async (a: Account) => {
    if (a.current || busy) return;
    tap('light');
    setBusy(a.id);
    try {
      await switchAccount(a.id);
      router.replace('/');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'Could not switch account', true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Group title="Switch account" footer="Accounts added here stay on this phone, so you can switch without signing out.">
        {!list && !error ? <ActivityIndicator color={palette.blue} style={{ margin: 16 }} /> : null}
        {error ? <Text style={[styles.meta, { padding: 16 }]}>{error}</Text> : null}
        {list?.map((a) => (
          <Pressable
            key={a.id}
            onPress={() => go(a)}
            disabled={a.current}
            accessibilityRole="button"
            accessibilityLabel={a.current ? `${a.name}, signed in now` : `Switch to ${a.name}`}
            style={({ pressed }) => [styles.row, pressed && !a.current && { backgroundColor: ROW_PRESSED }]}
            testID={`account-${a.id}`}
          >
            <Avatar url={a.avatar_url} initials={a.initials} id={a.id} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{a.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>{a.email_masked}</Text>
            </View>
            {busy === a.id ? <ActivityIndicator color={palette.blue} /> : a.current ? <Icon name="checkCircle" size={22} color={palette.teal} /> : <Text style={styles.switch}>Switch</Text>}
          </Pressable>
        ))}
        <Pressable onPress={() => setAdding(true)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { backgroundColor: ROW_PRESSED }]} testID="add-account">
          <View style={styles.plus}><Icon name="userPlus" size={18} color={palette.blue} /></View>
          <Text style={[styles.name, { color: palette.blue }]}>Add account</Text>
        </Pressable>
      </Group>
      <AddAccount open={adding} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); toast.show('Account added'); void load(); }} />
      {toast.element}
    </>
  );
}

function AddAccount({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const { api } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => { setEmail(''); setPassword(''); setError(null); onClose(); };
  const submit = async () => {
    if (!email.trim() || !password) { setError('Enter the email and password'); return; }
    setBusy(true);
    setError(null);
    try {
      await api.old('/api/accounts/add', { method: 'POST', body: { email: email.trim(), password } });
      setEmail('');
      setPassword('');
      onAdded();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add the account');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={open} onClose={close} title="Add account">
      <Text style={[styles.meta, { marginBottom: 14, fontSize: 14 }]}>Sign in with another student account to switch between accounts without logging out.</Text>
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <FormField label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="off" placeholder="name@example.com" testID="add-email" />
      <FormField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="off" placeholder="Enter password" testID="add-password" />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <Pressable onPress={close} accessibilityRole="button" style={[styles.btn, styles.btnQuiet]}><Text style={[styles.btnText, { color: palette.ink }]}>Cancel</Text></Pressable>
        <Pressable onPress={submit} disabled={busy} accessibilityRole="button" style={[styles.btn, busy && { opacity: 0.6 }]} testID="add-submit">
          <Text style={styles.btnText}>{busy ? 'Adding…' : 'Add account'}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  name: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted },
  switch: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  plus: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: font.textMedium, fontSize: 14, color: palette.danger, marginBottom: 10 },
  btn: { flex: 1, height: 50, borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  btnQuiet: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.lineStrong },
  btnText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
});
