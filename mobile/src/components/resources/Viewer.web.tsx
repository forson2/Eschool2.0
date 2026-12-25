import { createElement, useEffect, useMemo, useRef, useState } from 'react';

import type { Kind } from '@/lib/resources';

import type { ViewerMessage } from './Viewer';
import { viewerHtml } from './viewerHtml';
import { bgc } from '@/lib/appearance';

/** The browser preview of the app: the same viewer page in a frame. */
export function ResourceViewer({ kind, ext, url, title, onMessage }: { kind: Kind; ext: string; url: string; title: string; onMessage: (m: ViewerMessage) => void }) {
  const doc = useMemo(() => viewerHtml({ kind, ext, url, title }), [kind, ext, url, title]);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const cb = useRef(onMessage);
  useEffect(() => {
    cb.current = onMessage;
  });
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frame || e.source !== frame.contentWindow) return;
      try {
        cb.current(JSON.parse(String(e.data)) as ViewerMessage);
      } catch {
        // not ours
      }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [frame]);
  return createElement('iframe', {
    ref: setFrame, srcDoc: doc, title, allow: 'autoplay; fullscreen',
    style: { flex: 1, width: '100%', height: '100%', border: 0, background: bgc('#0F1626') },
  });
}
