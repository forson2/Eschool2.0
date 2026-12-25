import { createElement, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';

import type { PlayerHandle, PlayerIn, PlayerOut } from './Player';
import { PLAYER_HTML } from './playerHtml';
import { bgc } from '@/lib/appearance';

/** The browser preview of the app: the same player page in a frame. */
export function LivePlayer({ ref, onMessage }: { ref: Ref<PlayerHandle>; onMessage: (m: PlayerOut) => void }) {
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const waiting = useRef<PlayerIn[]>([]);
  const cb = useRef(onMessage);
  useEffect(() => {
    cb.current = onMessage;
  });
  const deliver = (m: PlayerIn) => frame?.contentWindow?.postMessage(JSON.stringify(m), '*');
  useImperativeHandle(ref, () => ({
    send: (m) => {
      if (ready.current && frame) deliver(m);
      else waiting.current.push(m);
    },
  }));
  // once the frame's page has loaded, send what was waiting
  useEffect(() => {
    if (!frame) return;
    const flush = () => {
      ready.current = true;
      waiting.current.splice(0).forEach((m) => frame.contentWindow?.postMessage(JSON.stringify(m), '*'));
    };
    if (frame.contentDocument?.readyState === 'complete' && frame.contentDocument.body?.childElementCount) flush();
    frame.addEventListener('load', flush);
    return () => frame.removeEventListener('load', flush);
  }, [frame]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frame || e.source !== frame.contentWindow) return;
      try {
        cb.current(JSON.parse(String(e.data)) as PlayerOut);
      } catch {
        // not ours
      }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [frame]);
  return createElement('iframe', {
    ref: setFrame, srcDoc: PLAYER_HTML, title: 'Live class', allow: 'autoplay; fullscreen',
    style: { flex: 1, width: '100%', height: '100%', border: 0, background: bgc('#0F1626') },
  });
}
