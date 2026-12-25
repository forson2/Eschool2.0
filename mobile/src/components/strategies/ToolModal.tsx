import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Icon } from '@/components/Icon';
import { font, palette, radii, type } from '@/constants/theme';
import { FIT, byId, fitTop, type QuizQuestion } from '@/lib/strategies';
import { Tap, PopIn } from '@/components/motion';
import { fgc } from '@/lib/appearance';

/** The small window the old page used for quizzes, flashcards and results: a sheet over the screen. */
export function ToolModal({ visible, title, sub, onClose, children }: { visible: boolean; title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.scrim}>
        <PopIn from="bottom" style={[styles.card, { marginTop: insets.top + 40, paddingBottom: insets.bottom + 18 }]} accessibilityViewIsModal testID="tool-modal">
          <View style={styles.head}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} accessibilityRole="header">{title}</Text>
              {sub ? <Text style={type.small}>{sub}</Text> : null}
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
              <Icon name="x" size={20} color={palette.inkSoft} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 6 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </PopIn>
      </View>
    </Modal>
  );
}

export function ModalButton({ title, onPress, kind = 'primary', disabled, busy }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost'; disabled?: boolean; busy?: boolean }) {
  const primary = kind === 'primary';
  return (
    <Tap
      onPress={() => {
        tap('light');
        onPress();
      }}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={({ pressed }) => [styles.btn, primary ? styles.btnPrimary : styles.btnGhost, (disabled || busy) && { opacity: 0.5 }]}
    >
      {busy ? <ActivityIndicator color={primary ? '#fff' : palette.blue} size="small" /> : <Text style={[styles.btnText, !primary && { color: palette.ink }]}>{title}</Text>}
    </Tap>
  );
}

export function Result({ big, text, children }: { big: string; text: string; children?: ReactNode }) {
  return (
    <View>
      <View style={styles.result}>
        <Text style={styles.big} testID="tool-result">{big}</Text>
        <Text style={[type.body, { textAlign: 'center' }]}>{text}</Text>
      </View>
      <View style={styles.foot}>{children}</View>
    </View>
  );
}

/** A multiple-choice quiz, one question at a time; the right answer shows after each pick. */
export function QuizRunner({ qs, onDone }: { qs: QuizQuestion[]; onDone: (score: number, total: number) => void }) {
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const q = qs[i];
  return (
    <View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.round((100 * i) / qs.length)}%` }]} />
      </View>
      <Text style={[type.small, { marginBottom: 6 }]}>Question {i + 1} of {qs.length}{q.from ? ` · ${q.from}` : ''}</Text>
      <Text style={styles.q}>{q.question}</Text>
      <View style={{ gap: 8 }}>
        {q.options.map((o, k) => {
          const right = picked !== null && k === q.correct;
          const wrong = picked === k && k !== q.correct;
          return (
            <Pressable
              key={k}
              disabled={picked !== null}
              onPress={() => {
                setPicked(k);
                if (k === q.correct) {
                  setScore((s) => s + 1);
                  tap('success');
                } else tap('error');
              }}
              accessibilityRole="button"
              testID="quiz-option"
              style={[styles.opt, right && styles.optRight, wrong && styles.optWrong]}
            >
              <Text style={[styles.optText, right && { color: fgc('#1F7A5A') }, wrong && { color: fgc('#B4382F') }]}>{o}</Text>
              {right ? <Icon name="check" size={18} color="#1F7A5A" stroke={2.4} /> : wrong ? <Icon name="x" size={18} color="#B4382F" stroke={2.4} /> : null}
            </Pressable>
          );
        })}
      </View>
      {picked !== null ? (
        <View style={styles.foot}>
          <ModalButton
            title={i + 1 < qs.length ? 'Next' : 'See my score'}
            onPress={() => {
              if (i + 1 < qs.length) {
                setI(i + 1);
                setPicked(null);
              } else onDone(score, qs.length);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** "Which strategies suit you?": 5 questions, then your top 3 to add to your list. */
export function FitQuiz({ onAdd, onClose, busy }: { onAdd: (top: number[]) => void; onClose: () => void; busy: boolean }) {
  const [i, setI] = useState(0);
  const [pts, setPts] = useState<Record<number, number>>({});
  if (i >= FIT.length) {
    const top = fitTop(pts);
    return (
      <View style={{ gap: 10 }} testID="fit-result">
        <Text style={styles.q}>Your top 3 strategies</Text>
        {top.map((id, n) => {
          const s = byId(id)!;
          return (
            <View key={id} style={styles.row}>
              <View style={styles.num}><Text style={styles.numText}>{n + 1}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{s.title}</Text>
                <Text style={type.small}>{s.description}</Text>
              </View>
            </View>
          );
        })}
        <View style={styles.foot}>
          <ModalButton kind="ghost" title="Not now" onPress={onClose} />
          <ModalButton title="Add all 3 to my strategies" busy={busy} onPress={() => onAdd(top)} />
        </View>
      </View>
    );
  }
  const q = FIT[i];
  return (
    <View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.round((100 * i) / FIT.length)}%` }]} />
      </View>
      <Text style={[type.small, { marginBottom: 6 }]}>Question {i + 1} of {FIT.length}</Text>
      <Text style={styles.q}>{q[0]}</Text>
      <View style={{ gap: 8 }}>
        {q[1].map(([label, w]) => (
          <Pressable
            key={label}
            onPress={() => {
              tap('select');
              setPts((p) => {
                const n = { ...p };
                for (const k of Object.keys(w)) n[Number(k)] = (n[Number(k)] || 0) + w[Number(k)];
                return n;
              });
              setI(i + 1);
            }}
            accessibilityRole="button"
            style={styles.opt}
          >
            <Text style={styles.optText}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Flashcards: say the answer, then check; cards you miss come back. */
export function Flashcards({ cards, onDone }: { cards: { front: string; back: string }[]; onDone: (got: number, total: number) => void }) {
  const total = cards.length;
  const [deck, setDeck] = useState(cards);
  const [got, setGot] = useState(0);
  const [seen, setSeen] = useState(0);
  const [shown, setShown] = useState(false);
  const c = deck[0];
  const next = (nextDeck: typeof deck, g: number, s: number) => {
    setShown(false);
    if (nextDeck.length && s < total * 3) {
      setDeck(nextDeck);
      setGot(g);
      setSeen(s);
    } else onDone(g, total);
  };
  return (
    <View>
      <Text style={[type.small, { marginBottom: 8 }]}>{got} of {total} remembered</Text>
      <View style={styles.flash}>
        <Text style={styles.front} testID="flash-front">{c.front}</Text>
        {shown ? <Text style={styles.back}>{c.back}</Text> : null}
      </View>
      <Text style={[type.small, { marginTop: 8 }]}>Say or write the answer first, then check.</Text>
      <View style={styles.foot}>
        {!shown ? (
          <ModalButton title="Show answer" onPress={() => setShown(true)} />
        ) : (
          <>
            <ModalButton kind="ghost" title="Again" onPress={() => next([...deck.slice(1), deck[0]], got, seen + 1)} />
            <ModalButton title="Got it" onPress={() => next(deck.slice(1), got + 1, seen + 1)} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,22,38,0.45)', justifyContent: 'flex-end' },
  card: { flexShrink: 1, backgroundColor: palette.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, paddingHorizontal: 20, paddingTop: 18, maxHeight: '92%' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
  title: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: palette.ink },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, backgroundColor: palette.paper, overflow: 'hidden', marginBottom: 12 },
  barFill: { height: '100%', backgroundColor: palette.blue, borderRadius: 3 },
  q: { fontFamily: font.textBold, fontSize: 17, lineHeight: 24, color: palette.ink, marginBottom: 12 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: palette.lineStrong, backgroundColor: palette.surface },
  optRight: { backgroundColor: '#E3F6EE', borderColor: '#9FD9C2' },
  optWrong: { backgroundColor: '#FDEDEB', borderColor: '#F2B8B2' },
  optText: { flex: 1, fontFamily: font.textSemi, fontSize: 15, lineHeight: 21, color: palette.ink },
  foot: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 16 },
  btn: { height: 46, paddingHorizontal: 18, borderRadius: radii.button, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: palette.blue },
  btnGhost: { backgroundColor: palette.paper },
  btnText: { fontFamily: font.textBold, fontSize: 14.5, color: '#fff' },
  result: { alignItems: 'center', gap: 8, paddingVertical: 14 },
  big: { fontFamily: font.display, fontSize: 40, color: palette.blueInk },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: { width: 32, height: 32, borderRadius: 12, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: font.textBold, fontSize: 14, color: palette.blue },
  rowTitle: { fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  flash: { backgroundColor: palette.sky, borderRadius: 20, padding: 20, gap: 14, minHeight: 140, justifyContent: 'center' },
  front: { fontFamily: font.textBold, fontSize: 18, lineHeight: 25, color: palette.ink, textAlign: 'center' },
  back: { fontFamily: font.text, fontSize: 15.5, lineHeight: 23, color: palette.inkSoft, textAlign: 'center', borderTopWidth: 1, borderTopColor: palette.lineStrong, paddingTop: 12 },
});
