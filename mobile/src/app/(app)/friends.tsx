import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { IconBadge } from '@/components/home/parts';
import { PersonRow } from '@/components/home/PersonRow';
import { ScreenHeader } from '@/components/home/ScreenHeader';
import { Icon } from '@/components/Icon';
import { font, palette, statusBar } from '@/constants/theme';
import type { Person } from '@/lib/learner';
import { useSession } from '@/lib/session';
import { useFabRoom } from '@/components/shell/Notes';

/** Find other learners by name and send friend requests (the old dashboard's Friends card, full size). */
export default function Friends() {
  const insets = useSafeAreaInsets();
  const fabRoom = useFabRoom();
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const latest = useRef(0);

  const search = useCallback(
    async (term: string) => {
      const id = ++latest.current;   // ignore answers to older searches that arrive late
      try {
        const d = await api.old<{ success: boolean; people?: Person[]; message?: string }>(
          `/api/people?type=friends&q=${encodeURIComponent(term)}`,
        );
        if (id !== latest.current) return;
        setPeople(d.people ?? []);
        setNote(d.message ?? null);
      } catch (e) {
        if (id !== latest.current) return;
        setPeople([]);
        setNote(e instanceof ApiError ? e.message : 'Couldn’t load learners.');
      }
    },
    [api],
  );

  // the old page waited 300 ms after typing stopped
  useEffect(() => {
    const t = setTimeout(() => search(q.trim()), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, search]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={statusBar} />
      <ScreenHeader title="Friends" />
      <View style={styles.search}>
        <Icon name="search" size={19} color={palette.inkMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search learners by name"
          placeholderTextColor={palette.inkFaint}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          accessibilityLabel="Search learners by name"
          style={styles.input}
        />
      </View>
      {people === null ? <ActivityIndicator color={palette.blue} style={{ marginTop: 32 }} /> : null}
      {people ? (
        <FlatList
          data={people}
          keyExtractor={(p) => String(p.id)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 24 + fabRoom, flexGrow: 1 }}
          ListHeaderComponent={
            <Text style={styles.label}>{q.trim() ? 'Results' : 'People you may know'}</Text>
          }
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <IconBadge name="users" size={56} />
              <Text style={styles.emptyText}>
                {note ?? (q.trim() ? `No learners found for “${q.trim()}”` : 'No learners to show yet.')}
              </Text>
            </View>
          }
          renderItem={({ item }) => <PersonRow key={`${item.id}-${item.state}`} person={item} />}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 24,
    marginBottom: 8,
    paddingHorizontal: 16,
    height: 52,
    borderRadius: 12,
    backgroundColor: palette.surface,
    borderWidth: 1.5,
    borderColor: palette.lineStrong,
  },
  input: { flex: 1, fontFamily: font.textMedium, fontSize: 16, color: palette.ink, outlineStyle: 'none' } as object,
  label: { fontFamily: font.textBold, fontSize: 15, color: palette.ink, marginTop: 16, marginBottom: 4 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: palette.lineStrong },
  empty: { alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 24 },
  emptyText: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 21, color: palette.inkMuted, textAlign: 'center' },
});
