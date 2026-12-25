import { createElement, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';

import { CALL_HTML } from './callHtml';
import type { CallHandle, CallIn, CallOut } from './CallView';
import { bgc } from '@/lib/appearance';

/** The browser preview of the app: the same call page in a frame (it may use the camera and microphone). */
export function CallView({ ref, onMessage }: { ref: Ref<CallHandle>; onMessage: (m: CallOut) => void }) {
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const waiting = useRef<CallIn[]>([]);
  const cb = useRef(onMessage);
  useEffect(() => {
    cb.current = onMessage;
  });
  const deliver = (m: CallIn) => frame?.contentWindow?.postMessage(JSON.stringify(m), '*');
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
        cb.current(JSON.parse(String(e.data)) as CallOut);
      } catch {
        // not ours
      }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [frame]);
  return createElement('iframe', {
    ref: setFrame, srcDoc: CALL_HTML, title: 'Call', allow: 'camera; microphone; autoplay',
    style: { flex: 1, width: '100%', height: '100%', border: 0, background: bgc('#101828') },
  });
}
