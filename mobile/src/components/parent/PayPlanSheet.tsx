import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/settings/kit';
import { font, palette, radii, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { fgc } from '@/lib/appearance';

export type PlanOption = { key: string; name: string; tagline: string; features: string[]; prices: { amount: number; days: number }[] };
export type PayOptions = {
  ready: boolean; card: boolean; currency: string; plans: PlanOption[]; paybill?: string; till?: string; account_name?: string; confirm_time?: string;
};
export type PayChild = { id: number; first_name: string; name: string; plan: { key: string; name: string; time_left?: string | null; expires_on?: string | null } };

export const money = (n: number, cur = 'KES') => `${cur} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
export const lengthName = (d: number) => (d === 30 ? '1 month' : d === 90 ? '3 months' : d === 365 ? '12 months' : `${d} days`);

/** Pay for a child's plan, in the old page's steps: 1. child, plan and length; 2. card or M-Pesa; 3. done. */
export function PayPlanSheet({ visible, kids, options, start, onClose, onSent }: {
  visible: boolean; kids: PayChild[]; options: PayOptions; start?: number | null; onClose: () => void; onSent: () => void;
}) {
  const { height } = useWindowDimensions();
  return (
    <Sheet visible={visible} onClose={onClose} title="Pay for a plan">
      {visible ? (
        <ScrollView style={{ maxHeight: height * 0.74 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Steps kids={kids} o={options} start={start} onClose={onClose} onSent={onSent} />
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

function Steps({ kids, o, start, onClose, onSent }: { kids: PayChild[]; o: PayOptions; start?: number | null; onClose: () => void; onSent: () => void }) {
  const { api } = useSession();
  const [step, setStep] = useState(1);
  const [child, setChild] = useState<number>(start ?? kids[0]?.id ?? 0);
  const [plan, setPlan] = useState(o.plans[0]?.key ?? 'basic');
  const [days, setDays] = useState(30);
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  const kid = kids.find((k) => k.id === child);
  const planOf = (key: string) => o.plans.find((p) => p.key === key);
  const p = planOf(plan);
  const prices = p?.prices ?? [];
  const daysNow = prices.some((r) => r.days === days) ? days : prices[0]?.days ?? 30;
  const amount = prices.find((r) => r.days === daysNow)?.amount ?? 0;
  // Pro until it ends can't be swapped for Basic (Basic to Pro is an upgrade)
  const blocked = (key: string) => (kid?.plan.key === 'pro' && key === 'basic' ? kid.plan : null);
  const planNote = (() => {
    const b = o.plans.map((x) => blocked(x.key)).find(Boolean);
    if (b && kid) return `${kid.first_name} is on ${b.name} until ${b.expires_on}. You can renew ${b.name} now, or switch after it ends.`;
    if (kid?.plan.key === 'basic' && plan === 'pro') return 'Upgrade: Pro starts as soon as the payment is confirmed, and the Basic days left become Pro days (half as many, as Pro costs double).';
    if (kid && kid.plan.key !== 'free') return 'Paying for the same plan adds the time to the end of the current one.';
    return '';
  })();
  const account = `ES${child}`;
  const how = o.paybill
    ? [
        ['On your phone open M-Pesa and choose Lipa na M-Pesa, then Pay Bill.'],
        [`Enter business number ${o.paybill} and account number ${account} (this is ${kid?.first_name}'s Eschool number).`],
        [`Pay exactly ${money(amount, o.currency)}, then type the M-Pesa code from the confirmation SMS below.`],
      ]
    : [
        ['On your phone open M-Pesa and choose Lipa na M-Pesa, then Buy Goods and Services.'],
        [`Enter till number ${o.till} (${o.account_name}).`],
        [`Pay exactly ${money(amount, o.currency)}, then type the M-Pesa code from the confirmation SMS below.`],
      ];
  const box: [string, string][] = o.paybill
    ? [['Business no.', o.paybill], ['Account no.', account], ['Amount', String(amount)]]
    : [['Till no.', o.till ?? ''], ['Pay to', o.account_name ?? ''], ['Amount', String(amount)]];

  const sendCode = async () => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(c)) return setNote({ text: 'The M-Pesa code has 10 letters and numbers, like SJK3H7XQ2P.', bad: true });
    setBusy(true);
    setNote({ text: 'Sending…' });
    try {
      await api.old('/api/parent/payments', { method: 'POST', body: { student_id: child, plan, days: daysNow, reference: c, phone: phone.trim() } });
      setDone(
        `${money(amount, o.currency)} for ${kid?.first_name}'s ${p?.name} plan (${lengthName(daysNow)}) was sent with code ${c}. It will be checked ${o.confirm_time || 'soon'}, and the plan starts as soon as it is confirmed. You will get a notification.`,
      );
      setStep(3);
      setNote(null);
      onSent();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : 'Please try again.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  const payCard = async () => {
    setBusy(true);
    setNote({ text: 'Opening the secure payment page…' });
    try {
      const r = await api.old<{ redirect: string; payment_id: number }>('/api/parent/payments/online', { method: 'POST', body: { student_id: child, plan, days: daysNow, method: 'card' } });
      await WebBrowser.openBrowserAsync(r.redirect);
      setNote({ text: 'Confirming your card payment…' });
      for (let i = 0; i < 15; i++) {
        const s = await api
          .old<{ payment: { status: string; student_name: string; plan_name: string }; current?: { expires_on?: string } }>(`/api/parent/payments/${r.payment_id}/status`)
          .catch(() => null);
        if (s?.payment.status === 'confirmed') {
          setDone(`Payment received. ${s.payment.student_name} is on ${s.payment.plan_name}${s.current?.expires_on ? ` until ${s.current.expires_on}` : ''}.`);
          setStep(3);
          setNote(null);
          onSent();
          return;
        }
        if (s?.payment.status === 'failed') throw new Error("The card payment didn't go through. Nothing was charged. You can try again.");
        await new Promise((res) => setTimeout(res, 2000));
      }
      setNote({ text: 'Your payment is still being confirmed by the card company. The plan starts as soon as it does; you’ll get a notification.' });
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : 'Please try again.', bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <Text style={type.small}>{step === 1 ? 'Step 1 of 2 · Choose the plan' : step === 2 ? 'Step 2 of 2 · Pay' : 'Done'}</Text>
      {step === 1 ? (
        <>
          <Text style={styles.label}>Child</Text>
          <View style={{ gap: 8 }}>
            {kids.map((k) => (
              <Option
                key={k.id}
                on={child === k.id}
                onPress={() => {
                  setChild(k.id);
                  if (k.plan.key === 'pro' && plan === 'basic') setPlan('pro');
                }}
                title={k.name}
                sub={`now on ${k.plan.name}${k.plan.key !== 'free' && k.plan.time_left ? ` (${k.plan.time_left})` : ''}`}
              />
            ))}
          </View>
          <Text style={styles.label}>Plan</Text>
          <View style={{ gap: 8 }}>
            {o.plans.map((x) => (
              <Option
                key={x.key}
                on={plan === x.key}
                disabled={!!blocked(x.key)}
                onPress={() => setPlan(x.key)}
                title={x.name}
                icon={x.key === 'pro' ? 'crown' : 'star'}
                sub={`${x.tagline} · from ${money(x.prices[0]?.amount ?? 0, o.currency)}`}
                list={x.features}
              />
            ))}
          </View>
          {planNote ? <Text style={styles.info}>{planNote}</Text> : null}
          <Text style={styles.label}>How long</Text>
          <View style={styles.lengths}>
            {prices.map((r) => {
              const on = r.days === daysNow;
              return (
                <Pressable
                  key={r.days}
                  onPress={() => {
                    tap('select');
                    setDays(r.days);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={[styles.length, on && styles.lengthOn]}
                >
                  <Text style={styles.lengthName}>{lengthName(r.days)}</Text>
                  <Text style={styles.lengthPrice}>{money(r.amount, o.currency)}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.total}>
            <Text style={styles.totalLabel}>{p?.name} · {lengthName(daysNow)}</Text>
            <Text style={styles.totalValue}>{money(amount, o.currency)}</Text>
          </View>
          <Button title="Continue" onPress={() => setStep(2)} />
        </>
      ) : step === 2 ? (
        <>
          <View style={styles.total}>
            <Text style={styles.totalLabel}>{kid?.first_name} · {p?.name} · {lengthName(daysNow)}</Text>
            <Text style={styles.totalValue}>{money(amount, o.currency)}</Text>
          </View>
          {o.card ? (
            <>
              <Button title={`Pay ${money(amount, o.currency)} by card`} icon="coins" busy={busy} onPress={() => void payCard()} />
              <Text style={type.small}>On Stripe&apos;s secure page: card, Apple Pay, Google Pay and other ways to pay. Eschool never sees your card. The plan starts as soon as it goes through.</Text>
              {o.ready ? <Text style={[type.small, { textAlign: 'center' }]}>Or pay with M-Pesa</Text> : null}
            </>
          ) : null}
          {o.ready ? (
            <>
              <Text style={styles.label}>Pay with M-Pesa</Text>
              {how.map(([t], i) => (
                <View key={i} style={styles.how}>
                  <View style={styles.howNum}><Text style={styles.howNumText}>{i + 1}</Text></View>
                  <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
                </View>
              ))}
              <View style={styles.box}>
                {box.map(([k, v]) => (
                  <View key={k} style={styles.boxRow}>
                    <Text style={styles.boxKey}>{k}</Text>
                    {/* press and hold to copy, as with any text */}
                    <Text style={styles.boxVal} selectable>{k === 'Amount' ? money(Number(v), o.currency) : v}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.label}>M-Pesa code</Text>
              <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase())} maxLength={12} autoCapitalize="characters" autoComplete="off" placeholder="e.g. SJK3H7XQ2P" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="M-Pesa code" />
              <Text style={styles.label}>Phone that paid <Text style={type.small}>(optional)</Text></Text>
              <TextInput value={phone} onChangeText={setPhone} inputMode="tel" autoComplete="tel" maxLength={15} placeholder="07XX XXX XXX" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Phone that paid" />
            </>
          ) : null}
          {!o.card && !o.ready ? (
            <Text style={[styles.info, { backgroundColor: palette.butter }]}>Payments aren’t set up on Eschool yet, so plans can’t be paid here for now. Ask Eschool support how to pay.</Text>
          ) : null}
          {note ? <Text style={[type.small, note.bad && { color: palette.danger }]} accessibilityLiveRegion="polite">{note.text}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Back" quiet onPress={() => setStep(1)} /></View>
            {o.ready ? <View style={{ flex: 1.4 }}><Button title="Send M-Pesa code" icon="arrowRight" busy={busy} onPress={() => void sendCode()} /></View> : null}
          </View>
        </>
      ) : (
        <>
          <View style={styles.doneIcon}><Icon name="checkCircle" size={30} color={palette.teal} /></View>
          <Text style={[styles.body, { textAlign: 'center' }]}>{done}</Text>
          <Button title="Done" onPress={onClose} />
        </>
      )}
      {step === 1 && note ? <Text style={[type.small, note.bad && { color: palette.danger }]}>{note.text}</Text> : null}
    </View>
  );
}

function Option({ on, onPress, title, sub, icon, list, disabled }: {
  on: boolean; onPress: () => void; title: string; sub?: string; icon?: 'crown' | 'star'; list?: string[]; disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        tap('select');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      aria-checked={on}
      style={[styles.opt, on && styles.optOn, disabled && { opacity: 0.45 }]}
    >
      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {icon ? <Icon name={icon} size={15} color={icon === 'crown' ? '#6A55C8' : '#2F6FC2'} /> : null}
          <Text style={styles.optTitle}>{title}</Text>
        </View>
        {sub ? <Text style={type.small}>{sub}</Text> : null}
        {list?.map((f) => (
          <View key={f} style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
            <Icon name="check" size={13} color={palette.teal} stroke={2.4} />
            <Text style={[type.small, { flex: 1, color: palette.inkSoft }]}>{f}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

function Button({ title, onPress, quiet, busy, icon }: { title: string; onPress: () => void; quiet?: boolean; busy?: boolean; icon?: 'coins' | 'arrowRight' }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      style={({ pressed }) => [styles.btn, quiet && styles.btnQuiet, (pressed || busy) && { opacity: 0.8 }]}
    >
      {icon ? <Icon name={icon} size={16} color={quiet ? palette.ink: fgc('#fff')} /> : null}
      <Text style={[styles.btnText, quiet && { color: palette.ink }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.textBold, fontSize: 14, color: palette.ink, marginBottom: -6 },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  info: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: palette.inkSoft, backgroundColor: palette.sky, borderRadius: 12, padding: 12 },
  opt: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: palette.surface },
  optOn: { borderColor: palette.blue, backgroundColor: '#F6F8FF' },
  optTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioOn: { borderColor: palette.blue },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.blue },
  lengths: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  length: { flexGrow: 1, minWidth: 90, alignItems: 'center', paddingVertical: 10, borderRadius: 16, borderWidth: 1.5, borderColor: palette.line },
  lengthOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  lengthName: { fontFamily: font.textBold, fontSize: 14, color: palette.ink },
  lengthPrice: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkSoft, marginTop: 2 },
  total: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: palette.paper, borderRadius: 16, padding: 14 },
  totalLabel: { flex: 1, fontFamily: font.textSemi, fontSize: 14, color: palette.inkSoft },
  totalValue: { fontFamily: font.textHeavy, fontSize: 18, color: palette.ink },
  how: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  howNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  howNumText: { fontFamily: font.textHeavy, fontSize: 12, color: palette.blue },
  box: { borderRadius: 16, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  boxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  boxKey: { width: 96, fontFamily: font.textMedium, fontSize: 13, color: palette.inkMuted },
  boxVal: { flex: 1, fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radii.button, backgroundColor: palette.blue },
  btnQuiet: { backgroundColor: palette.paper },
  btnText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  doneIcon: { alignSelf: 'center', width: 64, height: 64, borderRadius: 32, backgroundColor: palette.mint, alignItems: 'center', justifyContent: 'center' },
});
