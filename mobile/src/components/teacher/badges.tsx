import { StyleSheet, Text, View } from 'react-native';
import { SvgUri } from 'react-native-svg';

import { Bar } from '@/components/home/parts';
import { Icon, fromFa } from '@/components/Icon';
import { font, palette } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { bgc, fgc } from '@/lib/appearance';

/**
 * A teacher's badges and Teacher Legends, as the old Rankings and Profile pages draw them, from
 * /api/teacher/rankings (me) and /api/users/<id>/teacher-badges.
 */
export type Tier = { key: string; label: string; color: string; min_score: number; points: number };
export type Badge = {
  key: string; name: string; icon: string; what: string; unit: string; ladder: number[]; value: number; tier: number;
  tier_color: string | null; tier_label: string | null; earned_at: string | null;
  next: { label: string; missing: string[]; need: number; percent: number; tier: string } | null;
};
export type Legend = {
  key: string; name: string; quote: string; color: string; earned: boolean; earned_at: string | null; percent: number; holders?: number;
  requirements: { label: string; have: number; need: number; done: boolean; percent: number }[];
};
export type Level = { index: number; name: string; points: number; next: { name: string; points: number; score: number; percent: number } | null };

const num = (n: number) => Number(n || 0).toLocaleString();
export const dayText = (iso?: string | null) => {
  const d = iso ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso.replace(' ', 'T')}Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};
/** "6 months", "1.5 years", "92%", "14" */
export const valueText = (b: Badge, v = b.value) =>
  b.key === 'veteran' ? (v >= 365 ? `${(v / 365).toFixed(1)} years` : `${Math.round(v / 30)} months`) : b.key === 'reliable' ? `${v}%` : num(v);
const step = (b: Badge, n: number) => (b.key === 'veteran' ? (n >= 365 ? `${n / 365}y` : `${Math.round(n / 30)}mo`) : b.key === 'reliable' ? `${n}%` : num(n));

/** A round medal in the badge's tier colour (grey until earned). */
export function Medal({ b, size = 44 }: { b: Badge; size?: number }) {
  const c = b.tier_color || '#94a3b8';
  return (
    <View style={[styles.medal, { width: size, height: size, borderRadius: size / 2, backgroundColor: `${c}1F`, borderColor: `${c}55` }]}>
      <Icon name={fromFa(b.icon)} size={size * 0.45} color={c} />
    </View>
  );
}

/** One badge card from the Rankings page: its five tiers, what you have, and what the next tier needs. */
export function BadgeCard({ b, tiers }: { b: Badge; tiers: Tier[] }) {
  const color = b.tier_color || '#94a3b8';
  return (
    <View style={styles.badge} testID={`badge-${b.key}`}>
      <View style={styles.badgeTop}>
        <Medal b={b} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>{b.name}{b.tier ? ` · ${b.tier_label}` : ''}</Text>
          <Text style={styles.meta}>{b.what}</Text>
        </View>
      </View>
      <View style={styles.tierLine}>
        {tiers.map((t, i) => <View key={t.key} style={[styles.tierSeg, { backgroundColor: i < b.tier ? t.color : palette.line }]} />)}
      </View>
      <View style={styles.tierLabels}>
        {b.ladder.map((n, i) => <Text key={i} style={[styles.tierLabel, i < b.tier && { color: palette.ink, fontFamily: font.textBold }]}>{step(b, n)}</Text>)}
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.meta}>You have</Text>
        <Text style={styles.have}>{valueText(b)}</Text>
      </View>
      {b.next ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.need}>
            <Text style={{ fontFamily: font.textBold, color: palette.ink }}>For {b.next.label}: </Text>
            {b.next.missing.length ? b.next.missing.join(' · ') : 'Almost there'}
          </Text>
          <Bar value={b.next.percent} color={tiers[b.tier]?.color ?? color} />
        </View>
      ) : (
        <Text style={[styles.need, { color: fgc('#7c3aed'), fontFamily: font.textBold }]}>Highest tier reached</Text>
      )}
      {b.tier && b.earned_at ? <Text style={styles.meta}>Earned {dayText(b.earned_at)}</Text> : null}
    </View>
  );
}

/** A Teacher Legend: its emblem (grey and locked until earned), quote, and each thing it needs. */
export function LegendCard({ g, compact }: { g: Legend; compact?: boolean }) {
  const fmtN = (v: number, n: number) => (Number.isInteger(n) ? num(v) : Number(v).toFixed(1));
  return (
    <View style={[styles.legend, g.earned && { borderColor: `${g.color}88`, backgroundColor: `${g.color}14` }]} testID={`legend-${g.key}`}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={styles.emblem} accessible accessibilityLabel={`${g.name} Legend${g.earned ? '' : ', locked'}`}>
          <SvgUri uri={`${API_URL}/teacher-legend/${g.key}.svg${g.earned ? '' : '?locked=1'}`} width="100%" height="100%" />
          {g.earned ? null : (
            <View style={styles.lock}><Icon name="lock" size={12} color="#fff" /></View>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={styles.legPill}>LEGENDARY</Text>
          <Text style={styles.title}>{g.name}</Text>
          <Text style={styles.quote}>“{g.quote}”</Text>
        </View>
      </View>
      <View style={styles.chips}>
        {g.earned ? (
          <Text style={[styles.chip, { backgroundColor: bgc('#FDE68A'), color: fgc('#7A5A00') }]}>Yours{g.earned_at ? ` · ${dayText(g.earned_at)}` : ''}</Text>
        ) : (
          <>
            {g.holders != null ? <Text style={styles.chip}>{g.holders ? `Held by ${num(g.holders)} teacher${g.holders === 1 ? '' : 's'}` : 'No teacher holds this yet'}</Text> : null}
            <Text style={styles.chip}>{g.percent}% there</Text>
          </>
        )}
      </View>
      {compact ? null : g.requirements.map((r) => (
        <View key={r.label} style={{ gap: 4 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.meta, { flex: 1 }]}>{r.label}</Text>
            <Text style={[styles.reqNum, r.done && { color: palette.teal }]}>{fmtN(r.have, r.need)} / {fmtN(r.need, r.need)}</Text>
          </View>
          <Bar value={Math.max(2, r.percent)} color={g.color} height={5} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  medal: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  badge: { padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 10 },
  badgeTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  title: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted },
  tierLine: { flexDirection: 'row', gap: 4 },
  tierSeg: { flex: 1, height: 6, borderRadius: 3 },
  tierLabels: { flexDirection: 'row' },
  tierLabel: { flex: 1, textAlign: 'center', fontFamily: font.textSemi, fontSize: 11.5, color: palette.inkMuted },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  have: { fontFamily: font.textHeavy, fontSize: 15, color: palette.ink },
  need: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkSoft },
  legend: { padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent', gap: 10 },
  emblem: { width: 64, height: 64 },
  lock: { position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: palette.inkSoft, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: palette.surface },
  legPill: { alignSelf: 'flex-start', fontFamily: font.textHeavy, fontSize: 10, letterSpacing: 1, color: '#9A6A10' },
  quote: { fontFamily: font.textMedium, fontSize: 13, fontStyle: 'italic', color: palette.inkSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { fontFamily: font.textBold, fontSize: 12, color: palette.inkSoft, backgroundColor: palette.paper, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  reqNum: { fontFamily: font.textBold, fontSize: 12.5, color: palette.ink },
});
