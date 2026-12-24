import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/home/parts';
import { Icon } from '@/components/Icon';
import { FormField, Pill, Sheet, styles as kit } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { useCalls } from '@/lib/calls';
import { conversations, type Conversation } from '@/lib/messages';
import { useSession } from '@/lib/session';

const MAX = 7;

/** "Start a group call" (the old Messages page): up to 7 people from your chats, voice or video, and a name if you like. */
export function GroupCallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { api } = useSession();
  const calls = useCalls();
  const [chats, setChats] = useState<Conversation[]>([]);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'audio' | 'video'>('audio');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Conversation[]>([]);
  useEffect(() => {
    if (!open) return;
    conversations(api).then((c) => setChats(c.filter((x) => x.id > 0))).catch(() => setChats([]));
  }, [api, open]);
  const shown = chats.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const has = (c: Conversation) => picked.some((p) => p.id === c.id);
  return (
    <Sheet visible={open} onClose={onClose} title="Start a group call">
      <Text style={st.lead}>Call up to {MAX} people from your chats. Everyone sees that you started the call.</Text>
      <Text style={kit.fieldLabel}>Type of call</Text>
      <View style={st.row}>
        <Pill label="Voice" selected={kind === 'audio'} onPress={() => setKind('audio')} />
        <Pill label="Video" selected={kind === 'video'} onPress={() => setKind('video')} />
      </View>
      <View style={{ height: 12 }} />
      <FormField label="Name of the call (optional)" value={name} onChangeText={setName} max={60} placeholder="e.g. Maths revision group" />
      <Text style={kit.fieldLabel}>People ({picked.length} of {MAX})</Text>
      <View style={st.search}>
        <Icon name="search" size={17} color={palette.inkMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search your chats" placeholderTextColor={palette.inkFaint} style={st.searchInput} accessibilityLabel="Search your chats" autoCapitalize="none" />
      </View>
      <ScrollView style={{ maxHeight: 260, marginTop: 6 }} keyboardShouldPersistTaps="handled">
        {shown.map((c) => {
          const on = has(c);
          return (
            <Pressable
              key={c.id}
              testID={`gc-${c.id}`}
              onPress={() => setPicked((x) => (on ? x.filter((y) => y.id !== c.id) : x.length < MAX ? [...x, c] : x))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={c.name}
              style={st.person}
            >
              <Avatar url={c.avatar_url} initials={c.avatar} id={c.id} size={40} />
              <Text style={st.name} numberOfLines={1}>{c.name}</Text>
              <View style={[st.box, on && st.boxOn]}>{on ? <Icon name="check" size={13} color="#fff" stroke={3} /> : null}</View>
            </Pressable>
          );
        })}
        {!shown.length ? <Text style={st.hint}>{chats.length ? 'No chats match.' : 'Start a chat first, then call them together.'}</Text> : null}
      </ScrollView>
      <Text style={st.hint}>Everyone needs to allow their microphone{kind === 'video' ? ' and camera' : ''}.</Text>
      <Pressable
        testID="gc-start"
        onPress={() => {
          onClose();
          calls.startGroup(picked.map((p) => ({ id: p.id, name: p.name, avatar_url: p.avatar_url })), kind, name.trim());
          setPicked([]);
          setName('');
        }}
        disabled={!picked.length || calls.busy}
        accessibilityRole="button"
        style={({ pressed }) => [st.start, (!picked.length || calls.busy) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}
      >
        <Icon name={kind === 'video' ? 'video' : 'phone'} size={19} color="#fff" stroke={2} />
        <Text style={st.startText}>Start {kind === 'video' ? 'video' : 'voice'} call</Text>
      </Pressable>
    </Sheet>
  );
}

const st = StyleSheet.create({
  lead: { fontFamily: font.textMedium, fontSize: 14.5, lineHeight: 20, color: palette.inkSoft, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8, marginTop: 6 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12, borderRadius: radii.field, backgroundColor: palette.paper, marginTop: 6 },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, height: 42 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  name: { flex: 1, fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  box: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  hint: { fontFamily: font.textMedium, fontSize: 13.5, color: palette.inkMuted, paddingVertical: 8 },
  start: { flexDirection: 'row', gap: 8, marginTop: 8, height: 54, borderRadius: 18, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  startText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
});
