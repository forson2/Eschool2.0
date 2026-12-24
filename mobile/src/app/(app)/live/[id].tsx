import { ApiError } from '@eschool/shared';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Checkbox, tap } from '@/components/auth/Buttons';
import { Icon, type IconName } from '@/components/Icon';
import { LivePlayer, type PlayerHandle, type PlayerOut } from '@/components/live/Player';
import { font, motion, palette, radii, type } from '@/constants/theme';
import { durationText, subjectOf, timeOf } from '@/lib/live';
import { absolute } from '@/lib/resources';
import { useSession } from '@/lib/session';

type Info = {
  id: number; title: string; subject: string; grade: string; description: string; topics: string[]; start: string | null; minutes: number;
  state: 'scheduled' | 'live' | 'ended'; went_live_at: string | null; ended_at: string | null; teacher_id: number; teacher: string;
  teacher_avatar: string | null; media: { cam: boolean; mic: boolean; screen: boolean }; chat_locked: boolean; server_time: string;
};
type Msg = { id: number; user_id: number; name: string; avatar_url: string | null; teacher: boolean; text: string; deleted: boolean; at: string };
type StateReply = {
  info: Info; viewers_count: number; signals: { from: number; kind: string; payload: unknown }[]; chat: Msg[]; deleted_ids: number[];
  teacher_online: boolean; recording: boolean; my_hand: boolean; my_rating: { stars: number; comment: string } | null; can_rate: boolean;
};
type Problem = { kind: 'consent' | 'locked' | 'full' | 'other'; message: string; locked?: string };

const BG = '#0F1626';
const clock = (secs: number) => {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${two(m)}:${two(r)}`;
};
const initials = (n: string) => (n || '?').split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();
const whenOf = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' }).format(d) + ', ' + timeOf(d) + ' EAT';
};

/** One live class: the teacher's picture and voice, the chat, a raised hand, and rating it when it's over. */
export default function LiveClassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cid = Number(id);
  const { api, user } = useSession();
  const me = user?.id;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const player = useRef<PlayerHandle>(null);

  const [info, setInfo] = useState<Info | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [joined, setJoined] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [myHand, setMyHand] = useState(false);
  const [myRating, setMyRating] = useState<{ stars: number; comment: string } | null>(null);
  const [canRate, setCanRate] = useState(false);
  const [teacherOnline, setTeacherOnline] = useState<boolean | null>(null);
  const [viewers, setViewers] = useState(0);
  const [recording, setRecording] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pcState, setPcState] = useState({ pc: 'none', media: false, muted: true });
  const [tick, setTick] = useState(() => Date.now());
  const [skew, setSkew] = useState(0);
  const [text, setText] = useState('');
  const [sendMsg, setSendMsg] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [connectingSince, setConnectingSince] = useState(0);

  // connection bookkeeping (the old page's S.lastReady / badSince / connectingSince)
  const conn = useRef({ lastReady: 0, badSince: 0, connectingSince: 0, chatSince: 0, polling: false, pc: 'none', media: false });
  const infoRef = useRef<Info | null>(null);

  const askToConnect = useCallback(async () => {
    const c = conn.current;
    if (Date.now() - c.lastReady < 5000 || !infoRef.current) return;
    c.lastReady = Date.now();
    try {
      await api.old(`/api/live/${cid}/signal`, { method: 'POST', body: { to: infoRef.current.teacher_id, kind: 'ready' } });
    } catch {
      // asked again on the next check
    }
  }, [api, cid]);

  // join (after the recording question if needed)
  useEffect(() => {
    let alive = true;
    api
      .old<{ iceServers: unknown[]; relay: boolean }>('/api/calls/config')
      .then((c) => player.current?.send({ type: 'config', iceServers: c.iceServers, relay: c.relay }))
      .catch(() => {});
    api
      .old<{ info: Info }>(`/api/live/${cid}/join`, { method: 'POST' })
      .then((r) => {
        if (!alive) return;
        infoRef.current = r.info;
        setInfo(r.info);
        setSkew(Date.parse(r.info.server_time) - Date.now());
        setProblem(null);
        setJoined(true);
      })
      .catch((e) => {
        if (!alive) return;
        const body = (e instanceof ApiError ? e.body : null) as { consent?: boolean; locked?: string; full?: boolean } | null;
        const message = e instanceof Error ? e.message : 'Couldn’t open the class.';
        setProblem(body?.consent ? { kind: 'consent', message } : body?.locked ? { kind: 'locked', message, locked: body.locked } : body?.full ? { kind: 'full', message } : { kind: 'other', message });
      });
    return () => {
      alive = false;
    };
  }, [api, cid, attempt]);

  // leave when the screen closes
  useEffect(
    () => () => {
      player.current?.send({ type: 'close' });
      void api.old(`/api/live/${cid}/leave`, { method: 'POST' }).catch(() => {});
    },
    [api, cid],
  );

  // check the class every 1.5 s, one request at a time
  useEffect(() => {
    if (!joined) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const once = async () => {
      const c = conn.current;
      if (c.polling) return;
      c.polling = true;
      try {
        const d = await api.old<StateReply>(`/api/live/${cid}/state?chat=${c.chatSince}`);
        if (stop) return;
        setOffline(false);
        infoRef.current = d.info;
        setInfo(d.info);
        setSkew(Date.parse(d.info.server_time) - Date.now());
        setMyHand(d.my_hand);
        setMyRating((old) => old ?? d.my_rating);
        setCanRate(d.can_rate);
        setTeacherOnline(d.teacher_online);
        setViewers(d.viewers_count);
        setRecording(d.recording && d.info.state === 'live');
        for (const s of d.signals) {
          if (s.kind === 'offer') {
            // a connection is being set up now (the old page's S.pc), so the checks below don't start another
            c.pc = 'new';
            c.badSince = 0;
            player.current?.send({ type: 'offer', payload: s.payload });
          } else if (s.kind === 'ice') player.current?.send({ type: 'ice', payload: s.payload });
        }
        if (d.info.state === 'live' && d.teacher_online) {
          if (c.pc === 'none' || (c.badSince && Date.now() - c.badSince > 6000)) {
            player.current?.send({ type: 'close' });
            c.badSince = 0;
            c.pc = 'none';
            void askToConnect();
          } else if (!c.media && Date.now() - c.lastReady > 8000) void askToConnect();
        } else if (c.pc !== 'none' && d.info.state !== 'live') {
          player.current?.send({ type: 'close' });
        }
        // how long we've been trying to connect (for the "Still connecting… Retry" message)
        const good = c.pc === 'connected' && c.media;
        if (d.info.state === 'live' && d.teacher_online && !good) c.connectingSince = c.connectingSince || Date.now();
        else c.connectingSince = 0;
        setConnectingSince(c.connectingSince);
        if (d.chat.length || d.deleted_ids.length) {
          setMsgs((old) => {
            const next = [...old];
            for (const m of d.chat) {
              const i = next.findIndex((x) => x.id === m.id);
              if (i >= 0) next[i] = m;
              else next.push(m);
            }
            for (const did of d.deleted_ids) {
              const m = next.find((x) => x.id === did);
              if (m && !m.deleted) Object.assign(m, { deleted: true, text: '' });
            }
            return next;
          });
          if (d.chat.length) c.chatSince = Math.max(c.chatSince, ...d.chat.map((m) => m.id));
        }
      } catch (e) {
        if (stop) return;
        const body = (e instanceof ApiError ? e.body : null) as { locked?: string } | null;
        if (body?.locked) {
          player.current?.send({ type: 'close' });
          setJoined(false);
          setProblem({ kind: 'locked', message: e instanceof Error ? e.message : '', locked: body.locked });
          stop = true;
          return;
        }
        setOffline(true);
      } finally {
        c.polling = false;
      }
    };
    const loop = () => {
      void once().finally(() => {
        if (!stop) timer = setTimeout(loop, 1500);
      });
    };
    loop();
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(t);
    };
  }, [api, cid, joined, askToConnect]);

  // what the player says: answers and connection candidates go to the teacher
  const onPlayer = useCallback(
    (m: PlayerOut) => {
      const c = conn.current;
      if (m.type === 'status') {
        c.pc = m.pc;
        c.media = m.media;
        if (['failed', 'disconnected', 'closed'].includes(m.pc)) c.badSince = c.badSince || Date.now();
        else c.badSince = 0;
        setPcState({ pc: m.pc, media: m.media, muted: m.muted });
        return;
      }
      const to = infoRef.current?.teacher_id;
      if (to) void api.old(`/api/live/${cid}/signal`, { method: 'POST', body: { to, kind: m.type, payload: m.payload } }).catch(() => {});
    },
    [api, cid],
  );

  const retry = () => {
    const c = conn.current;
    player.current?.send({ type: 'close' });
    c.badSince = 0;
    c.lastReady = 0;
    c.pc = 'none';
    c.connectingSince = Date.now();
    setConnectingSince(c.connectingSince);
    void askToConnect();
  };

  const agreeAndJoin = async () => {
    setBusy('consent');
    try {
      await api.old('/api/recording/consent', { method: 'POST' });
      setAttempt((n) => n + 1);
    } catch (e) {
      setProblem({ kind: 'consent', message: e instanceof Error ? e.message : 'Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const hand = async () => {
    setBusy('hand');
    try {
      await api.old(`/api/live/${cid}/hand`, { method: 'POST', body: { up: !myHand } });
      setMyHand(!myHand);
      tap('select');
    } catch (e) {
      setSendMsg(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setSendMsg('');
    setText('');
    try {
      await api.old(`/api/live/${cid}/chat`, { method: 'POST', body: { text: t } });
    } catch (e) {
      setSendMsg(e instanceof Error ? e.message : 'Please try again.');
      setText(t);
    }
  };

  // ---------------------------------------------------------------- what the player area shows
  const now = tick + skew;
  const st = info?.state;
  const start = info?.start ? Date.parse(info.start) : 0;
  const end = start + (info?.minutes ?? 60) * 60000;
  const ok = pcState.pc === 'connected' && pcState.media;
  const ended = st === 'ended' || (!!info && now > end + 30 * 60000);
  let overlay: React.ReactNode = null;
  if (problem) overlay = <ProblemCard p={problem} busy={busy === 'consent'} agree={agree} setAgree={setAgree} onAgree={agreeAndJoin} />;
  else if (!info) overlay = <Spinner title="Opening the class…" />;
  else if (st === 'live') {
    if (teacherOnline === false) overlay = <TeacherCard info={info} title="The teacher’s connection dropped" text="Stay here: the class comes back on its own when they reconnect." />;
    else if (!ok && connectingSince && tick - connectingSince > 20000)
      overlay = <Spinner title="Still connecting…" text="Your connection may be slow. You can try again." action="Retry" onAction={retry} />;
    else if (!ok) overlay = <Spinner title="Connecting to the class…" text="This usually takes a few seconds." />;
    else if (!info.media.cam && !info.media.screen)
      overlay = <TeacherCard info={info} title={info.teacher} text={info.media.mic ? 'The camera is off. You can still hear the teacher.' : 'Camera and microphone are off right now.'} />;
  } else if (ended) {
    overlay = <EndedCard info={info} />;
  } else if (start - now > 0) {
    overlay = (
      <View style={styles.center}>
        <Avatar url={info.teacher_avatar} name={info.teacher} />
        <Text style={styles.ovText}>Starts in</Text>
        <Text style={styles.countdown} testID="live-countdown">{clock((start - now) / 1000)}</Text>
        <Text style={styles.ovText}>{whenOf(info.start)}. Stay on this page: the class starts here on its own.</Text>
      </View>
    );
  } else overlay = <TeacherCard info={info} title="Waiting for the teacher to start" text="The class begins here on its own as soon as they go live. No need to reload." />;

  const badge = !info ? '…' : st === 'live' ? 'LIVE' : ended ? 'ENDED' : now >= start ? 'STARTING SOON' : 'NOT STARTED';
  const canChat = st === 'live' && !info?.chat_locked;
  // a message (the recording note, a locked class) needs more room than the 16:9 picture
  const playerHeight = Math.max(Math.round((Math.min(width, 900) * 9) / 16), problem ? 440 : 0);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() => {
            tap('light');
            router.back();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Leave class"
          style={({ pressed }) => [styles.back, pressed && { backgroundColor: 'rgba(255,255,255,0.16)' }]}
        >
          <Icon name="chevronLeft" size={22} color="#fff" stroke={2.2} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.topTitle} numberOfLines={1}>{info?.title ?? 'Live class'}</Text>
          <Text style={styles.topSub} numberOfLines={1}>{info ? [info.teacher, subjectOf(info.subject).label, info.grade].filter(Boolean).join(' · ') : 'Loading…'}</Text>
        </View>
        <View style={[styles.badge, st === 'live' && { backgroundColor: '#D9483F' }]} testID="live-badge">
          {st === 'live' ? <View style={styles.badgeDot} /> : null}
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.player, { height: playerHeight }]} testID="live-player">
          <LivePlayer ref={player} onMessage={onPlayer} />
          {overlay ? <View style={[StyleSheet.absoluteFill, styles.overlay]}>{overlay}</View> : null}
          <View style={styles.chips} pointerEvents="none">
            {st === 'live' ? <OverChip icon="video" text={`${viewers} watching`} /> : null}
            {recording ? <OverChip dot text="REC" /> : null}
            {st === 'live' && ok ? <OverChip icon={info?.media.screen ? 'laptop' : 'video'} text={info?.media.screen ? 'Screen' : !info?.media.mic ? 'Teacher muted' : 'Camera'} /> : null}
          </View>
          {st === 'live' && ok ? (
            <Pressable
              onPress={() => player.current?.send({ type: 'sound', on: pcState.muted })}
              accessibilityRole="button"
              accessibilityLabel={pcState.muted ? 'Turn sound on' : 'Mute'}
              style={styles.sound}
            >
              <Text style={styles.soundText}>{pcState.muted ? 'Tap for sound' : 'Sound on'}</Text>
            </Pressable>
          ) : null}
          {st === 'live' && info?.went_live_at ? <Text style={styles.elapsed}>Live for {clock((now - Date.parse(info.went_live_at)) / 1000)}</Text> : null}
        </View>
        {offline ? (
          <View style={styles.note}>
            <Icon name="alert" size={16} color={palette.danger} />
            <Text style={[type.small, { color: palette.danger, flex: 1 }]}>Reconnecting… check your internet.</Text>
          </View>
        ) : null}

        {info && ended && canRate ? <Rate cid={cid} mine={myRating} onRated={setMyRating} /> : null}

        {info ? (
          <View style={styles.body}>
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Icon name="hands" size={18} color={palette.amber} />
                <Text style={styles.h3}>Have a question?</Text>
              </View>
              <Text style={styles.muted}>Raise your hand and the teacher sees it at the top of their list. You can also ask in the chat.</Text>
              <Pressable
                onPress={hand}
                disabled={st !== 'live' || busy === 'hand'}
                accessibilityRole="button"
                accessibilityState={{ selected: myHand, disabled: st !== 'live' }}
                style={({ pressed }) => [styles.handBtn, myHand && { backgroundColor: palette.butter, borderColor: 'transparent' }, st !== 'live' && { opacity: 0.5 }, pressed && { transform: [{ scale: motion.pressScale }] }]}
              >
                <Icon name="hands" size={17} color={myHand ? '#9A6A10' : palette.ink} />
                <Text style={[styles.handText, myHand && { color: '#9A6A10' }]}>{myHand ? 'Lower hand' : 'Raise hand'}</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Icon name="message" size={18} color={palette.blue} />
                <Text style={styles.h3}>Class chat</Text>
                {st === 'live' ? <Text style={styles.chatState}>{info.chat_locked ? 'paused' : 'open'}</Text> : null}
              </View>
              <View style={styles.chat} testID="live-chat">
                {!msgs.length ? (
                  <Text style={[styles.muted, { textAlign: 'center', paddingVertical: 14 }]}>No messages yet. Be kind and stay on topic: the teacher can remove messages.</Text>
                ) : (
                  msgs.map((m) => (
                    <View key={m.id} style={[styles.msg, m.user_id === me && styles.msgMine, m.teacher && styles.msgTeacher]}>
                      <Avatar url={m.avatar_url} name={m.name} size={30} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={styles.msgName}>{m.user_id === me ? 'You' : m.name}</Text>
                          {m.teacher ? <Text style={styles.teacherTag}>Teacher</Text> : null}
                          <Text style={styles.msgTime}>{m.at ? timeOf(new Date(m.at)) : ''}</Text>
                        </View>
                        <Text style={[styles.msgText, m.deleted && { fontStyle: 'italic', color: palette.inkMuted }]}>{m.deleted ? 'Removed by the teacher' : m.text}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
              <View style={styles.send}>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  editable={canChat}
                  maxLength={400}
                  placeholder={st !== 'live' ? 'Chat opens when the class is live' : info.chat_locked ? 'The teacher paused the chat' : 'Ask or say something…'}
                  placeholderTextColor={palette.inkFaint}
                  style={styles.sendInput}
                  onSubmitEditing={send}
                  returnKeyType="send"
                  accessibilityLabel="Chat message"
                />
                <Pressable onPress={send} disabled={!canChat || !text.trim()} accessibilityRole="button" accessibilityLabel="Send" style={[styles.sendBtn, (!canChat || !text.trim()) && { opacity: 0.45 }]}>
                  <Icon name="arrowRight" size={18} color="#fff" stroke={2.2} />
                </Pressable>
              </View>
              {sendMsg ? <Text style={[type.small, { color: palette.danger }]}>{sendMsg}</Text> : null}
            </View>

            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Icon name="bulb" size={18} color={palette.blue} />
                <Text style={styles.h3}>About this class</Text>
              </View>
              {info.description ? <Text style={styles.bodyText}>{info.description}</Text> : null}
              <Text style={styles.muted}>{whenOf(info.start)} · {durationText(info.minutes || 60)}</Text>
              {info.topics?.length ? (
                <View style={{ gap: 6, marginTop: 4 }}>
                  <Text style={[styles.h3, { fontSize: 14 }]}>What you’ll cover</Text>
                  {info.topics.map((t, i) => (
                    <Text key={i} style={styles.bodyText}>{i + 1}. {t}</Text>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Avatar({ url, name, size = 64 }: { url: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = absolute(url);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {src && !broken ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(true)} />
      ) : (
        <Text style={[styles.avatarText, { fontSize: size * 0.36 }]}>{initials(name)}</Text>
      )}
    </View>
  );
}

function Spinner({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color="#8FB0FF" size="large" />
      <Text style={styles.ovTitle}>{title}</Text>
      {text ? <Text style={styles.ovText}>{text}</Text> : null}
      {action && onAction ? <OvButton title={action} icon="refresh" onPress={onAction} /> : null}
    </View>
  );
}

function TeacherCard({ info, title, text }: { info: Info; title: string; text: string }) {
  return (
    <View style={styles.center}>
      <Avatar url={info.teacher_avatar} name={info.teacher} />
      <Text style={styles.ovTitle}>{title}</Text>
      <Text style={styles.ovText}>{text}</Text>
    </View>
  );
}

function EndedCard({ info }: { info: Info }) {
  return (
    <View style={styles.center}>
      <Icon name="flag" size={30} color="#fff" />
      <Text style={styles.ovTitle}>This class has ended</Text>
      <Text style={styles.ovText}>{info.ended_at ? `It finished at ${timeOf(new Date(info.ended_at))} EAT.` : 'It is over.'}</Text>
    </View>
  );
}

function OvButton({ title, icon, onPress, disabled, busy }: { title: string; icon: IconName; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={({ pressed }) => [styles.ovBtn, (disabled || busy) && { opacity: 0.5 }, pressed && { transform: [{ scale: motion.pressScale }] }]}
    >
      {busy ? <ActivityIndicator color={BG} size="small" /> : <Icon name={icon} size={16} color={BG} stroke={2.2} />}
      <Text style={styles.ovBtnText}>{title}</Text>
    </Pressable>
  );
}

function ProblemCard({ p, busy, agree, setAgree, onAgree }: { p: Problem; busy: boolean; agree: boolean; setAgree: (v: boolean) => void; onAgree: () => void }) {
  if (p.kind === 'consent')
    return (
      <ScrollView contentContainerStyle={[styles.center, { paddingVertical: 14 }]}>
        <View style={styles.recDot} />
        <Text style={styles.ovTitle}>This live class is recorded</Text>
        <Text style={styles.ovText}>
          Eschool records what the teacher shows and says, so problems with a class can be checked fairly. Your camera and voice are not recorded. Only Eschool admins can watch recordings, and they are deleted after 90 days.
        </Text>
        <View style={styles.consent}>
          <Checkbox checked={agree} onChange={setAgree} label="I understand this class is recorded" />
        </View>
        <OvButton title="Join the class" icon="arrowRight" onPress={onAgree} disabled={!agree} busy={busy} />
      </ScrollView>
    );
  const head = p.kind === 'full' ? 'This class is full' : p.locked === 'plan' ? 'Live classes are in Basic and Pro' : p.locked === 'removed' ? 'You were removed from this class' : p.locked ? 'This class is only for invited learners' : 'Couldn’t open the class';
  return (
    <View style={styles.center}>
      <Icon name={p.locked ? 'lock' : 'alert'} size={28} color="#fff" />
      <Text style={styles.ovTitle}>{head}</Text>
      <Text style={styles.ovText}>{p.message}</Text>
      {p.locked === 'plan' ? <OvButton title="See plans" icon="crown" onPress={() => router.push('/plans')} /> : null}
    </View>
  );
}

function OverChip({ text, icon, dot }: { text: string; icon?: IconName; dot?: boolean }) {
  return (
    <View style={styles.ovChip}>
      {dot ? <View style={styles.badgeDot} /> : icon ? <Icon name={icon} size={12} color="#fff" stroke={2.2} /> : null}
      <Text style={styles.ovChipText}>{text}</Text>
    </View>
  );
}

function Rate({ cid, mine, onRated }: { cid: number; mine: { stars: number; comment: string } | null; onRated: (r: { stars: number; comment: string }) => void }) {
  const { api } = useSession();
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [comment, setComment] = useState(mine?.comment ?? '');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!stars) {
      setMsg('Pick a rating first.');
      return;
    }
    setBusy(true);
    try {
      await api.old(`/api/live/${cid}/rate`, { method: 'POST', body: { stars, comment: comment.trim() } });
      onRated({ stars, comment: comment.trim() });
      setMsg(`Thank you! You rated this class ${stars * 2}/10.`);
      tap('success');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[styles.card, { marginHorizontal: 20, marginTop: 16 }]} testID="live-rate">
      <Text style={styles.h3}>{mine ? `Your rating: ${mine.stars * 2}/10. You can change it.` : 'How was this class?'}</Text>
      {!mine ? <Text style={styles.muted}>Your rating helps Eschool rate teachers.</Text> : null}
      <View style={styles.stars} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => {
              tap('select');
              setStars(n);
              setMsg(`${n * 2}/10`);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: n === stars }}
            accessibilityLabel={`${n * 2} out of 10`}
            hitSlop={4}
          >
            <Icon name="star" size={32} color={n <= stars ? palette.amber : palette.inkFaint} stroke={n <= stars ? 2.4 : 1.6} />
          </Pressable>
        ))}
      </View>
      <TextInput
        value={comment}
        onChangeText={setComment}
        maxLength={400}
        placeholder="Anything to add? (optional)"
        placeholderTextColor={palette.inkFaint}
        style={styles.rateInput}
        accessibilityLabel="Comment (optional)"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={send} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.rateBtn, pressed && { opacity: 0.85 }]}>
          {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.rateBtnText}>{mine ? 'Update rating' : 'Send rating'}</Text>}
        </Pressable>
        <Text style={[type.small, { flex: 1 }]} accessibilityLiveRegion="polite">{msg}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { backgroundColor: BG, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 10 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontFamily: font.textBold, fontSize: 16, color: '#fff' },
  topSub: { fontFamily: font.textMedium, fontSize: 12.5, color: '#AEB7CC' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'rgba(255,255,255,0.14)' },
  badgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  badgeText: { fontFamily: font.textHeavy, fontSize: 11, letterSpacing: 0.6, color: '#fff' },
  player: { backgroundColor: BG, overflow: 'hidden' },
  overlay: { backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24, flexGrow: 1 },
  ovTitle: { fontFamily: font.textBold, fontSize: 16.5, color: '#fff', textAlign: 'center', marginTop: 4 },
  ovText: { fontFamily: font.textMedium, fontSize: 13.5, lineHeight: 19, color: '#AEB7CC', textAlign: 'center', maxWidth: 360 },
  countdown: { fontFamily: font.display, fontSize: 38, color: '#fff', letterSpacing: 1 },
  ovBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 42, paddingHorizontal: 18, borderRadius: radii.pill, backgroundColor: '#fff', marginTop: 8 },
  ovBtnText: { fontFamily: font.textBold, fontSize: 14, color: BG },
  recDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 4, borderColor: '#F0726A', backgroundColor: '#D9483F' },
  consent: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 },
  chips: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', gap: 6 },
  ovChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(15,22,38,0.65)', borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 4 },
  ovChipText: { fontFamily: font.textBold, fontSize: 11.5, color: '#fff' },
  sound: { position: 'absolute', bottom: 10, right: 10, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 6 },
  soundText: { fontFamily: font.textBold, fontSize: 12.5, color: BG },
  elapsed: { position: 'absolute', bottom: 12, left: 12, fontFamily: font.textSemi, fontSize: 12, color: '#fff' },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: palette.dangerSoft, marginHorizontal: 20, marginTop: 12, borderRadius: 14, padding: 10 },
  body: { padding: 20, gap: 14 },
  card: { backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: palette.line },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h3: { fontFamily: font.textBold, fontSize: 15.5, color: palette.ink },
  muted: { ...type.small, fontSize: 13.5, lineHeight: 19 },
  bodyText: { ...type.body, fontSize: 14.5, lineHeight: 21 },
  handBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: radii.button, borderWidth: 1, borderColor: palette.lineStrong, alignSelf: 'flex-start', paddingHorizontal: 18 },
  handText: { fontFamily: font.textBold, fontSize: 14.5, color: palette.ink },
  chatState: { fontFamily: font.textSemi, fontSize: 12, color: palette.inkMuted, marginLeft: 'auto' },
  chat: { gap: 8 },
  msg: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 8, borderRadius: 14 },
  msgMine: { backgroundColor: palette.blueSoft },
  msgTeacher: { backgroundColor: palette.butter },
  msgName: { fontFamily: font.textBold, fontSize: 13, color: palette.ink },
  teacherTag: { fontFamily: font.textBold, fontSize: 10.5, color: '#9A6A10', backgroundColor: '#fff', borderRadius: 6, paddingHorizontal: 5, overflow: 'hidden' },
  msgTime: { fontFamily: font.textMedium, fontSize: 11.5, color: palette.inkMuted },
  msgText: { ...type.body, fontSize: 14.5, lineHeight: 20, color: palette.ink },
  send: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  sendInput: { flex: 1, height: 46, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, paddingHorizontal: 14, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  sendBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  avatar: { backgroundColor: '#2A3350', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarText: { fontFamily: font.textBold, color: '#fff' },
  stars: { flexDirection: 'row', gap: 6 },
  rateInput: { height: 46, borderRadius: radii.field, borderWidth: 1, borderColor: palette.lineStrong, paddingHorizontal: 14, fontFamily: font.textMedium, fontSize: 15, color: palette.ink },
  rateBtn: { height: 44, paddingHorizontal: 18, borderRadius: radii.button, backgroundColor: palette.blue, alignItems: 'center', justifyContent: 'center' },
  rateBtnText: { fontFamily: font.textBold, fontSize: 14.5, color: '#fff' },
});
