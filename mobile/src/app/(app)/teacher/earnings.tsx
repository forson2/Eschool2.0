import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { PillButton, Surface } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { Tile } from '@/components/parent/parts';
import { FormField, Group, SettingsPage, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type } from '@/constants/theme';
import { useSession } from '@/lib/session';

type Month = { month: string; lessons?: number; net: number; reference?: string };
type Payout = {
  currency: string; mpesa_available: boolean; phone: string | null; pay_day: number; share_pct: number;
  this_month: { net: number; taught: number; absent: number }; owed: Month[]; paid: Month[];
  stripe: { available: boolean; connected: boolean; ready: boolean; details_due: number };
};

/**
 * Earnings (the old teacher Settings > Earnings, /api/teacher/payout-info): this month, what is waiting to be sent,
 * pay day and Eschool's share, getting paid with Stripe (where Eschool has it) or to an M-Pesa number, and pay history.
 */
export default function Earnings() {
  const { api } = useSession();
  const toast = useToast();
  const [d, setD] = useState<Payout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);

  const load = useCallback(
    () => api.old<Payout>('/api/teacher/payout-info').then((r) => { setD(r); setError(null); }).catch((e) => setError(e instanceof Error ? e.message : 'Please try again.')),
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const cur = d?.currency || 'KES';
  const kes = (n: number) => `${cur} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const st = d?.stripe;
  const owedSum = (d?.owed ?? []).reduce((a, o) => a + (o.net || 0), 0);
  const lessons = (d?.this_month.taught || 0) + (d?.this_month.absent || 0);

  const stripe = async (url: string) => {
    setOpening(true);
    try {
      const r = await api.old<{ url: string }>(url, { method: 'POST', body: {} });
      await Linking.openURL(r.url);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setOpening(false);
    }
  };
  const savePhone = async () => {
    setSaving(true);
    try {
      setD(await api.old<Payout>('/api/teacher/payout-info', { method: 'POST', body: { phone } }));
      setPhone('');
      toast.show('Number saved.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage title="Earnings" refreshing={false} onRefresh={() => void load()}>
        {!d ? (
          error ? <Text style={styles.err}>{error}</Text> : <ActivityIndicator color={palette.blue} style={{ marginTop: 30 }} />
        ) : (
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)}>
            <Text style={styles.lead}>Money for the private lessons you teach. Eschool keeps a small share and sends the rest to you once a month.</Text>
            <View style={styles.tiles}>
              <Tile value={kes(d.this_month.net)} label="This month so far" sub={`${lessons} lesson${lessons === 1 ? '' : 's'}`} bg={palette.mint} />
              <Tile value={kes(owedSum)} label="Waiting to be sent" sub={d.owed.length ? undefined : 'Nothing waiting'} bg={palette.butter} />
              <Tile value={`Day ${d.pay_day || 1}`} label="Pay day each month" sub={`Eschool keeps ${d.share_pct || 0}%`} bg={palette.sky} />
            </View>

            {st?.available ? (
              <Group title="Get paid to your bank with Stripe" footer="Stripe pays Eschool's money into your bank account, in most countries. You add your bank and ID details on Stripe's own secure page; Eschool never sees them.">
                <View style={styles.box}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <Icon name={st.ready ? 'checkCircle' : st.connected ? 'clock' : 'link'} size={18} color={st.ready ? '#16a34a' : st.connected ? '#d97706' : palette.inkMuted} />
                    <Text style={styles.boxTitle}>{st.ready ? 'Stripe is set up' : st.connected ? 'Almost done' : 'Not set up yet'}</Text>
                  </View>
                  <Text style={type.small}>
                    {st.ready ? 'Your pay goes to your Stripe account on pay day, and Stripe sends it to your bank.'
                      : st.connected ? `${st.details_due ? `Stripe still needs ${st.details_due} detail${st.details_due === 1 ? '' : 's'} from you. ` : 'Stripe is checking your details. '}Finish on Stripe so Eschool can pay you.`
                      : 'It takes about 5 minutes. Have your bank details and an ID ready.'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                    {!st.ready ? <PillButton label={opening ? 'Opening Stripe...' : st.connected ? 'Finish on Stripe' : 'Set up Stripe'} disabled={opening} onPress={() => void stripe('/api/teacher/stripe/connect')} /> : null}
                    {st.connected ? <PillButton label="Open my Stripe" tone="quiet" disabled={opening} onPress={() => void stripe('/api/teacher/stripe/dashboard')} /> : null}
                  </View>
                </View>
              </Group>
            ) : null}

            {d.mpesa_available ? (
              <Group title="Your M-Pesa number" footer="Where Eschool sends your pay. Only you and the Eschool team can see it.">
                <View style={styles.box}>
                  {!d.phone && !st?.ready && !st?.available ? <Text style={styles.hint}>Add your M-Pesa number so Eschool can pay you.</Text> : null}
                  <FormField label="M-Pesa number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel"
                    placeholder={d.phone ? `Saved: ${d.phone} (type a new one to change it)` : '0712 345 678'} />
                  <View style={{ flexDirection: 'row' }}>
                    <PillButton label={saving ? 'Saving...' : 'Save number'} disabled={saving || !phone.trim()} onPress={() => void savePhone()} testID="save-phone" />
                  </View>
                </View>
              </Group>
            ) : null}

            <Group title="Pay history" footer="Months waiting to be sent, and months already paid.">
              {d.owed.length || d.paid.length ? (
                [...d.owed.map((o) => ({ ...o, owed: true })), ...d.paid.map((p) => ({ ...p, owed: false }))].map((m, i) => (
                  <View key={`${m.month}-${i}`} style={[styles.row, i > 0 && styles.divider]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.boxTitle}>{monthName(m.month)}</Text>
                      <Text style={type.small}>{m.owed ? `${m.lessons ?? 0} lesson${m.lessons === 1 ? '' : 's'} · waiting to be sent` : `Paid${m.reference ? ` · ${m.reference}` : ''}`}</Text>
                    </View>
                    <Text style={styles.amount}>{kes(m.net)}</Text>
                  </View>
                ))
              ) : (
                <Surface style={{ padding: 16, borderWidth: 0 }}>
                  <Text style={type.small}>No pay yet. Your first pay comes the month after your first taught lesson.</Text>
                </Surface>
              )}
            </Group>
          </Animated.View>
        )}
      </SettingsPage>
      {toast.element}
    </>
  );
}

const styles = StyleSheet.create({
  lead: { ...type.body, fontSize: 15, lineHeight: 22, marginBottom: 14 },
  err: { fontFamily: font.textSemi, fontSize: 14, color: palette.danger, marginTop: 20 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  box: { padding: 16, gap: 6 },
  boxTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  hint: { fontFamily: font.textSemi, fontSize: 13.5, color: palette.blueInk, backgroundColor: palette.blueSoft, padding: 10, borderRadius: 12, overflow: 'hidden', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  amount: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
});
