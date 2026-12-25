import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@eschool/shared';

import { tap } from '@/components/auth/Buttons';
import { Avatar, PillButton } from '@/components/home/parts';
import { Icon, type IconName } from '@/components/Icon';
import { LiveStudio, type StudioHandle, type StudioOut } from '@/components/live/Studio';
import { Toggle, useConfirm, useToast } from '@/components/settings/kit';
import { font, palette, radii, type } from '@/constants/theme';
import { API_URL } from '@/lib/config';
import { useSession } from '@/lib/session';
import { askMedia } from '@/lib/media';
import { fgc } from '@/lib/appearance';

type Info = {
  id: number; title: string; subject: string; grade?: string; start: string; minutes: number; state: string; went_live_at?: string | null;
  max_viewers?: number; chat_locked?: boolean; teacher?: string;
};
type Viewer = { id: number; name: string; avatar_url?: string | null; role: string; hand?: boolean };
type Msg = { id: number; name: string; avatar_url?: string | null; teacher?: boolean; deleted?: boolean; at: string; text: string };
type Signal = { from: number; kind: string; payload: unknown };
type State = { info: Info; signals: Signal[]; viewers: Viewer[]; chat: Msg[]; viewers_count: number; peak?: number; total_joined?: number };
type Summary = { minutes?: number; learners?: number; peak?: number; messages?: number };

const SUBJ: Record<string, string> = { math: 'Mathematics', english: 'English', kiswahili: 'Kiswahili', csl: 'CSL' };
const clock = (s: number) => {
  const x = Math.max(0, Math.floor(s));
  const h = Math.floor(x / 3600);
  const m = Math.floor((x % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(x % 60).padStart(2, '0')}`;
};
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
const initials = (n: string) => (n || '?').split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();

/**
 * The live studio (the old /teacher-live/studio/<id>): your camera and microphone, the checks before going live, Go live,
 * the chat (send, delete, pause it), the people watching (lower a raised hand), the numbers while live, and End class.
 * The picture goes from this phone to each learner (WebRTC); the app relays the connection messages through the class,
 * as the old studio did. Once live, the camera and voice are recorded for Eschool as the old admin studio does (the
 * server asks the teacher to agree first). Screen sharing needs a computer: a phone's web view can't share its screen.
 */
export default function Studio() {
  const { api, user, freshToken } = useSession();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cid = Number(id);
  const studio = useRef<StudioHandle>(null);
  const toast = useToast();
  const { confirm, element: confirmSheet } = useConfirm();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [ended, setEnded] = useState<Summary | null>(null);
  const [checks, setChecks] = useState({ cam: '', mic: '', heard: '', net: '' });
  const [level, setLevel] = useState(0);
  const [camOn, setCamOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [peerStates, setPeerStates] = useState<Record<string, string>>({});
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [stats, setStats] = useState({ count: 0, peak: 0, joined: 0 });
  const [tab, setTab] = useState<'chat' | 'people'>('chat');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const since = useRef(0);
  const liveRef = useRef(false);
  const endedRef = useRef(false);
  const [rec, setRec] = useState<{ on: boolean; failed: number }>({ on: false, failed: 0 });
  const recDone = useRef<((v: unknown) => void) | null>(null);
  const polls = useRef(0);

  const post = useCallback((path: string, body: unknown = {}) => api.old<Record<string, unknown>>(`/api/live/${cid}/${path}`, { method: 'POST', body }), [api, cid]);
  // live classes are recorded: the server asks once for the teacher's agreement (428), as the old admin studio did
  const withConsent = useCallback(
    async (path: string): Promise<Record<string, unknown> | null> => {
      try {
        return await post(path);
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 428) throw e;
        const a = await confirm({
          title: 'Live classes are recorded',
          message: "Eschool records what you show and say in your live classes: your camera and your voice. This lets Eschool settle complaints fairly, for example when a family says a lesson wasn't taught.\n\nLearners' cameras and voices are not recorded. Only Eschool admins can watch recordings, and they are deleted after 90 days.",
          confirm: 'I understand, continue',
        });
        if (!a.ok) return null;
        await api.old('/api/recording/consent', { method: 'POST', body: {} });
        return post(path);
      }
    },
    [api, confirm, post],
  );

  // the studio page's messages: connection messages go to the learner through the class
  const onStudio = useCallback(
    (m: StudioOut) => {
      if (m.type === 'signal') void post('signal', { to: m.to, kind: m.kind, payload: m.payload }).catch(() => {});
      else if (m.type === 'checks') setChecks((c) => ({ ...c, cam: m.cam, mic: m.mic, heard: m.heard }));
      else if (m.type === 'level') setLevel(m.v);
      else if (m.type === 'peers') setPeerStates(m.states);
      else if (m.type === 'rec') setRec({ on: m.on, failed: m.failed });
      else if (m.type === 'recstopped') { recDone.current?.(null); recDone.current = null; }
    },
    [post],
  );

  const finish = useCallback((s: Summary | null) => {
    endedRef.current = true;
    liveRef.current = false;
    setLive(false);
    setEnded(s ?? {});
    studio.current?.send({ type: 'stop' });
  }, []);

  const poll = useCallback(async () => {
    let d: State;
    try {
      d = await api.old<State>(`/api/live/${cid}/state?chat=${since.current}`);
      setChecks((c) => (c.net === 'ok' ? c : { ...c, net: 'ok' }));
    } catch {
      setChecks((c) => ({ ...c, net: 'bad' }));
      return;
    }
    setInfo(d.info);
    setNow(Date.now());
    // a fresh token for the recording now and then (it uploads by itself)
    polls.current += 1;
    if (polls.current % 40 === 0) void freshToken().then((t) => t && studio.current?.send({ type: 'token', token: t }));
    for (const s of d.signals || []) {
      if (s.kind === 'ready') { if (liveRef.current) studio.current?.send({ type: 'connect', to: s.from }); }
      else if (s.kind === 'answer' || s.kind === 'ice') studio.current?.send({ type: s.kind, from: s.from, payload: s.payload });
      else if (s.kind === 'bye') studio.current?.send({ type: 'bye', from: s.from });
    }
    setViewers(d.viewers || []);
    studio.current?.send({ type: 'keep', ids: (d.viewers || []).map((v) => v.id) });
    if (d.chat?.length) {
      since.current = Math.max(since.current, ...d.chat.map((m) => m.id));
      setMsgs((old) => {
        const next = [...old];
        for (const m of d.chat) {
          const i = next.findIndex((x) => x.id === m.id);
          if (i >= 0) next[i] = m;
          else next.push(m);
        }
        return next;
      });
    }
    setStats({ count: d.viewers_count || 0, peak: d.peak || 0, joined: d.total_joined || 0 });
    if (d.info.state === 'ended' && !endedRef.current) finish(null);
  }, [api, cid, finish, freshToken]);

  // join, the connection servers, the camera and microphone, then poll every 1.5 s (as the old studio)
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let alive = true;
    const page = studio;
    (async () => {
      await askMedia(true);
      const ice = await api.old<{ iceServers?: unknown[] }>('/api/calls/config').then((c) => c.iceServers ?? []).catch(() => []);
      let first: Info;
      try {
        const j = await withConsent('join');
        if (!j) { if (alive) router.back(); return; }
        first = j.info as Info;
      } catch (e) {
        if (alive) setError(e instanceof ApiError ? e.message : 'Couldn’t open the studio. Check your connection and try again.');
        return;
      }
      if (!alive) return;
      setInfo(first);
      setChecks((c) => ({ ...c, net: 'ok' }));
      if (first.state === 'ended') { finish(null); return; }
      const token = (await freshToken()) ?? '';
      studio.current?.send({ type: 'config', iceServers: ice, name: first.teacher || `${user?.firstname ?? ''} ${user?.lastname ?? ''}`, api: API_URL, cid, token });
      if (first.state === 'live') {
        studio.current?.send({ type: 'record' });
        // back to a class that's still live: carry on, learners reconnect on their own
        liveRef.current = true;
        setLive(true);
        toast.show('You’re still live. Learners reconnect to you on their own.');
      }
      void poll();
      timer = setInterval(() => void poll(), 1500);
    })();
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
      page.current?.send({ type: 'stop' });
    };
    // once, when the studio opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cid]);

  const pushSettings = (cam: boolean, mic: boolean) => {
    if (liveRef.current) void post('settings', { cam, mic, screen: false }).catch(() => {});
  };
  const goLive = async () => {
    setBusy(true);
    try {
      const d = await withConsent('start');
      if (!d) return;
      setInfo(d.info as Info);
      studio.current?.send({ type: 'record' });
      liveRef.current = true;
      setLive(true);
      pushSettings(camOn, micOn);
      tap('success');
      toast.show('You’re live. Learners watching from Live Classes can see and hear you now.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(false);
    }
  };
  const end = async () => {
    const a = await confirm({ title: 'End the class?', message: 'Learners see that the class has finished, and the studio closes.', confirm: 'End class', danger: true });
    if (!a.ok) return;
    setBusy(true);
    try {
      // the last piece of the recording goes before the class closes
      await new Promise((res) => {
        recDone.current = res;
        studio.current?.send({ type: 'recstop', id: Date.now() });
        setTimeout(res, 12000);
      });
      const d = await post('end');
      finish((d.summary as Summary) ?? null);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      await post('chat', { text: t });
      void poll();
    } catch (e) {
      setText(t);
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const removeMsg = async (m: Msg) => {
    try {
      await api.old(`/api/live/${cid}/chat/${m.id}`, { method: 'DELETE' });
      setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, deleted: true } : y)));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const lowerHand = async (v: Viewer) => {
    try {
      await post('hand', { user_id: v.id, up: false });
      void poll();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };
  const lockChat = async (on: boolean) => {
    try {
      await post('settings', { chat_locked: on });
      setInfo((i) => (i ? { ...i, chat_locked: on } : i));
      toast.show(on ? 'Chat paused: only you can send messages.' : 'Chat is open again.');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Please try again.', true);
    }
  };

  const hands = viewers.filter((v) => v.hand).length;
  const connected = Object.values(peerStates).filter((s) => s === 'connected').length;
  const canGo = checks.net === 'ok' && (checks.cam === 'ok' || checks.mic === 'ok') && !ended;
  const liveFor = live && info?.went_live_at && now ? clock((now - Date.parse(info.went_live_at)) / 1000) : null;

  if (error) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 60, paddingHorizontal: 24, gap: 14 }]}>
        <StatusBar style="light" />
        <Text style={styles.errText}>{error}</Text>
        <PillButton label="Back to live classes" onPress={() => router.back()} />
      </View>
    );
  }

  if (ended) {
    const s = ended;
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 40, paddingHorizontal: 24 }]}>
        <StatusBar style="light" />
        <View style={styles.doneIcon}><Icon name="flag" size={28} color="#fff" /></View>
        <Text style={styles.doneTitle} accessibilityRole="header">Class ended</Text>
        <Text style={styles.doneText}>Learners see that the class has finished.</Text>
        <View style={styles.doneStats} testID="studio-summary">
          {([[s.minutes, 'minutes live'], [s.learners, 'learners joined'], [s.peak, 'most at once'], [s.messages, 'chat messages']] as const).map(([v, l]) => (
            <View key={l} style={styles.doneStat}><Text style={styles.doneNum}>{v ?? '–'}</Text><Text style={styles.doneLabel}>{l}</Text></View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 24 }}>
          <PillButton label="Back to live classes" onPress={() => router.back()} />
          <PillButton label="Dashboard" tone="quiet" onPress={() => router.navigate('/')} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      {/* the picture, with the class and LIVE on top */}
      <View style={[styles.stage, { paddingTop: insets.top }]}>
        <LiveStudio ref={studio} onMessage={onStudio} />
        <View style={[styles.top, { top: insets.top + 8 }]}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Leave the studio" hitSlop={8} style={styles.round}>
            <Icon name="chevronLeft" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>{info?.title ?? 'Opening the studio…'}</Text>
            {info ? (
              <Text style={styles.sub} numberOfLines={1}>
                {[SUBJ[info.subject] || info.subject, info.grade, `${new Date(info.start).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' })} ${timeOf(info.start)}`, `${info.minutes} min planned`].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
          </View>
          {rec.on ? (
            <View style={styles.rec} accessibilityLabel={rec.failed ? 'Recording, some pieces failed to send' : 'Recording'}>
              <View style={styles.recDot} />
              <Text style={styles.badgeText}>REC</Text>
            </View>
          ) : null}
          <View style={[styles.badge, live && styles.badgeLive]} testID="live-badge">
            {live ? <View style={styles.dot} /> : null}
            <Text style={styles.badgeText}>{live ? `LIVE${liveFor ? ` ${liveFor}` : ''}` : 'NOT LIVE'}</Text>
          </View>
        </View>
        <View style={styles.controls}>
          <Ctl icon={micOn ? 'megaphone' : 'xCircle'} label={micOn ? 'Mic on' : 'Muted'} off={!micOn} onPress={() => { const v = !micOn; setMicOn(v); studio.current?.send({ type: 'mic', on: v }); pushSettings(camOn, v); }} />
          <Ctl icon="video" label={camOn ? 'Camera on' : 'Camera off'} off={!camOn} onPress={() => { const v = !camOn; setCamOn(v); studio.current?.send({ type: 'cam', on: v }); pushSettings(v, micOn); }} />
          <Ctl icon="refresh" label="Flip" onPress={() => studio.current?.send({ type: 'flip' })} />
          <View style={styles.watching}><Icon name="users" size={15} color="#fff" /><Text style={styles.watchingText} testID="watching">{stats.count}</Text></View>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        {!info ? <ActivityIndicator color="#fff" /> : null}
        {!live ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Before you go live</Text>
            <Check s={checks.cam} ok="Camera works" bad="No camera: learners only hear you" wait="Checking the camera…" />
            <Check s={checks.mic} ok="Microphone works" bad="No microphone: learners won’t hear you" wait="Checking the microphone…" />
            <Check s={checks.heard} ok="We can hear you (the green bar moves)" bad="" wait="Say something to test your microphone" />
            <View style={styles.meter}><View style={[styles.meterFill, { width: `${micOn ? level : 0}%` }]} /></View>
            <Check s={checks.net} ok="Connected to eSchool" bad="Can’t reach eSchool: check your internet" wait="Checking the connection…" />
            {info && now && Date.parse(info.start) - now > 15 * 60000 ? (
              <Text style={styles.cardText}>This class is planned for {new Date(info.start).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' })}. You can still go live early; learners will be told.</Text>
            ) : null}
            <Pressable testID="go-live" onPress={() => void goLive()} disabled={!canGo || busy} accessibilityRole="button" accessibilityState={{ disabled: !canGo || busy }}
              style={({ pressed }) => [styles.goBtn, (!canGo || busy) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
              <View style={styles.goDot} />
              <Text style={styles.goText}>{busy ? 'Starting…' : 'Go live'}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>This class</Text>
            <View style={styles.statRow}>
              {([[stats.count, 'watching now'], [connected, 'with a good connection'], [stats.peak, 'most at once'], [stats.joined, 'joined so far']] as const).map(([v, l]) => (
                <View key={l} style={styles.stat}><Text style={styles.statNum}>{v}</Text><Text style={styles.statLabel}>{l}</Text></View>
              ))}
            </View>
            <Pressable testID="end-class" onPress={() => void end()} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.endBtn, pressed && { opacity: 0.85 }]}>
              <Icon name="xCircle" size={18} color="#fff" />
              <Text style={styles.goText}>End class</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.tabs}>
          {(['chat', 'people'] as const).map((t) => (
            <Pressable key={t} testID={`studio-${t}`} onPress={() => { tap('select'); setTab(t); }} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={[styles.tab, tab === t && styles.tabOn]}>
              <Text style={[styles.tabText, tab === t && { color: palette.ink }]}>{t === 'chat' ? 'Chat' : 'People'}</Text>
              {t === 'people' && hands ? (
                <View style={styles.handCount} accessibilityLabel={`${hands} hand${hands === 1 ? '' : 's'} up`}>
                  <Icon name="hands" size={12} color="#B7791F" /><Text style={styles.handCountText}>{hands}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>

        {tab === 'chat' ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardText}>Pause the chat (only you can send)</Text>
              <Toggle value={!!info?.chat_locked} onChange={(on) => void lockChat(on)} label="Pause the chat" />
            </View>
            {msgs.length ? msgs.map((m) => (
              <View key={m.id} style={[styles.msg, m.deleted && { opacity: 0.5 }]} testID="studio-msg">
                <Avatar url={m.avatar_url} initials={initials(m.name)} id={m.id} size={32} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.msgName}>{m.name}{m.teacher ? '  · Teacher' : ''}  <Text style={styles.msgTime}>{timeOf(m.at)}</Text></Text>
                  <Text style={styles.msgText}>{m.deleted ? 'Message deleted' : m.text}</Text>
                </View>
                {!m.deleted ? (
                  <Pressable onPress={() => void removeMsg(m)} accessibilityRole="button" accessibilityLabel={`Delete the message from ${m.name}`} hitSlop={8}>
                    <Icon name="trash" size={16} color="rgba(255,255,255,0.5)" />
                  </Pressable>
                ) : null}
              </View>
            )) : <Text style={styles.cardText}>No messages yet. Learners’ questions appear here.</Text>}
            <View style={styles.chatRow}>
              <TextInput value={text} onChangeText={setText} onSubmitEditing={() => void send()} placeholder="Write to the class…" placeholderTextColor="rgba(255,255,255,0.4)"
                maxLength={500} style={styles.chatIn} accessibilityLabel="Message to the class" returnKeyType="send" />
              <Pressable testID="studio-send" onPress={() => void send()} accessibilityRole="button" accessibilityLabel="Send" style={styles.sendBtn}>
                <Icon name="arrowRight" size={18} color="#fff" />
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            {viewers.length ? viewers.map((v) => {
              const st = peerStates[String(v.id)];
              return (
                <View key={v.id} style={styles.person} testID="studio-person">
                  <Avatar url={v.avatar_url} initials={initials(v.name)} id={v.id} size={36} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {v.hand ? <Icon name="hands" size={13} color="#F5B942" /> : null}
                      <Text style={styles.msgName} numberOfLines={1}>{v.name}</Text>
                    </View>
                    <Text style={styles.msgTime}>
                      {v.role === 'student' ? 'Learner' : v.role === 'parent' ? 'Parent' : 'Teacher'}
                      {live ? (st === 'connected' ? ' · Watching' : st ? ' · Connecting' : ' · Waiting') : ''}
                    </Text>
                  </View>
                  {v.hand ? <PillButton label="Lower hand" tone="soft" onPress={() => void lowerHand(v)} /> : null}
                </View>
              );
            }) : <Text style={styles.cardText}>{live ? 'Nobody is watching yet. Learners can join from Live Classes.' : 'Learners who open the class before you go live wait here.'}</Text>}
          </View>
        )}
      </ScrollView>
      {confirmSheet}
      {toast.element}
    </KeyboardAvoidingView>
  );
}

function Ctl({ icon, label, off, onPress }: { icon: IconName; label: string; off?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap('light'); onPress(); }} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.ctl, off && styles.ctlOff, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} size={18} color="#fff" />
      <Text style={styles.ctlText}>{label}</Text>
    </Pressable>
  );
}

function Check({ s, ok, bad, wait }: { s: string; ok: string; bad: string; wait: string }) {
  const color = s === 'ok' ? '#34D399' : s === 'bad' ? '#F87171' : 'rgba(255,255,255,0.45)';
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Icon name={s === 'bad' ? 'xCircle' : 'checkCircle'} size={17} color={color} />
      <Text style={[styles.cardText, s === 'ok' && { color: fgc('#fff') }]}>{s === 'ok' ? ok : s === 'bad' && bad ? bad : wait}</Text>
    </View>
  );
}

const DARK = '#0F1626';
const styles = StyleSheet.create({
  handCount: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#FFF4DB' },
  handCountText: { fontFamily: font.textBold, fontSize: 12, color: '#8A5A00' },
  screen: { flex: 1, backgroundColor: DARK },
  errText: { fontFamily: font.textSemi, fontSize: 16, lineHeight: 23, color: '#fff' },
  stage: { height: 380, backgroundColor: '#000' },
  top: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.textBold, fontSize: 15, color: '#fff' },
  sub: { fontFamily: font.textMedium, fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.5)' },
  badgeLive: { backgroundColor: '#E11D48' },
  rec: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)' },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#F87171' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  badgeText: { fontFamily: font.textHeavy, fontSize: 11.5, letterSpacing: 0.6, color: '#fff' },
  controls: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', gap: 8, alignItems: 'center' },
  ctl: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: 'rgba(255,255,255,0.18)' },
  ctlOff: { backgroundColor: '#D9534A' },
  ctlText: { fontFamily: font.textBold, fontSize: 12.5, color: '#fff' },
  watching: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.5)' },
  watchingText: { fontFamily: font.textHeavy, fontSize: 13, color: '#fff' },
  card: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, padding: 14, gap: 10 },
  cardTitle: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  cardText: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: 'rgba(255,255,255,0.7)', flexShrink: 1 },
  meter: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginLeft: 25 },
  meterFill: { height: '100%', backgroundColor: '#34D399' },
  goBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 52, borderRadius: radii.button, backgroundColor: '#E11D48', marginTop: 4 },
  goDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
  goText: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  endBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radii.button, backgroundColor: 'rgba(255,255,255,0.14)' },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { width: '47%', flexGrow: 1, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.06)' },
  statNum: { fontFamily: font.textHeavy, fontSize: 20, color: '#fff' },
  statLabel: { fontFamily: font.textSemi, fontSize: 12, color: 'rgba(255,255,255,0.65)' },
  tabs: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: radii.pill, backgroundColor: 'rgba(255,255,255,0.08)' },
  tab: { flex: 1, height: 38, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  tabOn: { backgroundColor: '#fff' },
  tabText: { fontFamily: font.textBold, fontSize: 14, color: 'rgba(255,255,255,0.75)' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  msg: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  msgName: { fontFamily: font.textBold, fontSize: 13.5, color: '#fff' },
  msgTime: { fontFamily: font.textMedium, fontSize: 12, color: 'rgba(255,255,255,0.55)' },
  msgText: { ...type.body, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.9)' },
  chatRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  chatIn: { flex: 1, height: 44, borderRadius: 14, paddingHorizontal: 14, backgroundColor: 'rgba(255,255,255,0.1)', fontFamily: font.textMedium, fontSize: 15, color: '#fff' },
  sendBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  doneIcon: { width: 64, height: 64, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontFamily: font.display, fontSize: 28, color: '#fff', marginTop: 16 },
  doneText: { fontFamily: font.textMedium, fontSize: 15, color: 'rgba(255,255,255,0.7)', marginTop: 4 },
  doneStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  doneStat: { width: '47%', flexGrow: 1, padding: 14, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)' },
  doneNum: { fontFamily: font.textHeavy, fontSize: 24, color: '#fff' },
  doneLabel: { fontFamily: font.textSemi, fontSize: 13, color: 'rgba(255,255,255,0.65)' },
});
