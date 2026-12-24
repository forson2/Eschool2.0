import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Vibration } from 'react-native';

import { CallScreen, IncomingCard, type ActiveCall, type Incoming } from '@/components/calls/CallUI';
import { useSession } from '@/lib/session';
import { askMedia } from '@/lib/media';

export type CallPerson = { id: number; name: string; avatar_url?: string | null };
type Calls = {
  /** A voice or video call to one person (from a chat), as the old Messages page's call buttons. */
  start: (person: CallPerson, kind: 'audio' | 'video') => void;
  /** A group call with up to 7 others, as the old Messages page's group call. */
  startGroup: (people: CallPerson[], kind: 'audio' | 'video', title: string) => void;
  /** On a call right now (one-to-one or group). */
  busy: boolean;
};
const CallsContext = createContext<Calls | null>(null);
export const useCalls = () => {
  const c = use(CallsContext);
  if (!c) throw new Error('useCalls must be used inside <CallsProvider>');
  return c;
};

type IncomingOne = { id: number; kind: 'audio' | 'video'; caller: CallPerson };
type IncomingGroup = { id: number; kind: 'audio' | 'video'; title?: string; invited_by?: CallPerson; members: { is_me?: boolean }[] };

/**
 * Calls everywhere in the app, as the old eschool-calls.js did on every page: every 3 seconds (while the app is open)
 * it checks whether someone is calling you, one-to-one or in a group, and shows a card with Answer and Decline (the
 * phone vibrates); answering opens the call screen over whatever you were doing.
 */
export function CallsProvider({ children }: { children: ReactNode }) {
  const { api, user } = useSession();
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [active, setActive] = useState<ActiveCall | null>(null);
  const declined = useRef(new Set<string>());
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = !!active;
  }, [active]);

  // ask every 3 seconds, while the app is in front and no call is open
  useEffect(() => {
    if (!user) return;
    let alive = true;
    let checking = false;
    const check = async () => {
      if (checking || busyRef.current || AppState.currentState !== 'active') return;
      checking = true;
      try {
        const [one, group] = await Promise.all([
          api.old<{ call: IncomingOne | null }>('/api/calls/incoming').catch(() => ({ call: null })),
          api.old<{ call: IncomingGroup | null }>('/api/group-calls/incoming').catch(() => ({ call: null })),
        ]);
        if (!alive || busyRef.current) return;
        if (one.call && !declined.current.has(`c${one.call.id}`)) {
          setIncoming({ group: false, id: one.call.id, kind: one.call.kind, person: one.call.caller });
        } else if (group.call && !declined.current.has(`g${group.call.id}`)) {
          const g = group.call;
          setIncoming({
            group: true, id: g.id, kind: g.kind, title: g.title ?? '', person: g.invited_by ?? { id: 0, name: 'Someone' },
            others: g.members.filter((m) => !m.is_me).length,
          });
        } else {
          setIncoming(null);
        }
      } finally {
        checking = false;
      }
    };
    void check();
    const t = setInterval(() => void check(), 3000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void check());
    return () => {
      alive = false;
      clearInterval(t);
      sub.remove();
    };
  }, [api, user]);

  // the phone vibrates while a call rings (the old page played a soft ring)
  useEffect(() => {
    if (!incoming) return;
    Vibration.vibrate([0, 600, 900], true);
    return () => Vibration.cancel();
  }, [incoming]);

  const answer = useCallback(async () => {
    if (!incoming) return;
    await askMedia(incoming.kind === 'video');
    setActive(incoming.group
      ? { mode: 'join', id: incoming.id, kind: incoming.kind, title: incoming.title || (incoming.kind === 'video' ? 'Group video call' : 'Group voice call') }
      : { mode: 'answer', id: incoming.id, kind: incoming.kind, person: incoming.person });
    setIncoming(null);
  }, [incoming]);
  const decline = useCallback(() => {
    if (!incoming) return;
    declined.current.add(`${incoming.group ? 'g' : 'c'}${incoming.id}`);
    api.old(incoming.group ? `/api/group-calls/${incoming.id}/decline` : `/api/calls/${incoming.id}/decline`, { method: 'POST' }).catch(() => {});
    setIncoming(null);
  }, [api, incoming]);

  const value = useMemo<Calls>(
    () => ({
      busy: !!active,
      start: async (person, kind) => {
        if (busyRef.current) return;
        setIncoming(null);
        await askMedia(kind === 'video');
        setActive({ mode: 'start', kind, person });
      },
      startGroup: async (people, kind, title) => {
        if (busyRef.current) return;
        setIncoming(null);
        await askMedia(kind === 'video');
        setActive({ mode: 'startGroup', kind, ids: people.map((p) => p.id), title: title || (kind === 'video' ? 'Group video call' : 'Group voice call') });
      },
    }),
    [active],
  );

  return (
    <CallsContext value={value}>
      {children}
      {incoming && !active ? <IncomingCard incoming={incoming} onAnswer={answer} onDecline={decline} /> : null}
      {active ? <CallScreen call={active} onClose={() => setActive(null)} /> : null}
    </CallsContext>
  );
}
