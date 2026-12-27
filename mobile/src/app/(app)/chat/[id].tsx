import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type ViewStyle,
} from 'react-native';
import Animated, { FadeIn, FadeInUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AdminPersonStrip, SavedReplies } from '@/components/admin/ChatExtras';
import { tap } from '@/components/auth/Buttons';
import { Avatar, PillButton } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { font, palette, radii, statusBar, type } from '@/constants/theme';
import {
  chatUser, clock, dayLabel, openFile, report, REPORT_REASONS, send, sendFile, setBlock, setMute, thread,
  type ChatMessage, type ChatUser,
} from '@/lib/messages';
import { useCalls } from '@/lib/calls';
import { useSession } from '@/lib/session';
import { Tap, PopIn } from '@/components/motion';
import { bgc, fgc } from '@/lib/appearance';

type Row = { kind: 'msg'; m: ChatMessage; first: boolean; last: boolean } | { kind: 'day'; label: string; key: string };

/** One chat. New messages arrive by themselves (checked every 4 seconds while the chat is open). */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const other = Number(id);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { api, user, freshToken } = useSession();
  const calls = useCalls();
  const me = user?.id ?? 0;
  const [info, setInfo] = useState<ChatUser | null>(null);
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastId = useRef(0);

  const loadInfo = useCallback(() => chatUser(api, other).then(setInfo).catch(() => setNote('Couldn’t load this chat.')), [api, other]);

  useEffect(() => {
    let alive = true;
    void loadInfo();
    thread(api, other)
      .then((t) => {
        if (!alive) return;
        setMsgs(t);
        lastId.current = t.length ? t[t.length - 1].id : 0;
      })
      .catch(() => alive && setMsgs([]));
    // newer messages every 4 seconds
    const h = setInterval(() => {
      thread(api, other, lastId.current || undefined)
        .then((t) => {
          if (!alive || !t.length) return;
          lastId.current = Math.max(lastId.current, t[t.length - 1].id);
          setMsgs((cur) => {
            const have = new Set((cur ?? []).map((m) => m.id));
            return [...(cur ?? []), ...t.filter((m) => !have.has(m.id))];
          });
        })
        .catch(() => {});
    }, 4000);
    return () => {
      alive = false;
      clearInterval(h);
    };
  }, [api, other, loadInfo]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(t);
  }, [note]);

  // newest at the bottom: the list is drawn upside down, so rows go newest first
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const list = msgs ?? [];
    list.forEach((m, i) => {
      const prev = list[i - 1];
      const next = list[i + 1];
      const day = dayLabel(m.timestamp);
      if (!prev || dayLabel(prev.timestamp) !== day) out.push({ kind: 'day', label: day, key: `d${m.id}` });
      const sameAsPrev = !!prev && prev.sender_id === m.sender_id && dayLabel(prev.timestamp) === day && prev.kind !== 'call';
      const sameAsNext = !!next && next.sender_id === m.sender_id && dayLabel(next.timestamp) === day && next.kind !== 'call';
      out.push({ kind: 'msg', m, first: !sameAsPrev, last: !sameAsNext });
    });
    return out.reverse();
  }, [msgs]);

  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    if (t.length > 2000) return setNote('Please keep a message under 2,000 characters.');
    tap('light');
    const temp: ChatMessage = { id: -Date.now(), sender_id: me, receiver_id: other, text: t, timestamp: new Date().toISOString(), read: false, is_broadcast: false, kind: 'text', pending: true };
    setMsgs((cur) => [...(cur ?? []), temp]);
    setText('');
    try {
      const r = await send(api, other, t);
      if (!r.success || !r.message) throw new Error();
      const real = r.message;
      lastId.current = Math.max(lastId.current, real.id);
      setMsgs((cur) => (cur ?? []).filter((m) => m.id !== real.id).map((m) => (m.id === temp.id ? real : m)));
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : '';
      setMsgs((cur) => (cur ?? []).map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true } : m)));
      setNote(msg || 'Your message wasn’t sent. Tap it to try again.');
      tap('error');
    }
  };

  const retry = (m: ChatMessage) => {
    setMsgs((cur) => (cur ?? []).filter((x) => x.id !== m.id));
    setText(m.text);
  };

  const attach = async () => {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if (a.size && a.size > 10 * 1024 * 1024) return setNote('That file is bigger than 10 MB.');
    setBusy(true);
    try {
      const m = await sendFile(await freshToken(), other, { uri: a.uri, name: a.name, mimeType: a.mimeType, file: (a as { file?: Blob }).file });
      lastId.current = Math.max(lastId.current, m.id);
      setMsgs((cur) => [...(cur ?? []).filter((x) => x.id !== m.id), m]);
      tap('success');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'The file could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (what: 'mute' | 'block') => {
    setMenu(false);
    if (!info) return;
    const on = what === 'mute' ? !info.muted : !info.blocked;
    try {
      await (what === 'mute' ? setMute(api, other, on) : setBlock(api, other, on));
      setNote(what === 'mute' ? (on ? 'Muted. You won’t be notified of their messages.' : 'Unmuted.') : on ? 'Blocked. They can’t message you.' : 'Unblocked.');
      await loadInfo();
    } catch {
      setNote('That didn’t work. Try again.');
    }
  };

  const name = info?.user.name ?? '';
  const canSend = !!info && info.can_message && !info.blocked;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style={statusBar} />
      <View style={[styles.head, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.iconBtn}>
          <Icon name="chevronLeft" size={22} color={palette.ink} stroke={2.2} />
        </Pressable>
        <Avatar url={info?.user.avatar_url} initials={info?.user.avatar} id={other} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
            {name || ' '}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {info?.muted ? 'Muted · ' : ''}Only the two of you can read this chat
          </Text>
        </View>
        {/* voice and video calls, as on the old Messages page (the person must be someone you may message) */}
        {(['audio', 'video'] as const).map((k) => (
          <Pressable
            key={k}
            testID={`call-${k}`}
            onPress={() => {
              tap('light');
              if (!info) return;
              if (calls.busy) setNote('You are already on a call.');
              else calls.start({ id: other, name, avatar_url: info.user.avatar_url }, k);
            }}
            disabled={!canSend}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={k === 'audio' ? 'Voice call' : 'Video call'}
            style={[styles.iconBtn, !canSend && { opacity: 0.35 }]}
          >
            <Icon name={k === 'audio' ? 'phone' : 'video'} size={20} color={palette.ink} stroke={2} />
          </Pressable>
        ))}
        <Pressable
          onPress={() => {
            tap('light');
            setMenu(true);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Chat options"
          style={styles.iconBtn}
        >
          <Icon name="list" size={20} color={palette.ink} stroke={2.2} />
        </Pressable>
      </View>

      {/* an admin answering the help desk: who this is and anything open about them (the old admin Messages page) */}
      {user?.role === 'admin' ? <AdminPersonStrip id={other} /> : null}

      {!msgs ? (
        <ActivityIndicator color={palette.blue} style={{ marginTop: 60, flex: 1 }} />
      ) : (
        <FlatList
          inverted
          data={rows}
          keyExtractor={(r) => (r.kind === 'day' ? r.key : String(r.m.id))}
          contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 12, flexGrow: 1 }}
          keyboardDismissMode="interactive"
          ListFooterComponent={
            msgs.length ? undefined : (
              <View style={styles.hello}>
                <Avatar url={info?.user.avatar_url} initials={info?.user.avatar} id={other} size={72} />
                <Text style={styles.helloName}>{name}</Text>
                <Text style={styles.helloText}>Say hello! Messages here are private between the two of you.</Text>
              </View>
            )
          }
          renderItem={({ item, index }) =>
            item.kind === 'day' ? (
              <View style={styles.day}>
                <Text style={styles.dayText}>{item.label}</Text>
              </View>
            ) : (
              <Bubble
                r={item}
                mine={item.m.sender_id === me}
                animate={index === 0 && !reduce}
                onRetry={() => retry(item.m)}
                onFile={async () => {
                  if (!item.m.file) return;
                  try {
                    await openFile(await freshToken(), item.m.file);
                  } catch (e) {
                    setNote(e instanceof Error ? e.message : 'The file could not be opened.');
                  }
                }}
              />
            )
          }
        />
      )}

      {note ? (
        <Animated.View entering={FadeIn.duration(150)} style={styles.note} accessibilityRole="alert">
          <Text style={styles.noteText}>{note}</Text>
        </Animated.View>
      ) : null}

      {info && !canSend ? (
        <View style={[styles.blocked, { paddingBottom: insets.bottom + 12 }]}>
          <Text style={styles.blockedText}>{info.blocked ? `You blocked ${name}. They can’t message you, and you can’t message them.` : info.reason || 'You can’t message this person.'}</Text>
          {info.blocked ? <PillButton label="Unblock" tone="soft" onPress={() => toggle('block')} /> : null}
        </View>
      ) : (
        <>
        {user?.role === 'admin' ? <SavedReplies onPick={(t) => setText((cur) => (cur.trim() ? `${cur.trim()} ${t}` : t))} /> : null}
        <View style={[styles.compose, { paddingBottom: insets.bottom + 10 }]}>
          <Pressable onPress={attach} disabled={busy || !canSend} hitSlop={6} accessibilityRole="button" accessibilityLabel="Send a file" style={styles.attach}>
            {busy ? <ActivityIndicator size="small" color={palette.inkMuted} /> : <Icon name="paperclip" size={21} color={palette.inkSoft} stroke={2} />}
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type a message…"
            placeholderTextColor={palette.inkFaint}
            multiline
            maxLength={2000}
            style={styles.input}
            accessibilityLabel="Message"
          />
          <Tap scaleTo={0.92}
            onPress={submit}
            disabled={!text.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={({ pressed }) => [styles.send, !text.trim() && { backgroundColor: palette.lineStrong }]}
          >
            <Icon name="arrowRight" size={20} color="#fff" stroke={2.4} />
          </Tap>
        </View>
        </>
      )}

      <Sheet visible={menu} onClose={() => setMenu(false)} bottom={insets.bottom}>
        <Text style={[type.overline, { marginBottom: 6 }]}>{name}</Text>
        <SheetRow icon="user" label="View profile" onPress={() => { setMenu(false); router.push({ pathname: '/profile/[id]', params: { id: String(other) } }); }} />
        <SheetRow icon="bell" label={info?.muted ? 'Unmute' : 'Mute notifications'} onPress={() => toggle('mute')} />
        <SheetRow icon="xCircle" label={info?.blocked ? 'Unblock' : 'Block'} onPress={() => toggle('block')} danger={!info?.blocked} />
        <SheetRow icon="flag" label="Report" danger onPress={() => { setMenu(false); setReporting(true); }} />
      </Sheet>

      <ReportSheet
        visible={reporting}
        name={name}
        bottom={insets.bottom}
        onClose={() => setReporting(false)}
        onSend={async (reason, block) => {
          try {
            const r = await report(api, other, reason, block);
            setReporting(false);
            setNote(r.blocked ? 'Thanks. Eschool will look at this chat, and they are blocked.' : 'Thanks. Eschool will look at this chat.');
            if (r.blocked) await loadInfo();
          } catch (e) {
            setNote(e instanceof Error ? e.message : 'The report could not be sent.');
          }
        }}
      />
    </KeyboardAvoidingView>
  );
}

function Bubble({ r, mine, animate, onRetry, onFile }: { r: Extract<Row, { kind: 'msg' }>; mine: boolean; animate: boolean; onRetry: () => void; onFile: () => void }) {
  const m = r.m;
  if (m.kind === 'call') {
    return (
      <View style={styles.sys}>
        <Icon name={/video/i.test(m.text) ? 'video' : 'phone'} size={14} color={palette.inkMuted} stroke={2} />
        <Text style={styles.sysText}>
          {m.text.replace(/^\s*(📞|📹|🎥)\s*/u, '')} · {clock(m.timestamp)}
        </Text>
      </View>
    );
  }
  const body = m.kind === 'file' && m.file ? (
    <Pressable onPress={onFile} accessibilityRole="button" accessibilityLabel={`File ${m.file.name}, ${m.file.size_text}. Open`} style={[styles.file, mine && { backgroundColor: bgc('rgba(255,255,255,0.16)') }]}>
      <View style={[styles.fileIcon, mine && { backgroundColor: bgc('rgba(255,255,255,0.22)') }]}>
        <Text style={[styles.fileExt, mine && { color: fgc('#fff') }]}>{(m.file.ext || 'file').slice(0, 4).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.fileName, mine && { color: fgc('#fff') }]} numberOfLines={2}>
          {m.file.name}
        </Text>
        <Text style={[styles.meta, mine && { color: fgc('rgba(255,255,255,0.75)') }]}>{m.file.size_text} · Tap to open</Text>
      </View>
    </Pressable>
  ) : (
    <Text style={[styles.text, mine && { color: fgc('#fff') }]}>{m.text}</Text>
  );
  return (
    <Animated.View
      entering={animate ? FadeInUp.springify().dampingRatio(1) : undefined}
      style={[styles.msgRow, mine ? { justifyContent: 'flex-end' } : null, { marginTop: r.first ? 10 : 2 }]}
    >
      <Shell
        onPress={m.failed ? onRetry : undefined}
        style={[
          styles.bubble,
          mine ? styles.mine : styles.theirs,
          mine ? { borderBottomRightRadius: r.last ? 6 : 20, borderTopRightRadius: r.first ? 20 : 6 } : { borderBottomLeftRadius: r.last ? 6 : 20, borderTopLeftRadius: r.first ? 20 : 6 },
          m.pending && { opacity: 0.6 },
          m.failed && { backgroundColor: palette.danger },
        ]}
        accessibilityLabel={`${mine ? 'You' : 'They'}: ${m.text}${m.failed ? '. Not sent, tap to try again' : ''}`}
      >
        {body}
        {r.last ? (
          <Text style={[styles.meta, mine && { color: fgc('rgba(255,255,255,0.75)'), textAlign: 'right' }]}>
            {m.failed ? 'Not sent · tap to retry' : m.pending ? 'Sending…' : `${clock(m.timestamp)}${mine && m.read ? ' · Read' : ''}`}
          </Text>
        ) : null}
      </Shell>
    </Animated.View>
  );
}

/** A bubble is only tappable when its message failed to send (tap to try again): otherwise a plain view, so a file
 * card inside it can be tapped. */
function Shell({ onPress, style, accessibilityLabel, children }: {
  onPress?: () => void; style: StyleProp<ViewStyle>; accessibilityLabel: string; children: React.ReactNode;
}) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={style} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
        {children}
      </Pressable>
    );
  }
  return (
    <View style={style} accessible={false} aria-label={accessibilityLabel}>
      {children}
    </View>
  );
}

function Sheet({ visible, onClose, bottom, children }: { visible: boolean; onClose: () => void; bottom: number; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close">
        <PopIn from="bottom">
          <Pressable style={[styles.sheet, { paddingBottom: bottom + 16 }]} onPress={() => {}}>
            {children}
          </Pressable>
        </PopIn>
      </Pressable>
    </Modal>
  );
}

function SheetRow({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: palette.blueSoft }]}>
      <Icon name={icon} size={20} color={danger ? palette.danger : palette.ink} stroke={2} />
      <Text style={[styles.sheetText, danger && { color: palette.danger }]}>{label}</Text>
    </Pressable>
  );
}

/** The website's report window: a reason, more details, and "also block them". */
function ReportSheet({ visible, name, bottom, onClose, onSend }: { visible: boolean; name: string; bottom: number; onClose: () => void; onSend: (reason: string, block: boolean) => Promise<void> }) {
  const [why, setWhy] = useState(REPORT_REASONS[0]);
  const [more, setMore] = useState('');
  const [block, setBlockOn] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible={visible} onClose={onClose} bottom={bottom}>
      <Text style={styles.sheetTitle}>Report {name}</Text>
      <Text style={[styles.meta, { marginBottom: 10 }]}>The last 20 messages are sent to Eschool staff, who will look at them. {name} isn’t told who reported them.</Text>
      <Text style={[type.overline, { marginBottom: 6 }]}>What happened?</Text>
      {REPORT_REASONS.map((r) => (
        <Pressable key={r} onPress={() => setWhy(r)} accessibilityRole="radio" accessibilityState={{ checked: why === r }} style={styles.reason}>
          <View style={[styles.radio, why === r && { borderColor: palette.danger }]}>{why === r ? <View style={styles.dot} /> : null}</View>
          <Text style={styles.reasonText}>{r}</Text>
        </Pressable>
      ))}
      <TextInput value={more} onChangeText={setMore} placeholder="Anything else? (optional)" placeholderTextColor={palette.inkFaint} multiline maxLength={400} style={styles.more} />
      <Pressable onPress={() => setBlockOn(!block)} accessibilityRole="checkbox" accessibilityState={{ checked: block }} style={styles.reason}>
        <View style={[styles.box, block && { backgroundColor: palette.danger, borderColor: palette.danger }]}>{block ? <Icon name="check" size={13} color="#fff" stroke={3} /> : null}</View>
        <Text style={styles.reasonText}>Also block {name}</Text>
      </Pressable>
      <Pressable
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          await onSend(more.trim() ? `${why}: ${more.trim()}` : why, block);
          setBusy(false);
        }}
        accessibilityRole="button"
        style={({ pressed }) => [styles.reportBtn, pressed && { opacity: 0.85 }]}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.reportText}>Send report</Text>}
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: palette.surface, borderBottomWidth: 1, borderBottomColor: palette.line },
  iconBtn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.textBold, fontSize: 16.5, color: palette.ink },
  sub: { fontFamily: font.text, fontSize: 12.5, color: palette.inkMuted },
  hello: { alignItems: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 30 },
  helloName: { fontFamily: font.display, fontSize: 22, color: palette.ink, marginTop: 6 },
  helloText: { ...type.body, fontSize: 14.5, textAlign: 'center' },
  day: { alignSelf: 'center', paddingHorizontal: 12, height: 26, borderRadius: 13, backgroundColor: 'rgba(13, 23, 48, 0.06)', justifyContent: 'center', marginVertical: 12 },
  dayText: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkSoft },
  msgRow: { flexDirection: 'row' },
  bubble: { maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, gap: 3 },
  mine: { backgroundColor: palette.blue },
  theirs: { backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  text: { fontFamily: font.text, fontSize: 15.5, lineHeight: 21, color: palette.ink },
  meta: { fontFamily: font.textMedium, fontSize: 11.5, color: palette.inkMuted },
  sys: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 6, marginVertical: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: 'rgba(13, 23, 48, 0.05)' },
  sysText: { fontFamily: font.textMedium, fontSize: 12.5, color: palette.inkSoft },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, backgroundColor: 'rgba(13, 23, 48, 0.04)', minWidth: 220 },
  fileIcon: { width: 42, height: 42, borderRadius: 10, backgroundColor: palette.blueSoft, alignItems: 'center', justifyContent: 'center' },
  fileExt: { fontFamily: font.textHeavy, fontSize: 11, color: palette.blue },
  fileName: { fontFamily: font.textSemi, fontSize: 14, lineHeight: 19, color: palette.ink },
  note: { position: 'absolute', left: 16, right: 16, bottom: 110, padding: 12, borderRadius: 12, backgroundColor: palette.ink },
  noteText: { fontFamily: font.textSemi, fontSize: 14, color: '#fff', textAlign: 'center' },
  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingTop: 10, backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.line },
  attach: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1, minHeight: 44, maxHeight: 130, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11,
    backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, fontFamily: font.text, fontSize: 16, color: palette.ink,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  blocked: { padding: 16, gap: 10, alignItems: 'center', backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.line },
  blockedText: { ...type.body, fontSize: 14.5, textAlign: 'center' },
  scrim: { flex: 1, backgroundColor: 'rgba(13, 23, 48, 0.36)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: palette.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, padding: 20, gap: 2 },
  sheetTitle: { fontFamily: font.display, fontSize: 22, color: palette.ink, marginBottom: 6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 54, paddingHorizontal: 10, borderRadius: 12 },
  sheetText: { fontFamily: font.textSemi, fontSize: 16, color: palette.ink },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.danger },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  reasonText: { flex: 1, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  more: { minHeight: 70, borderRadius: 12, borderWidth: 1, borderColor: palette.lineStrong, padding: 12, marginTop: 6, fontFamily: font.text, fontSize: 15, color: palette.ink, textAlignVertical: 'top' },
  reportBtn: { height: 52, borderRadius: 16, backgroundColor: palette.danger, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  reportText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
});
