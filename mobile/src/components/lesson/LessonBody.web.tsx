import { createElement, useEffect, useMemo, useRef, useState } from 'react';

import type { LessonMessage } from './LessonBody';
import { LESSON_BG, lessonHtml } from './lessonHtml';

/** The browser preview of the app: the same lesson page in a sandboxed frame. */
export function LessonBody({ html, accent, cta, onMessage }: { html: string; accent: string; cta: string; onMessage: (m: LessonMessage) => void }) {
  const doc = useMemo(() => lessonHtml(html, { accent, cta }), [html, accent, cta]);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const cb = useRef(onMessage);
  useEffect(() => {
    cb.current = onMessage;
  });
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frame || e.source !== frame.contentWindow) return;
      try {
        const m = JSON.parse(String(e.data)) as LessonMessage;
        if (m.type === 'link') window.open(m.href, '_blank', 'noopener');
        else cb.current(m);
      } catch {
        // not ours
      }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [frame]);
  return createElement('iframe', {
    ref: setFrame, srcDoc: doc, sandbox: 'allow-scripts', title: 'Lesson',
    style: { flex: 1, width: '100%', height: '100%', border: 0, background: LESSON_BG },
  });
}
