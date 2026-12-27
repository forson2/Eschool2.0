import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Avatar, PillButton } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { FormField, Pill, Sheet, styles as kit } from '@/components/settings/kit';
import { font, palette, radii, type } from '@/constants/theme';
import { errText, initials } from '@/lib/admin';
import { bgc, fgc } from '@/lib/appearance';

/** A number with its label (the old admin pages' KPI cards). Tappable when it filters the list below it. */
export function Kpi({ label, value, sub, tone, selected, onPress, testID }: {
  label: string; value: string; sub?: string; tone?: 'red' | 'amber' | 'green'; selected?: boolean; onPress?: () => void; testID?: string;
}) {
  const color = tone === 'red' ? palette.danger : tone === 'amber' ? '#B7791F' : tone === 'green' ? palette.teal : palette.ink;
  const body = (
    <>
      <Text style={s.kpiLabel} numberOfLines={2}>{label}</Text>
      <Text style={[s.kpiValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={s.kpiSub} numberOfLines={2}>{sub}</Text> : null}
    </>
  );
  if (!onPress) return <View style={s.kpi} testID={testID}>{body}</View>;
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        tap('select');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}`}
      style={({ pressed }) => [s.kpi, selected && s.kpiOn, pressed && { opacity: 0.85 }]}
    >
      {body}
    </Pressable>
  );
}
export function KpiGrid({ children }: { children: ReactNode }) {
  return <View style={s.grid}>{children}</View>;
}

/** A row of filter chips that scrolls sideways ("All 120", "Learners 44"...). */
export function Chips<K extends string>({ items, value, onChange, testPrefix }: {
  items: { key: K; label: string; n?: number; red?: boolean }[]; value: K; onChange: (k: K) => void; testPrefix?: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={{ marginHorizontal: -24 }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable
            key={it.key}
            testID={testPrefix ? `${testPrefix}-${it.key || 'all'}` : undefined}
            onPress={() => {
              tap('select');
              onChange(it.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [s.chip, on && s.chipOn, pressed && !on && { backgroundColor: palette.paper }]}
          >
            <Text style={[s.chipText, on && { color: fgc('#fff') }]}>{it.label}</Text>
            {it.n !== undefined ? (
              <Text style={[s.chipN, on && { color: fgc('rgba(255,255,255,0.8)') }, it.red && it.n > 0 && !on && { color: palette.danger }]}>{it.n.toLocaleString('en-KE')}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A small coloured label: a status, a role, a flag. */
export function Tag({ label, tone = 'grey' }: { label: string; tone?: 'grey' | 'blue' | 'green' | 'amber' | 'red' | 'lilac' }) {
  const t = {
    grey: ['#EEF1F6', palette.inkSoft], blue: [palette.blueSoft, palette.blueDeep], green: [palette.tealSoft, '#17806B'],
    amber: [palette.butter, '#9A6514'], red: [palette.dangerSoft, '#B93A31'], lilac: [palette.lilac, '#5A46B5'],
  }[tone];
  return (
    <View style={[s.tag, { backgroundColor: t[0] }]}>
      <Text style={[s.tagText, { color: t[1] }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export function SearchBox({ value, onChange, placeholder, testID }: { value: string; onChange: (v: string) => void; placeholder: string; testID?: string }) {
  return (
    <View style={s.search}>
      <Icon name="search" size={18} color={palette.inkMuted} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={palette.inkFaint}
        style={s.searchInput}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear the search">
          <Icon name="x" size={16} color={palette.inkMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** One line in a list: a picture or icon, a title, a line under it, and something on the right. */
export function Row({ title, meta, metaLines = 2, below, avatar, icon, iconBg, right, onPress, first, testID, label }: {
  title: string; meta?: string; metaLines?: number; below?: ReactNode; avatar?: { url?: string | null; name: string; id?: number }; icon?: IconName; iconBg?: string;
  right?: ReactNode; onPress?: () => void; first?: boolean; testID?: string; label?: string;
}) {
  const inner = (
    <>
      {avatar ? <Avatar url={avatar.url} initials={initials(avatar.name)} id={avatar.id} size={40} /> : null}
      {icon ? (
        <View style={[s.rowIcon, { backgroundColor: iconBg ?? palette.blueSoft }]}>
          <Icon name={icon} size={18} color={palette.inkSoft} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={2}>{title}</Text>
        {meta ? <Text style={s.rowMeta} numberOfLines={metaLines}>{meta}</Text> : null}
        {below ? <View style={s.below}>{below}</View> : null}
      </View>
      {right}
      {onPress ? <Icon name="chevronRight" size={16} color={palette.inkFaint} stroke={2.2} /> : null}
    </>
  );
  if (!onPress) return <View style={[s.row, !first && s.rule]} testID={testID}>{inner}</View>;
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        tap('light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.row, !first && s.rule, pressed && { backgroundColor: bgc('#F3F5FA') }]}
    >
      {inner}
    </Pressable>
  );
}

export function Empty({ icon = 'checkCircle', text }: { icon?: IconName; text: string }) {
  return (
    <View style={s.empty}>
      <Icon name={icon} size={26} color={palette.inkFaint} />
      <Text style={s.emptyText}>{text}</Text>
    </View>
  );
}

export function Problem({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View style={s.problem} accessibilityRole="alert">
      <Text style={s.problemText}>{text}</Text>
      <PillButton label="Try again" tone="soft" onPress={onRetry} />
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator color={palette.blue} style={{ marginVertical: 40 }} />;
}

/** A small heading inside a screen. */
export function Head({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={s.head}>
      <Text style={s.headText} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

// ---------------------------------------------------------------- the form sheet

export type Field =
  | { key: string; kind: 'text' | 'multiline' | 'number'; label: string; placeholder?: string; min?: number; max?: number; value?: string; hint?: string; required?: boolean }
  | { key: string; kind: 'choice'; label: string; options: { value: string; label: string }[]; value?: string }
  | { key: string; kind: 'toggle'; label: string; value?: string };
export type Ask = {
  title: string; message?: string; fields?: Field[]; confirm: string; danger?: boolean;
  /** Sends it; throw (an ApiError) to show the server's message in the sheet. */
  run: (v: Record<string, string>) => Promise<unknown>;
};

/**
 * Every admin step that needs a word first (a reason for suspending, a note for a refund, a plan and its days),
 * in one sheet. The server's own message shows in the sheet when it says no.
 */
export function AskSheet({ ask, onClose }: { ask: Ask | null; onClose: (done: boolean) => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [shown, setShown] = useState<Ask | null>(null);
  // start each form with its own values (set while rendering when the form changes, not in an effect)
  if (ask !== shown) {
    setShown(ask);
    setErr(null);
    setBusy(false);
    setV(Object.fromEntries((ask?.fields ?? []).map((f) => [f.key, f.value ?? ''])));
  }
  const missing = (ask?.fields ?? []).some((f) => {
    if (f.kind === 'choice') return !v[f.key];
    if (f.kind === 'toggle') return false;
    const val = (v[f.key] ?? '').trim();
    if (f.required && !val) return true;
    return f.min !== undefined && f.kind !== 'number' && val.length < f.min;
  });
  const send = async () => {
    if (!ask) return;
    setBusy(true);
    setErr(null);
    try {
      await ask.run(v);
      onClose(true);
    } catch (e) {
      setErr(errText(e, 'do that'));
      setBusy(false);
    }
  };
  return (
    <Sheet visible={!!ask} onClose={() => !busy && onClose(false)} title={ask?.title}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 4 }}>
        {ask?.message ? <Text style={[type.body, { fontSize: 15, marginBottom: 12 }]}>{ask.message}</Text> : null}
        {(ask?.fields ?? []).map((f) =>
          f.kind === 'choice' ? (
            <View key={f.key} style={{ marginBottom: 14 }}>
              <Text style={kit.fieldLabel}>{f.label}</Text>
              <View style={s.pills}>
                {f.options.map((o) => (
                  <Pill key={o.value} label={o.label} selected={v[f.key] === o.value} onPress={() => setV((x) => ({ ...x, [f.key]: o.value }))} />
                ))}
              </View>
            </View>
          ) : f.kind === 'toggle' ? (
            <Pressable
              key={f.key}
              onPress={() => setV((x) => ({ ...x, [f.key]: x[f.key] === '1' ? '' : '1' }))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: v[f.key] === '1' }}
              style={s.check}
            >
              <View style={[s.box, v[f.key] === '1' && s.boxOn]}>{v[f.key] === '1' ? <Icon name="check" size={14} color="#fff" stroke={3} /> : null}</View>
              <Text style={s.checkText}>{f.label}</Text>
            </Pressable>
          ) : (
            <FormField
              key={f.key}
              label={f.label}
              value={v[f.key] ?? ''}
              onChangeText={(t) => setV((x) => ({ ...x, [f.key]: f.kind === 'number' ? t.replace(/[^0-9]/g, '') : t }))}
              placeholder={f.placeholder}
              keyboardType={f.kind === 'number' ? 'number-pad' : 'default'}
              multiline={f.kind === 'multiline'}
              max={f.max}
              hint={f.hint}
            />
          ),
        )}
        {err ? <Text style={s.err} accessibilityRole="alert">{err}</Text> : null}
      </ScrollView>
      <View style={{ gap: 10, marginTop: 8 }}>
        <Pressable
          testID="ask-confirm"
          onPress={send}
          disabled={busy || missing}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || missing }}
          style={({ pressed }) => [kit.sheetBtn, { backgroundColor: ask?.danger ? palette.danger : palette.blue }, (busy || missing) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={kit.sheetBtnText}>{ask?.confirm}</Text>}
        </Pressable>
        <Pressable onPress={() => onClose(false)} disabled={busy} accessibilityRole="button" style={({ pressed }) => [kit.sheetBtn, kit.sheetBtnQuiet, pressed && { opacity: 0.8 }]}>
          <Text style={[kit.sheetBtnText, { color: palette.ink }]}>Cancel</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

export const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  kpi: { width: '47%', flexGrow: 1, minHeight: 104, padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  kpiOn: { borderColor: palette.blue, backgroundColor: '#F7F9FF' },
  kpiLabel: { fontFamily: font.textSemi, fontSize: 12.5, lineHeight: 16, color: palette.inkMuted },
  kpiValue: { fontFamily: font.textHeavy, fontSize: 24, color: palette.ink, marginTop: 8 },
  kpiSub: { fontFamily: font.textSemi, fontSize: 12, lineHeight: 16, color: palette.inkMuted, marginTop: 2 },
  chips: { gap: 8, paddingHorizontal: 24, paddingVertical: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  chipOn: { backgroundColor: palette.ink, borderColor: palette.ink },
  chipText: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink },
  chipN: { fontFamily: font.textBold, fontSize: 12.5, color: palette.inkMuted },
  tag: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 8, alignSelf: 'flex-start' },
  tagText: { fontFamily: font.textBold, fontSize: 11.5 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.lineStrong },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, color: palette.ink, height: 46 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.lineStrong },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: font.textBold, fontSize: 15, lineHeight: 20, color: palette.ink },
  rowMeta: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 18, color: palette.inkMuted, marginTop: 1 },
  below: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 28, paddingHorizontal: 24 },
  emptyText: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.inkMuted, textAlign: 'center' },
  problem: { backgroundColor: palette.dangerSoft, borderRadius: 16, padding: 16, gap: 12, alignItems: 'flex-start', marginTop: 12 },
  problemText: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.danger },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 10, gap: 8 },
  headText: { fontFamily: font.display, fontSize: 19, lineHeight: 24, color: palette.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, marginBottom: 6 },
  box: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  checkText: { flex: 1, fontFamily: font.textSemi, fontSize: 15, lineHeight: 20, color: palette.ink },
  err: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 20, color: palette.danger, marginTop: 6 },
  card: { backgroundColor: palette.surface, borderRadius: 16, borderWidth: 1, borderColor: 'transparent', overflow: 'hidden' },
  muted: { fontFamily: font.textMedium, fontSize: 14, lineHeight: 20, color: palette.inkMuted },
  body: { ...type.body, fontSize: 15, lineHeight: 22 },
});
