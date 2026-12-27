import * as WebBrowser from 'expo-web-browser';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { useToast } from '@/components/settings/kit';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { Tap, PopIn } from '@/components/motion';
import { useFabRoom } from '@/components/shell/Notes';
import { fgc } from '@/lib/appearance';

type Plan = { key: string; name: string; tagline: string; features: string[]; missing?: string[]; ads?: boolean; prices?: { days: number; amount: number }[] };
type Options = {
  ready: boolean; any_ready: boolean; card: boolean; currency: string; plans: Plan[]; free_plan: Plan;
  paybill?: string; till?: string; account_name?: string; confirm_time?: string;
};
type Payment = { id: number; parent_id: number; student_id: number; plan_name: string; days: number; amount: number; reference: string; paid_with?: string; status: string; note?: string | null; created_at: string };
type Data = { independent: boolean; has_parent: boolean; current: { key: string; name: string; time_left?: string | null; expires_on?: string | null; expired_plan?: string | null }; options: Options; payments: Payment[] };

const money = (n: number, cur?: string) => `${cur || 'KES'} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const length = (days: number) => (days === 365 ? '1 year' : `${days} days`);
const shortDate = (s: string) => {
  const d = new Date(String(s || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s || '') ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const PAY_STATUS: Record<string, [string, string, string]> = {
  pending: ['Being checked', palette.butter, '#9A6A10'], confirmed: ['Confirmed', palette.mint, '#1F8A6A'],
  rejected: ['Not accepted', palette.dangerSoft, '#C4362D'], cancelled: ['Withdrawn', palette.paper, palette.inkMuted],
};
const TINT: Record<string, { bg: string; fg: string; icon: IconName }> = {
  free: { bg: palette.paper, fg: palette.inkSoft, icon: 'book' },
  basic: { bg: palette.sky, fg: fgc('#2F6FC2'), icon: 'star' },
  pro: { bg: palette.lilac, fg: fgc('#6A55C8'), icon: 'crown' },
};

/** Your Eschool plan: Free, Basic and Pro with their prices, buying one, and your payments. */
export default function PlansScreen() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, number>>({});
  const [buying, setBuying] = useState<{ plan: Plan; days: number } | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setD(await api.old<Data>('/api/learner/plan'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load your plan.');
    }
  }, [api]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const c = d?.current;
  const o = d?.options;
  const heroText = !c
    ? 'Loading…'
    : c.key === 'free'
      ? `${c.expired_plan ? `Your ${c.expired_plan} plan has ended. You’re on Free.` : 'You’re on the Free plan.'} Choose a plan below to get more.`
      : `You’re on ${c.name}: ${c.time_left || ''}${c.expires_on ? ` (until ${c.expires_on})` : ''}.`;

  const withdraw = async (id: number) => {
    setSure(null);
    try {
      await api.old(`/api/parent/payments/${id}`, { method: 'DELETE' });
      await load();
      toast.show('Payment withdrawn.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Plans" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 40 + fabRoom, gap: 14 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.blue} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <View style={styles.hero} testID="plans-hero">
          <Text style={styles.heroTitle}>Your Eschool plan</Text>
          <Text style={styles.heroText}>{heroText}</Text>
          <Pressable onPress={() => router.push('/teachers')} accessibilityRole="button" style={styles.heroBtn}>
            <Icon name="users" size={15} color={palette.blue} />
            <Text style={styles.heroBtnText}>Private teachers</Text>
          </Pressable>
        </View>
        {d?.has_parent ? (
          <View style={styles.info}>
            <Icon name="family" size={17} color="#2F6FC2" />
            <Text style={[styles.body, { flex: 1 }]}>You can pay for your plan yourself here, or your parent can pay for it from their Eschool account.</Text>
          </View>
        ) : null}

        {!d || !o || !c ? (
          error ? <Text style={type.small}>{error}</Text> : <ActivityIndicator color={palette.blue} style={{ marginTop: 20 }} />
        ) : (
          <>
            {[o.free_plan, ...o.plans].filter(Boolean).map((p) => {
              const mine = c.key === p.key;
              const tint = TINT[p.key] ?? TINT.basic;
              const sel = pick[p.key] || p.prices?.[0]?.days;
              return (
                <View key={p.key} style={[styles.card, mine && { borderColor: tint.fg, borderWidth: 2 }]} testID={`plan-${p.key}`}>
                  <View style={styles.cardTop}>
                    <View style={[styles.planIcon, { backgroundColor: tint.bg }]}><Icon name={tint.icon} size={20} color={tint.fg} /></View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={styles.planName}>{p.name}</Text>
                        {mine ? <View style={styles.yours}><Text style={styles.yoursText}>Your plan</Text></View> : null}
                      </View>
                      <Text style={type.small}>{p.tagline}</Text>
                    </View>
                  </View>
                  <View style={{ gap: 6 }}>
                    {p.features.map((f) => <Feature key={f} text={f} />)}
                    {p.key === 'free' ? <Feature text="Shows ads" kind="ad" /> : null}
                    {(p.missing || []).map((f) => <Feature key={f} text={f} kind="no" />)}
                  </View>
                  {p.key === 'free' ? (
                    <>
                      <Text style={styles.freePrice}>{money(0, o.currency)} <Text style={type.small}>always free</Text></Text>
                      {mine ? <Text style={type.small}>Free shows ads. Basic and Pro have none.</Text> : null}
                    </>
                  ) : (
                    <>
                      <View style={styles.prices} accessibilityLabel={`${p.name} length`}>
                        {(p.prices || []).map((x) => (
                          <Pressable key={x.days} onPress={() => { tap('select'); setPick((old) => ({ ...old, [p.key]: x.days })); }} accessibilityRole="button" accessibilityState={{ selected: x.days === sel }} style={[styles.price, x.days === sel && styles.priceOn]}>
                            <Text style={[styles.priceAmount, x.days === sel && { color: palette.blue }]}>{money(x.amount, o.currency)}</Text>
                            <Text style={type.small}>{length(x.days)}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <Tap
                        onPress={() => { tap('light'); setBuying({ plan: p, days: sel! }); }}
                        disabled={!o.any_ready}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.buy, !o.any_ready && { backgroundColor: palette.paper }]}
                      >
                        <Icon name={o.any_ready ? 'bolt' : 'clock'} size={16} color={o.any_ready ? '#fff' : palette.inkMuted} />
                        <Text style={[styles.buyText, !o.any_ready && { color: palette.inkMuted }]}>
                          {o.any_ready ? `${mine ? 'Renew' : c.key === 'basic' && p.key === 'pro' ? 'Upgrade to' : 'Get'} ${p.name}` : 'Coming soon'}
                        </Text>
                      </Tap>
                      {!o.any_ready ? (
                        <Text style={type.small}>
                          Buying plans opens soon. Until then you can get plan days with EP on the{' '}
                          <Text style={styles.link} onPress={() => router.push('/points')}>Points page</Text>.
                        </Text>
                      ) : null}
                    </>
                  )}
                </View>
              );
            })}

            <Text style={styles.sec}>Payments</Text>
            <View style={styles.card} testID="payments">
              {!d.payments.length ? (
                <Text style={type.small}>No payments yet.</Text>
              ) : (
                d.payments.map((p) => {
                  const st = PAY_STATUS[p.status] ?? [p.status, palette.paper, palette.inkMuted];
                  return (
                    <View key={p.id} style={styles.payRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.payTitle}>{p.plan_name} · {length(p.days)}</Text>
                        <Text style={type.small}>{shortDate(p.created_at)} · {money(p.amount, o.currency)} · {p.paid_with || p.reference}</Text>
                        {p.note ? <Text style={type.small}>{p.note}</Text> : null}
                        {p.parent_id !== p.student_id ? <Text style={type.small}>Paid by your parent</Text> : null}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <View style={[styles.pill, { backgroundColor: st[1] }]}><Text style={[styles.pillText, { color: st[2] }]}>{st[0]}</Text></View>
                        {p.parent_id === p.student_id && p.status === 'pending' ? (
                          <Pressable onPress={() => (sure === p.id ? void withdraw(p.id) : setSure(p.id))} accessibilityRole="button" style={[styles.small, sure === p.id && { backgroundColor: palette.danger }]}>
                            <Text style={[styles.smallText, sure === p.id && { color: fgc('#fff') }]}>{sure === p.id ? 'Sure?' : 'Withdraw'}</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </>
        )}
      </ScrollView>

      {buying && o ? <Buy plan={buying.plan} days={buying.days} o={o} onClose={() => setBuying(null)} onDone={async (t) => { setBuying(null); await load(); toast.show(t); }} /> : null}
    </View>
  );
}

function Feature({ text, kind }: { text: string; kind?: 'no' | 'ad' }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Icon name={kind === 'no' ? 'x' : kind === 'ad' ? 'alert' : 'check'} size={15} color={kind === 'no' ? palette.inkFaint : kind === 'ad' ? palette.amber : palette.teal} stroke={2.4} />
      <Text style={[styles.body, { flex: 1 }, kind === 'no' && { color: palette.inkFaint }]}>{text}</Text>
    </View>
  );
}

/** Buying a plan: by card (Stripe's page) or with an M-Pesa code, as on the old page. */
function Buy({ plan, days, o, onClose, onDone }: { plan: Plan; days: number; o: Options; onClose: () => void; onDone: (t: string) => void }) {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const price = plan.prices?.find((x) => x.days === days);
  const [ref, setRef] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const where = o.paybill ? `Paybill ${o.paybill}, account ${o.account_name}` : o.till ? `Till number ${o.till}` : '';

  const card = async () => {
    setBusy(true);
    setMsg('Opening the secure payment page…');
    try {
      const r = await api.old<{ redirect: string; payment_id: number }>('/api/parent/payments/online', { method: 'POST', body: { plan: plan.key, days, method: 'card' } });
      await WebBrowser.openBrowserAsync(r.redirect);
      setMsg('Confirming your card payment…');
      for (let i = 0; i < 15; i++) {
        const s = await api.old<{ payment: { status: string; plan_name: string }; current?: { expires_on?: string } }>(`/api/parent/payments/${r.payment_id}/status`).catch(() => null);
        if (s?.payment.status === 'confirmed') return onDone(`Payment received. You’re on ${s.payment.plan_name}${s.current?.expires_on ? ` until ${s.current.expires_on}` : ''}.`);
        if (s?.payment.status === 'failed') throw new Error('The card payment didn’t go through. Nothing was charged. You can try again.');
        await new Promise((res) => setTimeout(res, 2000));
      }
      onDone('Your payment is still being confirmed by the card company. Your plan starts as soon as it does; you’ll get a notification.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };
  const mpesa = async () => {
    setBusy(true);
    setMsg('Sending…');
    try {
      await api.old('/api/parent/payments', { method: 'POST', body: { plan: plan.key, days, reference: ref.trim(), phone: phone.trim() } });
      onDone('Payment sent. Eschool checks it and your plan starts as soon as it’s confirmed.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <PopIn from="bottom" style={[styles.panel, { paddingBottom: insets.bottom + 16 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.panelTitle}>Get {plan.name}</Text>
                <Text style={type.small}>{length(days)} · {money(price?.amount ?? 0, o.currency)}</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}><Icon name="x" size={18} color={palette.inkSoft} /></Pressable>
            </View>
            {o.card ? (
              <>
                <Pressable onPress={() => void card()} disabled={busy} accessibilityRole="button" style={styles.buy}>
                  <Icon name="coins" size={16} color="#fff" />
                  <Text style={styles.buyText}>Pay {money(price?.amount ?? 0, o.currency)} by card</Text>
                </Pressable>
                <Text style={type.small}>On Stripe’s secure page: card, Apple Pay, Google Pay and other ways to pay. Eschool never sees your card. Your plan starts as soon as it goes through.</Text>
              </>
            ) : null}
            {o.ready ? (
              <>
                {o.card ? <Text style={[type.small, { textAlign: 'center' }]}>or pay with M-Pesa</Text> : null}
                <View style={styles.info}>
                  <Text style={styles.body}>Pay {money(price?.amount ?? 0, o.currency)} with M-Pesa to {where}. Then type the M-Pesa code from the confirmation message below. Eschool checks it {o.confirm_time || ''}.</Text>
                </View>
                <Text style={styles.label}>M-Pesa code *</Text>
                <TextInput value={ref} onChangeText={(v) => setRef(v.toUpperCase())} maxLength={12} autoCapitalize="characters" placeholder="e.g. SJK3H7XQ2P" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="M-Pesa code" />
                <Text style={styles.label}>Phone that paid</Text>
                <TextInput value={phone} onChangeText={setPhone} inputMode="tel" maxLength={15} placeholder="07…" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Phone that paid" />
              </>
            ) : null}
            {msg ? <Text style={[type.small, !/…$/.test(msg) && { color: palette.danger }]} accessibilityLiveRegion="polite">{msg}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
              <Pressable onPress={onClose} accessibilityRole="button" style={styles.small}><Text style={styles.smallText}>Cancel</Text></Pressable>
              {o.ready ? (
                <Pressable onPress={() => void mpesa()} disabled={busy} accessibilityRole="button" style={[styles.small, { backgroundColor: palette.blue }]}>
                  <Text style={[styles.smallText, { color: fgc('#fff') }]}>Send M-Pesa code</Text>
                </Pressable>
              ) : null}
            </View>
          </ScrollView>
        </PopIn>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', borderRadius: 16, padding: 18, gap: 6, marginTop: 4 },
  kicker: { ...type.overline, color: '#6A55C8' },
  heroTitle: { fontFamily: font.textHeavy, fontSize: 19, lineHeight: 24, color: palette.ink },
  heroText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkSoft },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: palette.blueSoft, marginTop: 6 },
  heroBtnText: { fontFamily: font.textBold, fontSize: 13, color: palette.blue },
  info: { flexDirection: 'row', gap: 10, backgroundColor: palette.sky, borderRadius: 16, padding: 12 },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: 'transparent' },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  planIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  planName: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  yours: { backgroundColor: palette.mint, borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 2 },
  yoursText: { fontFamily: font.textBold, fontSize: 11, color: '#1F8A6A' },
  freePrice: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  prices: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  price: { flexGrow: 1, minWidth: 90, alignItems: 'center', paddingVertical: 10, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line },
  priceOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  priceAmount: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  buy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: radii.button, backgroundColor: palette.blue },
  buyText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  link: { fontFamily: font.textBold, color: palette.blue },
  sec: { fontFamily: font.textBold, fontSize: 15, color: palette.ink, marginTop: 4 },
  payRow: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: palette.line },
  payTitle: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  pill: { borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontFamily: font.textBold, fontSize: 11.5 },
  small: { height: 36, paddingHorizontal: 12, borderRadius: 12, backgroundColor: palette.paper, justifyContent: 'center' },
  smallText: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(15,22,38,0.45)', justifyContent: 'flex-end' },
  panel: { backgroundColor: palette.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, padding: 20, maxHeight: '90%' },
  panelTitle: { fontFamily: font.display, fontSize: 20, color: palette.ink },
  close: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46 },
});
