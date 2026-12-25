import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import { Tap } from '@/components/motion';
import { Group, SaveBar, SettingsPage } from '@/components/settings/kit';
import { darkPalette, font, lightPalette, palette, statusBar, type } from '@/constants/theme';
import { applyAppearance, fgc, screenMode, TEXT_SIZES, textSize, type ScreenMode, type TextSize } from '@/lib/appearance';

const MODES: { key: ScreenMode; label: string; icon: IconName }[] = [
  { key: 'light', label: 'Light', icon: 'sun' },
  { key: 'dark', label: 'Dark', icon: 'moon' },
  { key: 'system', label: 'Auto', icon: 'device' },
];

/**
 * Settings > Appearance: how big the words are, and a light or dark screen. Choices show in the preview at once;
 * "Save changes" restarts Eschool for a moment so every screen uses them.
 */
export default function AppearanceSettings() {
  const [mode, setMode] = useState<ScreenMode>(screenMode);
  const [size, setSize] = useState<TextSize>(textSize);
  const [busy, setBusy] = useState(false);
  const changed = mode !== screenMode || size !== textSize;
  const scale = TEXT_SIZES.find((t) => t.key === size)!.scale;

  return (
    <>
      <StatusBar style={statusBar} />
      <SettingsPage
        title="Appearance"
        footer={
          <SaveBar
            visible={changed}
            busy={busy}
            onDiscard={() => {
              setMode(screenMode);
              setSize(textSize);
            }}
            onSave={() => {
              setBusy(true);
              void applyAppearance(mode, size);
            }}
          />
        }
      >
        <Preview mode={mode} scale={scale} />

        <Group title="Text size">
          <View style={styles.sizes} accessibilityRole="radiogroup">
            {TEXT_SIZES.map((t, i) => {
              const on = t.key === size;
              return (
                <Tap
                  key={t.key}
                  testID={`text-${t.key}`}
                  onPress={() => {
                    tap('select');
                    setSize(t.key);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  accessibilityLabel={`Text size: ${t.label}`}
                  style={[styles.size, on && styles.sizeOn]}
                >
                  {/* the "A" grows with each step (inline sizes stay as written, so the steps always differ) */}
                  <Text style={[styles.sizeA, { fontSize: 16 + i * 4 }, on && { color: palette.blue }]} allowFontScaling={false}>A</Text>
                  <Text style={[styles.sizeLabel, on && { color: palette.blue }]} numberOfLines={1}>{t.label}</Text>
                </Tap>
              );
            })}
          </View>
        </Group>

        <Group title="Screen" style={{ marginTop: 24 }}>
          <View style={styles.modes} accessibilityRole="radiogroup">
            {MODES.map((m) => {
              const on = m.key === mode;
              return (
                <Tap
                  key={m.key}
                  testID={`screen-${m.key}`}
                  onPress={() => {
                    tap('select');
                    setMode(m.key);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  accessibilityLabel={`Screen: ${m.label}`}
                  style={[styles.mode, on && styles.modeOn]}
                >
                  <MiniPhone kind={m.key} />
                  <View style={styles.modeRow}>
                    <Icon name={m.icon} size={15} color={on ? palette.blue : palette.inkMuted} />
                    <Text style={[styles.modeLabel, on && { color: palette.blue }]} numberOfLines={2}>{m.label}</Text>
                  </View>
                </Tap>
              );
            })}
          </View>
        </Group>

        <Text style={[type.small, { marginTop: 14, marginHorizontal: 4 }]}>
          {changed ? 'Eschool restarts for a moment when you save, so every screen uses your choice.' : 'Auto follows your phone: light in the day setting, dark when your phone is dark. Your choices apply to the Eschool app on this phone; the website stays the same.'}
        </Text>
      </SettingsPage>
    </>
  );
}

/** A small piece of the Dashboard, in the chosen colours and text size. */
function Preview({ mode, scale }: { mode: ScreenMode; scale: number }) {
  const p = mode === 'dark' ? darkPalette : mode === 'light' ? lightPalette : palette;
  // inline sizes here aren't touched by the app-wide sizing, so they show the choice exactly
  const fs = (n: number) => n * scale;
  return (
    <View style={[styles.preview, { backgroundColor: p.paper, borderColor: p.lineStrong }]} accessibilityLabel="Preview" testID="appearance-preview">
      <Text style={{ fontFamily: font.textMedium, fontSize: fs(13), color: p.inkMuted }} allowFontScaling={false}>Good morning</Text>
      <Text style={{ fontFamily: font.display, fontSize: fs(26), lineHeight: fs(32), color: p.ink }} allowFontScaling={false}>Amina</Text>
      <View style={[styles.previewCard, { backgroundColor: p.surface, borderColor: p.line }]}>
        <View style={[styles.previewIcon, { backgroundColor: p.blueSoft }]}>
          <Icon name="calculator" size={18} color={p.blue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.textMedium, fontSize: fs(12), color: p.inkMuted }} allowFontScaling={false}>Grade 10 · Mathematics</Text>
          <Text style={{ fontFamily: font.textBold, fontSize: fs(16), lineHeight: fs(21), color: p.ink }} allowFontScaling={false}>Mathematics</Text>
          <Text style={{ fontFamily: font.text, fontSize: fs(13), lineHeight: fs(18), color: p.inkSoft }} allowFontScaling={false}>29 lessons · 290 exercises</Text>
        </View>
      </View>
      <View style={[styles.previewBtn, { backgroundColor: p.blue }]}>
        <Text style={{ fontFamily: font.textBold, fontSize: fs(14), color: fgc('#FFFFFF') }} allowFontScaling={false}>Continue learning</Text>
      </View>
    </View>
  );
}

/** The little phone drawn on each screen choice. */
function MiniPhone({ kind }: { kind: ScreenMode }) {
  const half = kind === 'system';
  const side = (p: typeof palette) => (
    <View style={{ flex: 1, backgroundColor: p.paper, padding: 5, gap: 4 }}>
      <View style={{ height: 5, width: '60%', borderRadius: 3, backgroundColor: p.ink, opacity: 0.85 }} />
      <View style={{ height: 14, borderRadius: 4, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line }} />
      <View style={{ height: 14, borderRadius: 4, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line }} />
      <View style={{ height: 7, width: '70%', borderRadius: 4, backgroundColor: p.blue }} />
    </View>
  );
  return (
    <View style={styles.phone}>
      {half ? (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {side(lightPalette)}
          {side(darkPalette)}
        </View>
      ) : (
        side(kind === 'dark' ? darkPalette : lightPalette)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { borderRadius: 22, borderWidth: 1, padding: 18, gap: 2, marginBottom: 24 },
  previewCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 12, marginTop: 14 },
  previewIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  previewBtn: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, marginTop: 14 },

  sizes: { flexDirection: 'row', padding: 8, gap: 6 },
  size: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4, paddingVertical: 10, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', minHeight: 74 },
  sizeOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  sizeA: { fontFamily: font.textBold, color: palette.ink },
  sizeLabel: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted },

  modes: { flexDirection: 'row', padding: 8, gap: 8 },
  mode: { flex: 1, padding: 8, gap: 8, borderRadius: 16, borderWidth: 1.5, borderColor: 'transparent' },
  modeOn: { borderColor: palette.blue, backgroundColor: palette.blueSoft },
  phone: { height: 92, borderRadius: 12, borderWidth: 1.5, borderColor: palette.lineStrong, overflow: 'hidden' },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 2 },
  modeLabel: { flex: 1, fontFamily: font.textSemi, fontSize: 13, color: palette.inkSoft },
});
