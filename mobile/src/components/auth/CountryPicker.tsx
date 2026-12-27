import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { COUNTRIES } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { font, palette, radii, type } from '@/constants/theme';
import { bgc } from '@/lib/appearance';

/** Countries that already have Eschool courses (the backend's COURSES_READY), shown first. */
const WITH_COURSES = ['KE'];

/** A field that shows the chosen country and opens a searchable list. */
export function CountryField({ value, onChange, error }: { value: string; onChange: (code: string) => void; error?: string | null }) {
  const [open, setOpen] = useState(false);
  const name = COUNTRIES.find((c) => c.code === value)?.name;
  return (
    <View style={{ marginBottom: 14 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Country${name ? `: ${name}` : ''}`}
        accessibilityHint={error ?? 'Opens the list of countries'}
        onPress={() => {
          tap('light');
          setOpen(true);
        }}
        style={({ pressed }) => [styles.field, !!error && styles.fieldError, pressed && { backgroundColor: bgc('#FBFAF7') }]}
      >
        <View style={{ flex: 1 }}>
          {name ? (
            <>
              <Text style={styles.small}>Country</Text>
              <Text style={styles.value}>{name}</Text>
            </>
          ) : (
            <Text style={styles.placeholder}>Country</Text>
          )}
        </View>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={palette.inkMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="m6 9 6 6 6-6" />
        </Svg>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <CountrySheet
        visible={open}
        selected={value}
        onClose={() => setOpen(false)}
        onPick={(code) => {
          tap('select');
          onChange(code);
          setOpen(false);
        }}
      />
    </View>
  );
}

function CountrySheet({
  visible,
  selected,
  onClose,
  onPick,
}: {
  visible: boolean;
  selected: string;
  onClose: () => void;
  onPick: (code: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const list = useMemo(
    () => (term ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(term)) : COUNTRIES.filter((c) => !WITH_COURSES.includes(c.code))),
    [term],
  );
  const renderRow = (item: { code: string; name: string }, tag?: string) => {
    const on = item.code === selected;
    return (
      <Pressable
        key={item.code}
        onPress={() => onPick(item.code)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={tag ? `${item.name}, ${tag}` : item.name}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: palette.blueSoft }]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <Text style={[styles.rowText, on && { fontFamily: font.textBold, color: palette.blue }]}>{item.name}</Text>
          {tag ? <Text style={styles.tag}>{tag}</Text> : null}
        </View>
        {on ? (
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={palette.blue} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M4 12.5 9.5 18 20 6" />
          </Svg>
        ) : null}
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={() => setQ('')}>
      <View style={[styles.sheet, { paddingTop: 12 }]}>
        <View style={styles.grabber} />
        <View style={styles.header}>
          <Text style={type.title}>Where are you?</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={styles.done}>Done</Text>
          </Pressable>
        </View>
        <Text style={[type.small, { paddingHorizontal: 24, marginBottom: 14 }]}>We use it to show the courses for your country.</Text>
        <View style={styles.search}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={palette.inkMuted} strokeWidth={2} strokeLinecap="round">
            <Circle cx={11} cy={11} r={7} />
            <Path d="m20 20-3.5-3.5" />
          </Svg>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search countries"
            placeholderTextColor={palette.inkFaint}
            autoCorrect={false}
            style={styles.searchInput}
            accessibilityLabel="Search countries"
            returnKeyType="search"
          />
        </View>
        <FlatList
          data={list}
          keyExtractor={(c) => c.code}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          initialNumToRender={20}
          ListEmptyComponent={<Text style={[type.small, { padding: 24 }]}>No country matches “{q}”.</Text>}
          ListHeaderComponent={
            term ? undefined : (
              <>
                <Text style={styles.section}>Courses ready</Text>
                {COUNTRIES.filter((c) => WITH_COURSES.includes(c.code)).map((c) => renderRow(c, 'Courses available'))}
                <Text style={styles.section}>All countries</Text>
              </>
            )
          }
          renderItem={({ item }) => renderRow(item, term && WITH_COURSES.includes(item.code) ? 'Courses available' : undefined)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderRadius: radii.field,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 16,
    boxShadow: '0px 1px 2px rgba(13, 23, 48, 0.04)',
  },
  fieldError: { borderColor: palette.danger, borderWidth: 1.5 },
  small: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkMuted, marginBottom: 2 },
  value: { fontFamily: font.textMedium, fontSize: 16, color: palette.ink },
  placeholder: { fontFamily: font.textMedium, fontSize: 16, color: palette.inkMuted },
  error: { fontFamily: font.textMedium, fontSize: 13, color: palette.danger, marginTop: 8, paddingHorizontal: 2 },
  sheet: { flex: 1, backgroundColor: palette.paper },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: palette.lineStrong, marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, marginBottom: 4 },
  done: { fontFamily: font.textBold, fontSize: 16, color: palette.blue },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 24,
    marginBottom: 8,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: radii.field,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 16, color: palette.ink, outlineStyle: 'none' } as object,
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.line,
  },
  rowText: { fontFamily: font.textMedium, fontSize: 16, color: palette.ink },
  tag: {
    fontFamily: font.textBold,
    fontSize: 11.5,
    color: palette.teal,
    backgroundColor: palette.tealSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  section: { ...type.overline, textTransform: 'uppercase', paddingHorizontal: 24, paddingTop: 18, paddingBottom: 6 },
});
