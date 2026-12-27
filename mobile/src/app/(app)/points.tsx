import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { tint } from '@/components/courses/parts';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon, fromFa } from '@/components/Icon';
import { PageState, Sheet, styles as kit, useToast } from '@/components/settings/kit';
import { font, palette, statusBar, type, isDark } from '@/constants/theme';
import { useQueryLike } from '@/lib/use-query-like';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';
import { fgc } from '@/lib/appearance';

type Reward = {
  key: string; group: 'plans' | 'titles' | 'frames'; title: string; cost: number; desc: string; icon: string; color: string;
  tag: string | null; plan: string | null; days: number | null; owned: boolean; equipped: boolean; affordable: boolean; blocked: string | null;
};
type HistoryItem = { type: 'earn' | 'spend'; kind: string; text: string; sub: string; amount: number; day: string | null; at: string | null };
type Points = {
  balance: number; total_earned: number; spent: number; week_ep: number; month_ep: number; level: number;
  plan: { key: string; name?: string; time_left: string | null; expires_on: string | null; percent_left: number | null; ending_soon: boolean };
  equipped: { title: string | null; frame: string | null };
  groups: { key: string; title: string }[];
  rewards: Reward[];
  history: HistoryItem[];
  message?: string;
};
type Filter = 'all' | 'earn' | 'spend';

/** The server's EP amounts (EP_POINTS / EP_RULES in the old code). */
const EARN: { icon: 'book' | 'checkCircle' | 'calendar' | 'award' | 'bolt' | 'flame' | 'rocket' | 'sparkle' | 'list'; text: string; ep: string }[] = [
  { icon: 'book', text: 'Pass a module test', ep: '+10' },
  { icon: 'checkCircle', text: 'Pass a course quiz', ep: '+5' },
  { icon: 'calendar', text: 'Pass the Daily Quiz Test', ep: '+5' },
  { icon: 'award', text: 'Finish a whole course', ep: '+200' },
  { icon: 'bolt', text: 'Every 10 days of module streak', ep: '+50' },
  { icon: 'flame', text: 'Every 10 days of quiz streak', ep: '+40' },
  { icon: 'rocket', text: 'Do a career mission', ep: '+25' },
  { icon: 'list', text: 'Each Getting started step', ep: '+10' },
  { icon: 'sparkle', text: 'Play an activity', ep: '+2' },
];

const fmt = (n: number) => n.toLocaleString();
const noEmoji = (s?: string) => (s ?? '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*/gu, '').trim();
const newRequestId = () => Array.from({ length: 24 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
const dayLabel = (h: HistoryItem) => {
  const iso = h.at || (h.day ? h.day + 'T12:00:00Z' : null);
  return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

/** Eschool Points: your EP to spend, what you can swap it for, and every EP you earned or spent. */
export default function PointsScreen() {
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const load = useCallback(() => api.old<Points>('/api/points'), [api]);
  const q = useQueryLike(load);
  const [data, setData] = useState<Points | null>(null);
  const [confirm, setConfirm] = useState<Reward | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [history, setHistory] = useState<{ filter: Filter; items: HistoryItem[]; hasMore: boolean } | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const toast = useToast();
  const d = data ?? q.data;

  const shownHistory = history && history.filter === filter ? history.items : d ? d.history.filter((h) => filter === 'all' || h.type === filter) : [];

  const fetchHistory = async (f: Filter, offset: number) =>
    api.old<{ items: HistoryItem[]; has_more: boolean }>(`/api/points/history?type=${f}&offset=${offset}&limit=30`);

  const changeFilter = async (f: Filter) => {
    tap('select');
    setFilter(f);
    try {
      const r = await fetchHistory(f, 0);
      setHistory({ filter: f, items: r.items, hasMore: r.has_more });
    } catch {
      setHistory(null);
    }
  };

  const loadMore = async () => {
    setMoreBusy(true);
    try {
      const r = await fetchHistory(filter, shownHistory.length);
      setHistory({ filter, items: [...shownHistory, ...r.items], hasMore: r.has_more });
    } catch {
      toast.show('More history could not be loaded.', true);
    } finally {
      setMoreBusy(false);
    }
  };

  const redeem = async (r: Reward) => {
    setBusy(r.key);
    setError(null);
    try {
      const res = await api.old<Points>('/api/points/redeem', { method: 'POST', body: { reward: r.key, request_id: newRequestId() } });
      setData(res);
      setHistory(null);
      setConfirm(null);
      toast.show(noEmoji(res.message) || 'Redeemed');
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't redeem right now. No EP was taken.");
    } finally {
      setBusy(null);
    }
  };

  const equip = async (r: Reward, on: boolean) => {
    setBusy(r.key);
    try {
      const res = await api.old<Points>('/api/points/equip', { method: 'POST', body: { slot: r.group === 'titles' ? 'title' : 'frame', item: on ? r.key : null } });
      setData(res);
      toast.show(on ? `Wearing ${r.title}` : `Took off ${r.title}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Eschool Points" />
      {!d ? (
        <PageState loading={q.loading} error={q.error} onRetry={q.reload} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 40 + fabRoom }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={q.loading}
              tintColor={palette.blue}
              onRefresh={async () => {
                setData(null);
                setHistory(null);
                await q.reload();
              }}
            />
          }
        >
          <Animated.View entering={FadeInDown.springify().dampingRatio(1)} style={styles.hero} testID="points-hero">
            <View style={styles.heroMark} pointerEvents="none" />
            <Text style={styles.kicker}>Available to spend</Text>
            <Text style={styles.balance} accessibilityLabel={`${d.balance} EP to spend`}>
              {fmt(d.balance)}
              <Text style={styles.balanceUnit}> EP</Text>
            </Text>
            <View style={styles.heroFacts}>
              <HeroFact label="Total EP earned" value={fmt(d.total_earned)} />
              <HeroFact label="EP spent" value={fmt(d.spent)} />
              <HeroFact label="EP this month" value={fmt(d.month_ep)} />
            </View>
            <View style={styles.heroNote}>
              <Icon name="shield" size={15} color="#C3CAEB" />
              <Text style={styles.heroNoteText}>Spending EP never lowers your total EP, your level or your place on the leaderboard.</Text>
            </View>
          </Animated.View>

          {d.plan.key === 'basic' || d.plan.key === 'pro' ? (
            <View style={styles.plan}>
              <Icon name="crown" size={20} color="#B7791F" />
              <View style={{ flex: 1 }}>
                <Text style={styles.planTitle}>You’re on Eschool {d.plan.name}</Text>
                <Text style={styles.small}>{d.plan.time_left ? `${d.plan.time_left} left` : ''}{d.plan.ending_soon ? ' · ending soon' : ''}</Text>
              </View>
            </View>
          ) : null}

          <Text style={styles.h2}>Exchange your EP</Text>
          <Text style={styles.h2Sub}>Swap your Eschool Points for free subscription days and profile extras.</Text>
          {d.groups.map((g) => (
            <View key={g.key} style={{ marginTop: 16 }}>
              <Text style={styles.groupTitle}>{g.title}</Text>
              <View style={{ gap: 10 }}>
                {d.rewards.filter((r) => r.group === g.key).map((r) => (
                  <RewardCard
                    key={r.key}
                    r={r}
                    balance={d.balance}
                    busy={busy === r.key}
                    onRedeem={() => {
                      setError(null);
                      setConfirm(r);
                    }}
                    onEquip={(on) => equip(r, on)}
                  />
                ))}
              </View>
            </View>
          ))}

          <Text style={styles.h2}>How to earn EP</Text>
          <View style={styles.card}>
            {EARN.map((e, i) => (
              <View key={e.text} style={[styles.earnRow, i > 0 && styles.rule]}>
                <View style={styles.earnIcon}>
                  <Icon name={e.icon} size={16} color={palette.teal} />
                </View>
                <Text style={styles.earnText}>{e.text}</Text>
                <Text style={styles.earnEp}>{e.ep} EP</Text>
              </View>
            ))}
          </View>

          <View style={styles.historyHead}>
            <Text style={[styles.h2, { marginTop: 0 }]}>EP history</Text>
          </View>
          <View style={styles.chips}>
            {(['all', 'earn', 'spend'] as Filter[]).map((f) => (
              <Pressable key={f} onPress={() => changeFilter(f)} accessibilityRole="button" accessibilityState={{ selected: filter === f }} style={[styles.chip, filter === f && styles.chipOn]}>
                <Text style={[styles.chipText, filter === f && { color: fgc('#fff') }]}>{f === 'all' ? 'All' : f === 'earn' ? 'Earned' : 'Spent'}</Text>
              </Pressable>
            ))}
          </View>
          <Animated.View key={filter} entering={FadeIn.duration(200)} style={[styles.card, { marginTop: 10 }]}>
            {shownHistory.length ? (
              shownHistory.map((h, i) => (
                <View key={`${h.at}-${i}`} style={[styles.histRow, i > 0 && styles.rule]} testID="history-row">
                  <View style={[styles.histIcon, { backgroundColor: h.type === 'spend' ? palette.peach : palette.mint }]}>
                    <Icon name={h.type === 'spend' ? 'gift' : 'bolt'} size={15} color={h.type === 'spend' ? '#C8602D' : palette.teal} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.histText} numberOfLines={2}>{h.text}</Text>
                    <Text style={styles.small} numberOfLines={1}>{[h.sub, dayLabel(h)].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <Text style={[styles.histAmt, { color: h.type === 'spend' ? palette.danger : palette.teal }]}>
                    {h.amount > 0 ? '+' : '−'}{fmt(Math.abs(h.amount))}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={[styles.small, { padding: 16, textAlign: 'center' }]}>
                {filter === 'spend' ? "You haven't spent any EP yet." : 'No EP yet. Pass a module to earn your first EP!'}
              </Text>
            )}
            {(history && history.filter === filter ? history.hasMore : false) || (!history && d.history.length >= 30) ? (
              <Pressable onPress={loadMore} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
                {moreBusy ? <ActivityIndicator color={palette.blue} /> : <Text style={styles.moreText}>Show more</Text>}
              </Pressable>
            ) : null}
          </Animated.View>
        </ScrollView>
      )}

      <Sheet visible={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title}>
        {confirm && d ? (
          <>
            <Text style={[type.body, { marginBottom: 14 }]}>{confirm.desc}</Text>
            <View style={styles.sum}>
              <SumRow label="Your balance" value={`${fmt(d.balance)} EP`} />
              <SumRow label="Cost" value={`−${fmt(confirm.cost)} EP`} color={palette.danger} />
              <View style={[styles.rule, { marginVertical: 4 }]} />
              <SumRow label="Balance after" value={`${fmt(d.balance - confirm.cost)} EP`} bold />
            </View>
            {error ? <Text style={[kit.fieldError, { marginTop: 10 }]}>{error}</Text> : null}
            <View style={{ gap: 10, marginTop: 16 }}>
              <Pressable
                onPress={() => {
                  tap('light');
                  redeem(confirm);
                }}
                disabled={!!busy}
                accessibilityRole="button"
                style={({ pressed }) => [kit.sheetBtn, { backgroundColor: palette.blue }, (pressed || busy) && { opacity: 0.85 }]}
              >
                <Text style={kit.sheetBtnText}>{busy ? 'Redeeming…' : `Redeem for ${fmt(confirm.cost)} EP`}</Text>
              </Pressable>
              <Pressable onPress={() => setConfirm(null)} accessibilityRole="button" style={[kit.sheetBtn, kit.sheetBtnQuiet]}>
                <Text style={[kit.sheetBtnText, { color: palette.ink }]}>Cancel</Text>
              </Pressable>
            </View>
          </>
        ) : null}
      </Sheet>
      {toast.element}
    </View>
  );
}

function RewardCard({ r, balance, busy, onRedeem, onEquip }: { r: Reward; balance: number; busy: boolean; onRedeem: () => void; onEquip: (on: boolean) => void }) {
  const short = r.cost - balance;
  let action: React.ReactNode;
  if (r.owned && r.group !== 'plans') {
    action = r.equipped ? (
      <ActionBtn label="Wearing" icon="check" tone="on" busy={busy} onPress={() => onEquip(false)} a11y={`Take off ${r.title}`} />
    ) : (
      <ActionBtn label="Wear" tone="soft" busy={busy} onPress={() => onEquip(true)} a11y={`Wear ${r.title}`} />
    );
  } else if (r.blocked) {
    action = <Text style={[styles.small, { color: fgc('#8A5A0B') }]}>{r.blocked}</Text>;
  } else if (!r.affordable) {
    action = <ActionBtn label={`${fmt(short)} more EP`} icon="lock" tone="off" a11y={`${r.title}: you need ${fmt(short)} more EP`} />;
  } else {
    action = <ActionBtn label="Redeem" icon="bolt" tone="go" busy={busy} onPress={onRedeem} a11y={`Redeem ${r.title} for ${fmt(r.cost)} EP`} />;
  }
  return (
    <View style={[styles.reward, r.equipped && { borderColor: r.color }]} testID={`reward-${r.key}`}>
      <View style={[styles.rewardIcon, { backgroundColor: tint(r.color, 0.13) }, r.group === 'frames' && { borderWidth: 3, borderColor: r.color, backgroundColor: palette.surface }]}>
        <Icon name={fromFa(r.icon)} size={20} color={r.color} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text style={styles.rewardTitle}>{r.title}</Text>
          {r.tag ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{r.tag}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.small} numberOfLines={2}>{r.desc}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 10 }}>
          <Text style={styles.cost}>{r.owned && r.group !== 'plans' ? 'Owned' : `${fmt(r.cost)} EP`}</Text>
          <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>{action}</View>
        </View>
      </View>
    </View>
  );
}

function ActionBtn({ label, icon, tone, busy, onPress, a11y }: { label: string; icon?: 'check' | 'lock' | 'bolt'; tone: 'go' | 'soft' | 'on' | 'off'; busy?: boolean; onPress?: () => void; a11y: string }) {
  const look = {
    go: { bg: palette.blue, fg: fgc('#fff') },
    soft: { bg: palette.blueSoft, fg: palette.blueInk },
    on: { bg: palette.mint, fg: fgc('#1E8E74') },
    off: { bg: palette.paper, fg: palette.inkMuted },
  }[tone];
  return (
    <Pressable
      onPress={() => {
        if (!onPress) return;
        tap('light');
        onPress();
      }}
      disabled={!onPress || busy}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !onPress, busy }}
      style={({ pressed }) => [styles.action, { backgroundColor: look.bg }, pressed && { opacity: 0.85 }]}
    >
      {busy ? <ActivityIndicator size="small" color={look.fg} /> : icon ? <Icon name={icon} size={14} color={look.fg} /> : null}
      <Text style={[styles.actionText, { color: look.fg }]}>{label}</Text>
    </Pressable>
  );
}

function HeroFact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.heroFactValue}>{value}</Text>
      <Text style={styles.heroFactLabel}>{label}</Text>
    </View>
  );
}

function SumRow({ label, value, color, bold }: { label: string; value: string; color?: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
      <Text style={[styles.small, { fontSize: 14 }]}>{label}</Text>
      <Text style={{ fontFamily: bold ? font.textHeavy : font.textBold, fontSize: 15, color: color ?? palette.ink }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, lineHeight: 17 },
  // the navy balance card (a key moment)
  hero: { padding: 20, borderRadius: 16, backgroundColor: isDark ? '#232B52' : '#14193B', overflow: 'hidden' },
  heroMark: { position: 'absolute', width: 150, height: 150, borderRadius: 20, right: -50, top: -80, backgroundColor: '#4361EE', opacity: 0.9, transform: [{ rotate: '45deg' }] },
  kicker: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: '#C3CAEB' },
  balance: { fontFamily: font.display, fontSize: 48, lineHeight: 56, color: '#FFFFFF', marginTop: 4 },
  balanceUnit: { fontFamily: font.display, fontSize: 48, color: '#FFFFFF' },
  heroFacts: { flexDirection: 'row', gap: 12, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.12)' },
  heroFactValue: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: '#FFFFFF' },
  heroFactLabel: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: '#C3CAEB' },
  heroNote: { flexDirection: 'row', gap: 8, marginTop: 16, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255, 255, 255, 0.08)' },
  heroNoteText: { flex: 1, fontFamily: font.text, fontSize: 12, lineHeight: 16, color: '#C3CAEB' },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: palette.butter },
  planTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  h2: { ...type.title, marginTop: 32 },
  h2Sub: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: palette.inkSoft, marginTop: 8, marginBottom: 8 },
  groupTitle: { ...type.overline, marginBottom: 8 },
  reward: { flexDirection: 'row', gap: 14, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: 'transparent' },
  rewardIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rewardTitle: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 24, color: palette.ink },
  tag: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6, backgroundColor: palette.butter },
  tagText: { fontFamily: font.textBold, fontSize: 10.5, color: '#8A5A0B' },
  cost: { fontFamily: font.textHeavy, fontSize: 14, color: palette.ink },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: 12 },
  actionText: { fontFamily: font.textBold, fontSize: 13.5 },
  card: { marginTop: 12, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', overflow: 'hidden' },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  earnRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  earnIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: palette.mint, alignItems: 'center', justifyContent: 'center' },
  earnText: { flex: 1, fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  earnEp: { fontFamily: font.textHeavy, fontSize: 14, color: palette.teal },
  historyHead: { marginTop: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: { paddingHorizontal: 14, height: 40, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong, justifyContent: 'center' },
  chipOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  chipText: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  histIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  histText: { fontFamily: font.textSemi, fontSize: 14, color: palette.ink },
  histAmt: { fontFamily: font.textHeavy, fontSize: 14.5 },
  more: { alignItems: 'center', paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.lineStrong },
  moreText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  sum: { padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
});
