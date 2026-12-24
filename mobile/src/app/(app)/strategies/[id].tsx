import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, type IconName } from '@/components/Icon';
import { useToast } from '@/components/settings/kit';
import { font, motion, palette, radii, type } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { CAT_LABEL, CAT_TINT, EVIDENCE, EVIDENCE_HELP, ICON, TIME_LABEL, byId, type Me } from '@/lib/strategies';

/** One strategy's guide: what it is, an example, the steps to tick off, tips and what the research says. */
export default function StrategyGuide() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = byId(Number(id));
  const { api, user } = useSession();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const key = `strategySteps.${user?.email ?? 'guest'}.${s?.id}`;
  const [done, setDone] = useState<number[]>([]);
  const [likes, setLikes] = useState<{ n: number; liked: boolean } | null>(null);
  const [using, setUsing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // ticked steps are kept with the account's saved data, like the old page's browser storage
  useEffect(() => {
    if (!s) return;
    api
      .old<{ items: Record<string, string | null> }>('/api/storage')
      .then((d) => {
        try {
          setDone(JSON.parse(d.items[key] || '[]'));
        } catch {
          setDone([]);
        }
      })
      .catch(() => {});
    api
      .old<{ counts: Record<string, number>; liked: number[] }>('/api/strategies/likes')
      .then((d) => setLikes({ n: Number(d.counts?.[s.id] || 0), liked: (d.liked || []).includes(s.id) }))
      .catch(() => {});
    api
      .old<Me>('/api/strategies/me')
      .then((d) => setUsing(d.using.some((u) => u.sid === s.id)))
      .catch(() => {});
  }, [api, key, s]);

  const toggleStep = useCallback(
    (i: number) => {
      tap('select');
      setDone((old) => {
        const next = old.includes(i) ? old.filter((x) => x !== i) : [...old, i].sort((a, b) => a - b);
        void api.old('/api/storage', { method: 'POST', body: { user: user?.id, items: { [key]: JSON.stringify(next) } } }).catch(() => {});
        return next;
      });
    },
    [api, key, user?.id],
  );

  if (!s)
    return (
      <View style={{ flex: 1, backgroundColor: palette.paper }}>
        <ScreenHeader title="Strategy" />
        <Text style={[type.body, { padding: 20 }]}>This strategy wasn’t found.</Text>
      </View>
    );

  const ev = EVIDENCE[s.evidence];
  const tint = CAT_TINT[s.category];

  const like = async () => {
    if (!likes) return;
    setBusy('like');
    try {
      const d = await api.old<{ liked: boolean; likes: number }>(`/api/strategies/${s.id}/like`, { method: likes.liked ? 'DELETE' : 'POST' });
      setLikes({ n: d.likes, liked: d.liked });
      tap(d.liked ? 'success' : 'light');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };
  const use = async () => {
    const on = !using;
    setBusy('use');
    try {
      await api.old('/api/strategies/use', { method: 'POST', body: { sid: s.id, on } });
      setUsing(on);
      toast.show(on ? 'Added to your strategies.' : 'Removed from your strategies.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style="dark" />
      <ScreenHeader title={s.title} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 110, gap: 14 }} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <View style={[styles.icon, { backgroundColor: tint.bg }]}>
            <Icon name={ICON[s.id] ?? ('bulb' as IconName)} size={24} color={tint.fg} />
          </View>
          <Text style={[type.small, { flex: 1 }]}>{CAT_LABEL[s.category]} · {TIME_LABEL[s.timeRequired]} a session · {ev.label}</Text>
        </View>
        <Text style={styles.lead}>{s.longDescription}</Text>
        {s.example ? (
          <View style={[styles.section, { backgroundColor: palette.butter, borderColor: 'transparent' }]}>
            <SectionHead icon="book" title="Example" />
            <Text style={styles.body}>{s.example}</Text>
          </View>
        ) : null}
        <View style={styles.section} testID="guide-steps">
          <SectionHead icon="list" title="How to do it" right={done.length ? `${done.length} of ${s.steps.length} done` : 'Tick each step as you do it'} />
          {s.steps.map((step, i) => {
            const on = done.includes(i);
            return (
              <Pressable
                key={i}
                onPress={() => toggleStep(i)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={step}
                style={[styles.step, on && { backgroundColor: palette.mint }]}
              >
                <View style={[styles.stepNo, on && { backgroundColor: palette.teal }]}>
                  {on ? <Icon name="check" size={14} color="#fff" stroke={2.6} /> : <Text style={styles.stepNoText}>{i + 1}</Text>}
                </View>
                <Text style={[styles.stepText, on && { color: '#1F7A5A' }]}>{step}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.section}>
          <SectionHead icon="bulb" title="Tips" />
          {s.tips.map((t) => (
            <View key={t} style={styles.tipRow}>
              <Icon name="check" size={15} color={palette.teal} stroke={2.4} />
              <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
            </View>
          ))}
        </View>
        <View style={styles.section}>
          <SectionHead icon="flask" title="What the research says" />
          <View style={[styles.ev, { backgroundColor: ev.bg }]}><Text style={[styles.evText, { color: ev.color }]}>{ev.label}</Text></View>
          <Text style={styles.body}>{s.research}</Text>
          <Text style={type.small}>How we rate evidence: {EVIDENCE_HELP}</Text>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          onPress={like}
          disabled={!likes || busy === 'like'}
          accessibilityRole="button"
          accessibilityState={{ selected: !!likes?.liked }}
          accessibilityLabel={likes?.liked ? `Unlike ${s.title}` : `Like ${s.title}`}
          style={({ pressed }) => [styles.fBtn, styles.ghost, likes?.liked && { backgroundColor: palette.rose }, pressed && { transform: [{ scale: motion.pressScale }] }]}
        >
          <Icon name={likes?.liked ? 'heartFill' : 'heart'} size={17} color={likes?.liked ? '#D6456B' : palette.inkMuted} />
          <Text style={[styles.fText, { color: likes?.liked ? '#D6456B' : palette.ink }]}>{likes ? `${likes.liked ? 'Liked' : 'Like'} · ${likes.n}` : 'Like'}</Text>
        </Pressable>
        <Pressable
          onPress={use}
          disabled={using === null || busy === 'use'}
          accessibilityRole="button"
          accessibilityState={{ selected: !!using }}
          style={({ pressed }) => [styles.fBtn, styles.ghost, { flex: 1 }, using && { backgroundColor: palette.mint }, pressed && { transform: [{ scale: motion.pressScale }] }]}
        >
          {busy === 'use' ? <ActivityIndicator color={palette.blue} size="small" /> : <Icon name={using ? 'check' : 'plus'} size={16} color={using ? '#1F7A5A' : palette.ink} stroke={2.2} />}
          <Text style={[styles.fText, { color: using ? '#1F7A5A' : palette.ink }]}>{using ? 'Using it' : 'Use this strategy'}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.fBtn, { backgroundColor: palette.blue }, pressed && { transform: [{ scale: motion.pressScale }] }]}
        >
          <Text style={[styles.fText, { color: '#fff' }]}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

function SectionHead({ icon, title, right }: { icon: IconName; title: string; right?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} size={17} color={palette.blue} />
      <Text style={styles.h3}>{title}</Text>
      {right ? <Text style={[type.small, { marginLeft: 'auto' }]} accessibilityLiveRegion="polite">{right}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 50, height: 50, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  lead: { ...type.body, fontSize: 16, lineHeight: 25, color: palette.ink },
  section: { backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: palette.line },
  h3: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, backgroundColor: palette.paper },
  stepNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  stepNoText: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkSoft },
  stepText: { flex: 1, fontFamily: font.textSemi, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  tipRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  ev: { alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 3 },
  evText: { fontFamily: font.textBold, fontSize: 12 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.line },
  fBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 46, paddingHorizontal: 14, borderRadius: radii.button },
  ghost: { backgroundColor: palette.paper },
  fText: { fontFamily: font.textBold, fontSize: 14 },
});
