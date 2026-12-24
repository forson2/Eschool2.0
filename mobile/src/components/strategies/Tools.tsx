import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Checkbox, tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import type { Hub } from '@/components/strategies/hub';
import { font, motion, palette, radii, type } from '@/constants/theme';

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** Study tools: flashcards made from your notes, and "Explain it simply" (saved to your notes). */
export function Tools({ hub }: { hub: Hub }) {
  const [topic, setTopic] = useState(hub.explainTopic);
  const [text, setText] = useState('');
  const [stuck, setStuck] = useState('');
  const [checks, setChecks] = useState([false, false, false]);
  const [busy, setBusy] = useState(false);
  const { cards, loadNotes } = hub;

  useEffect(() => {
    if (!cards) void loadNotes();
  }, [cards, loadNotes]);

  const save = async () => {
    const t = topic.trim();
    const x = text.trim();
    const s = stuck.trim();
    if (!t || x.length < 20) {
      hub.note('Write the topic and at least a sentence or two explaining it.', true);
      return;
    }
    setBusy(true);
    try {
      const body = `<p>${esc(x).replace(/\n/g, '<br>')}</p>` + (s ? `<p><b>Where I got stuck:</b> ${esc(s).replace(/\n/g, '<br>')}</p>` : '');
      await hub.api.old('/api/notes', {
        method: 'POST',
        body: { title: `Explain: ${t}`, body, context_key: 'strategies', context_label: 'Strategies · Explain it', context_url: '/strategies#tools' },
      });
      await hub.api.old('/api/strategies/used-today', { method: 'POST', body: { sid: 6 } });
      hub.note(`Saved to your notes. ${s ? 'Study the part where you got stuck next.' : 'Nice work!'}`);
      setTopic('');
      setText('');
      setStuck('');
      setChecks([false, false, false]);
      hub.setExplainTopic('');
      void loadNotes();
      void hub.refresh();
    } catch (e) {
      hub.note(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.box} testID="flash-box">
        <Head icon="layers" bg={palette.sky} fg="#2F6FC2" title="Flashcards from my notes" />
        <Text style={styles.body}>
          {!cards
            ? 'Loading your notes…'
            : cards.length
              ? `You have ${cards.length} note${cards.length === 1 ? '' : 's'} that can be flashcards. Each note’s title is the question and the text under it is the answer.`
              : 'None of your notes can be a card yet. A card needs a title (the question) and some text under it (the answer). Write one in Explain it simply below, or with the Notes button on the website.'}
        </Text>
        <Btn icon="play" title="Start flashcards" disabled={!cards?.length} onPress={() => void hub.startFlashcards()} />
      </View>

      <View style={styles.box} testID="explain-box">
        <Head icon="users" bg={palette.peach} fg="#C2622D" title="Explain it simply (Feynman)" />
        <Text style={styles.label}>Topic</Text>
        <TextInput value={topic} onChangeText={setTopic} maxLength={100} placeholder="e.g. Laws of indices" placeholderTextColor={palette.inkFaint} style={styles.input} accessibilityLabel="Topic" />
        <Text style={styles.label}>Explain it like you’re teaching a younger learner</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          maxLength={3000}
          multiline
          placeholder="Use simple words and one example…"
          placeholderTextColor={palette.inkFaint}
          style={[styles.input, styles.area, { minHeight: 130 }]}
          accessibilityLabel="Your explanation"
        />
        <Text style={styles.label}>Where did you get stuck? (this is what to study next)</Text>
        <TextInput
          value={stuck}
          onChangeText={setStuck}
          maxLength={1000}
          multiline
          placeholder="e.g. I couldn’t explain why a⁰ = 1"
          placeholderTextColor={palette.inkFaint}
          style={[styles.input, styles.area, { minHeight: 70 }]}
          accessibilityLabel="Where you got stuck"
        />
        <View style={{ gap: 4 }}>
          {['No words I couldn’t explain', 'I used an example', 'I checked it against my notes or the lesson'].map((l, i) => (
            <Checkbox key={l} label={l} checked={checks[i]} onChange={(v) => setChecks((c) => c.map((x, k) => (k === i ? v : x)))} />
          ))}
        </View>
        <Pressable
          onPress={() => {
            tap('light');
            void save();
          }}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.saveBtn, pressed && { transform: [{ scale: motion.pressScale }] }]}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save to my notes</Text>}
        </Pressable>
      </View>
    </View>
  );
}

function Head({ icon, bg, fg, title }: { icon: IconName; bg: string; fg: string; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={[styles.ic, { backgroundColor: bg }]}>
        <Icon name={icon} size={18} color={fg} />
      </View>
      <Text style={styles.h2}>{title}</Text>
    </View>
  );
}

function Btn({ title, onPress, icon, disabled }: { title: string; onPress: () => void; icon: IconName; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.btn, disabled && { opacity: 0.5 }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      <Icon name={icon} size={16} color="#fff" stroke={2} />
      <Text style={styles.saveText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: palette.line },
  ic: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  h2: { flex: 1, fontFamily: font.textBold, fontSize: 16.5, lineHeight: 22, color: palette.ink },
  body: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  label: { fontFamily: font.textBold, fontSize: 13.5, color: palette.ink, marginTop: 4 },
  input: { borderWidth: 1, borderColor: palette.lineStrong, borderRadius: radii.field, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.textMedium, fontSize: 15, color: palette.ink, minHeight: 46 },
  area: { textAlignVertical: 'top' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 44, paddingHorizontal: 16, borderRadius: radii.button, backgroundColor: palette.blue, alignSelf: 'flex-start' },
  saveBtn: { height: 48, borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  saveText: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
});
