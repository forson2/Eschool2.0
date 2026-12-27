import { useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInUp, SlideOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/components/auth/Buttons';
import { Avatar } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { Sheet } from '@/components/settings/kit';
import { font, palette, radii } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { searchPeople, type Person } from '@/lib/messages';
import { useSession } from '@/lib/session';

import { CallView, type CallHandle, type CallOut, type Member } from './CallView';
import { Tap } from '@/components/motion';

type Who = { id: number; name: string; avatar_url?: string | null };
export type Incoming = { group: boolean; id: number; kind: 'audio' | 'video'; person: Who; title?: string; others?: number };
export type ActiveCall =
  | { mode: 'start'; kind: 'audio' | 'video'; person: Who }
  | { mode: 'answer'; id: number; kind: 'audio' | 'video'; person: Who }
  | { mode: 'startGroup'; kind: 'audio' | 'video'; ids: number[]; title: string }
  | { mode: 'join'; id: number; kind: 'audio' | 'video'; title: string };

const NIGHT = '#101828';
const initials = (n: string) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Someone is calling: a card at the top over any screen, with Decline and Answer (or Join for a group call). */
export function IncomingCard({ incoming, onAnswer, onDecline }: { incoming: Incoming; onAnswer: () => void; onDecline: () => void }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const what = incoming.group
    ? `is calling you in a group ${incoming.kind === 'video' ? 'video' : 'voice'} call with ${incoming.others} ${incoming.others === 1 ? 'person' : 'people'}`
    : `is calling you · ${incoming.kind === 'video' ? 'Video call' : 'Voice call'}`;
  return (
    <Animated.View
      entering={reduce ? FadeIn : SlideInUp.springify().damping(30).stiffness(260)}
      exiting={reduce ? FadeOut : SlideOutUp.duration(200)}
      style={[st.incoming, { top: insets.top + 8 }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      testID="incoming-call"
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar url={incoming.person.avatar_url} initials={initials(incoming.person.name)} id={incoming.person.id} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={st.inName} numberOfLines={1}>{incoming.person.name}{incoming.title ? ` · ${incoming.title}` : ''}</Text>
          <Text style={st.inWhat} numberOfLines={2}>{what}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Pressable testID="call-decline" onPress={() => { tap('light'); onDecline(); }} accessibilityRole="button" style={({ pressed }) => [st.inBtn, { backgroundColor: palette.danger }, pressed && { opacity: 0.85 }]}>
          <Icon name="hangup" size={20} color="#fff" stroke={2} />
          <Text style={st.inBtnText}>Decline</Text>
        </Pressable>
        <Pressable testID="call-answer" onPress={() => { tap('success'); onAnswer(); }} accessibilityRole="button" style={({ pressed }) => [st.inBtn, { backgroundColor: palette.teal }, pressed && { opacity: 0.85 }]}>
          <Icon name={incoming.kind === 'video' ? 'video' : 'phone'} size={19} color="#fff" stroke={2} />
          <Text style={st.inBtnText}>{incoming.group ? 'Join' : 'Answer'}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

/**
 * The call screen, over everything: the other person (their picture on a video call, their photo and name on a
 * voice call) or the group's tiles, the time, and the buttons: microphone, camera and switching camera on a video
 * call, adding people to a group call, and hanging up.
 */
export function CallScreen({ call, onClose }: { call: ActiveCall; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { api, user, freshToken } = useSession();
  const view = useRef<CallHandle>(null);
  const [state, setState] = useState<'calling' | 'ringing' | 'connecting' | 'connected' | 'reconnecting'>(call.mode === 'start' || call.mode === 'startGroup' ? 'calling' : 'connecting');
  const [since, setSince] = useState(0);
  const [now, setNow] = useState(0);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [members, setMembers] = useState<Member[]>([]);
  const [pill, setPill] = useState('');
  const [ended, setEnded] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const group = call.mode === 'startGroup' || call.mode === 'join';
  const video = call.kind === 'video';

  // start the call in the page: the connection servers, then start / answer / join
  useEffect(() => {
    let alive = true;
    (async () => {
      const cfg = await api.old<{ iceServers: unknown[] }>('/api/calls/config').catch(() => ({ iceServers: [] }));
      const token = (await freshToken()) ?? '';
      if (!alive) return;
      const base = { api: API_URL, token, iceServers: cfg.iceServers ?? [], me: { id: user?.id ?? 0, name: `${user?.firstname ?? ''} ${user?.lastname ?? ''}`.trim() } };
      if (call.mode === 'start') view.current?.send({ ...base, type: 'start', kind: call.kind, callee: call.person.id });
      else if (call.mode === 'answer') view.current?.send({ ...base, type: 'answer', id: call.id });
      else if (call.mode === 'startGroup') view.current?.send({ ...base, type: 'startGroup', kind: call.kind, ids: call.ids, title: call.title });
      else view.current?.send({ ...base, type: 'join', id: call.id, kind: call.kind });
    })();
    // a fresh sign-in token for the page every 4 minutes (they last 15)
    const t = setInterval(async () => {
      const token = await freshToken();
      if (token) view.current?.send({ type: 'token', token });
    }, 240000);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the call's timer
  useEffect(() => {
    if (!since || ended) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since, ended]);

  // after the call ends, say how, then close
  useEffect(() => {
    if (ended === null) return;
    const t = setTimeout(onClose, 1600);
    return () => clearTimeout(t);
  }, [ended, onClose]);

  const onMessage = (m: CallOut) => {
    if (m.type === 'state') {
      setState(m.state);
      if (m.since) {
        setSince(m.since);
        setNow(Date.now());
      }
    } else if (m.type === 'members') setMembers(m.list);
    else if (m.type === 'pill') setPill(m.text);
    else if (m.type === 'invited') setPill(m.problems.join(' '));
    else if (m.type === 'ended') {
      tap('light');
      setEnded(m.message);
    }
  };

  const person = call.mode === 'start' || call.mode === 'answer' ? call.person : null;
  const title = group ? (call.mode === 'join' || call.mode === 'startGroup' ? call.title : '') : person?.name ?? '';
  const status = ended ?? (state === 'calling' ? 'Calling…' : state === 'ringing' ? (group ? 'Ringing everyone…' : 'Ringing…') : state === 'connecting' ? 'Connecting…'
    : state === 'reconnecting' ? 'Reconnecting…' : since ? clock(now - since) : 'Connected');
  const showFace = !group && (!video || state !== 'connected');
  const inCall = members.filter((m) => m.status === 'joined').length;

  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={() => view.current?.send({ type: 'end' })} statusBarTranslucent presentationStyle="fullScreen">
      <View style={st.screen} testID="call-screen">
        <View style={StyleSheet.absoluteFill}>
          <CallView ref={view} onMessage={onMessage} />
        </View>

        {/* soft shade behind the words and buttons, so they read over a moving picture */}
        {video ? (
          <>
            <LinearGradient pointerEvents="none" colors={['rgba(16,24,40,0.7)', 'rgba(16,24,40,0)']} style={[st.shade, { top: 0, height: insets.top + 120 }]} />
            <LinearGradient pointerEvents="none" colors={['rgba(16,24,40,0)', 'rgba(16,24,40,0.75)']} style={[st.shade, { bottom: 0, height: insets.bottom + 170 }]} />
          </>
        ) : null}
        <View pointerEvents="none" style={[st.top, { paddingTop: insets.top + 14 }]}>
          <Text style={st.kind}>{group ? `Group ${video ? 'video' : 'voice'} call${inCall ? ` · ${inCall} in the call` : ''}` : video ? 'Video call' : 'Voice call'}</Text>
          {!showFace ? <Text style={st.titleSmall} numberOfLines={1}>{title}</Text> : null}
          {!showFace ? <Text style={st.statusSmall} testID="call-status">{status}</Text> : null}
        </View>

        {showFace && person ? (
          <View pointerEvents="none" style={st.face}>
            <Avatar url={person.avatar_url} initials={initials(person.name)} id={person.id} size={124} />
            <Text style={st.name} numberOfLines={2}>{person.name}</Text>
            <Text style={st.status} testID="call-status">{status}</Text>
          </View>
        ) : null}

        {pill ? (
          <Animated.View entering={FadeIn} style={[st.pill, { top: insets.top + 96 }]}>
            <Text style={st.pillText}>{pill}</Text>
          </Animated.View>
        ) : null}

        <View style={[st.controls, { paddingBottom: insets.bottom + 26 }]}>
          <Ctl testID="call-mic" icon={mic ? 'mic' : 'micOff'} label={mic ? 'Mute' : 'Unmute'} off={!mic} onPress={() => { setMic(!mic); view.current?.send({ type: 'mic', on: !mic }); }} disabled={!!ended} />
          {video ? <Ctl testID="call-cam" icon={cam ? 'video' : 'videoOff'} label={cam ? 'Camera' : 'Camera off'} off={!cam} onPress={() => { setCam(!cam); view.current?.send({ type: 'cam', on: !cam }); }} disabled={!!ended} /> : null}
          {video ? <Ctl icon="refresh" label="Flip" onPress={() => view.current?.send({ type: 'flip' })} disabled={!!ended || !cam} /> : null}
          {group ? <Ctl testID="call-add" icon="userPlus" label="Add" onPress={() => setAdding(true)} disabled={!!ended || members.length >= 8} /> : null}
          <Ctl testID="call-end" icon="hangup" label={group ? 'Leave' : 'End'} danger onPress={() => (ended ? onClose() : view.current?.send({ type: 'end' }))} />
        </View>
      </View>
      {group ? (
        <AddPeople
          open={adding}
          have={members.map((m) => m.id)}
          room={8 - members.length}
          onClose={() => setAdding(false)}
          onAdd={(ids) => {
            setAdding(false);
            view.current?.send({ type: 'invite', ids });
          }}
        />
      ) : null}
    </Modal>
  );
}

function Ctl({ icon, label, onPress, off, danger, disabled, testID }: { icon: IconName; label: string; onPress: () => void; off?: boolean; danger?: boolean; disabled?: boolean; testID?: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 6, width: 66 }}>
      <Tap scaleTo={0.94}
        testID={testID}
        onPress={() => { tap('light'); onPress(); }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, selected: off }}
        style={({ pressed }) => [st.ctl, off && st.ctlOff, danger && st.ctlEnd, disabled && { opacity: 0.4 }]}
      >
        <Icon name={icon} size={26} color={off ? NIGHT : '#fff'} stroke={2} />
      </Tap>
      <Text style={st.ctlText}>{label}</Text>
    </View>
  );
}

/** Add people to a group call (up to 8 in all): search by name. */
function AddPeople({ open, have, room, onClose, onAdd }: { open: boolean; have: number[]; room: number; onClose: () => void; onAdd: (ids: number[]) => void }) {
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(() => searchPeople(api, q.trim()).then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [api, q]);
  const list = q.trim().length < 2 ? [] : found.filter((p) => !have.includes(p.id));
  return (
    <Sheet visible={open} onClose={onClose} title="Add people">
      <View style={st.search}>
        <Icon name="search" size={18} color={palette.inkMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search a name" placeholderTextColor={palette.inkFaint} autoCapitalize="none" autoCorrect={false} style={st.searchInput} accessibilityLabel="Search a name" />
      </View>
      <ScrollView style={{ maxHeight: 300, marginTop: 10 }} keyboardShouldPersistTaps="handled">
        {list.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Pressable
              key={p.id}
              onPress={() => setPicked((x) => (on ? x.filter((y) => y !== p.id) : x.length < room ? [...x, p.id] : x))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={st.person}
            >
              <Avatar url={p.avatar_url} initials={p.avatar} id={p.id} size={40} />
              <Text style={st.personName} numberOfLines={1}>{p.name}</Text>
              <View style={[st.box, on && st.boxOn]}>{on ? <Icon name="check" size={13} color="#fff" stroke={3} /> : null}</View>
            </Pressable>
          );
        })}
        {q.trim().length >= 2 && !list.length ? <Text style={st.hint}>No one found.</Text> : null}
        {q.trim().length < 2 ? <Text style={st.hint}>Type at least 2 letters of a name. Room for {room} more.</Text> : null}
      </ScrollView>
      <Pressable onPress={() => onAdd(picked)} disabled={!picked.length} accessibilityRole="button" style={({ pressed }) => [st.addBtn, !picked.length && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
        <Text style={st.addBtnText}>{picked.length ? `Call ${picked.length} more` : 'Choose people'}</Text>
      </Pressable>
    </Sheet>
  );
}

const st = StyleSheet.create({
  incoming: {
    position: 'absolute', left: 12, right: 12, zIndex: 50, padding: 16, borderRadius: 16, backgroundColor: palette.surface,
    borderWidth: 1, borderColor: 'transparent', boxShadow: '0px 18px 40px -16px rgba(13, 23, 48, 0.45)',
  },
  inName: { fontFamily: font.textBold, fontSize: 16.5, color: palette.ink },
  inWhat: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 18, color: palette.inkMuted, marginTop: 2 },
  inBtn: { flex: 1, height: 50, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  inBtnText: { fontFamily: font.textBold, fontSize: 15.5, color: '#fff' },
  screen: { flex: 1, backgroundColor: NIGHT },
  shade: { position: 'absolute', left: 0, right: 0 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', paddingHorizontal: 24, paddingBottom: 12 },
  kind: { fontFamily: font.textSemi, fontSize: 13, letterSpacing: 0.4, color: 'rgba(255,255,255,0.7)' },
  titleSmall: { fontFamily: font.textBold, fontSize: 18, color: '#fff', marginTop: 4, textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 6 },
  statusSmall: { fontFamily: font.textSemi, fontSize: 14, color: 'rgba(255,255,255,0.85)', marginTop: 2, fontVariant: ['tabular-nums'] },
  face: { position: 'absolute', left: 24, right: 24, top: '24%', alignItems: 'center', gap: 14 },
  name: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: '#fff', textAlign: 'center' },
  status: { fontFamily: font.textSemi, fontSize: 16, color: 'rgba(255,255,255,0.75)', fontVariant: ['tabular-nums'] },
  pill: { position: 'absolute', alignSelf: 'center', marginHorizontal: 24, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.pill, backgroundColor: 'rgba(255,255,255,0.14)' },
  pillText: { fontFamily: font.textSemi, fontSize: 13, color: '#fff', textAlign: 'center' },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'center', gap: 10, paddingTop: 18 },
  ctl: { width: 62, height: 62, borderRadius: 31, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  ctlOff: { backgroundColor: '#fff' },
  ctlEnd: { backgroundColor: palette.danger },
  ctlText: { fontFamily: font.textSemi, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 14, borderRadius: radii.field, backgroundColor: palette.paper },
  searchInput: { flex: 1, fontFamily: font.textMedium, fontSize: 15.5, color: palette.ink, height: 46 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  personName: { flex: 1, fontFamily: font.textBold, fontSize: 15, color: palette.ink },
  box: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: palette.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: palette.blue, borderColor: palette.blue },
  hint: { fontFamily: font.textMedium, fontSize: 14, color: palette.inkMuted, paddingVertical: 10 },
  addBtn: { marginTop: 12, height: 52, borderRadius: 16, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
});
