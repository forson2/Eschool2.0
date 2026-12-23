import { useEffect, useRef, type ReactNode } from 'react';
import { AppState, View } from 'react-native';

import { useSession } from '@/lib/session';
import { addStudyTime } from '@/lib/progress';

const AWAY_MS = 2 * 60 * 1000;   // the website's rule: after 2 minutes without a touch, time stops counting
const FLUSH_MS = 60 * 1000;

/**
 * Study time, counted the way the website counts it: while the app is open and you've touched it in the last
 * 2 minutes. It's added to the same record as the website's (studyTimeData_<email>), so Progress shows both.
 */
export function StudyTimer({ children }: { children: ReactNode }) {
  const { api, user } = useSession();
  const learner = user?.role === 'student';
  const start = useRef<number | null>(null);
  const lastInput = useRef(0);
  const pending = useRef(0);
  const saving = useRef(false);

  useEffect(() => {
    if (!learner || !user) return;
    const now = () => Date.now();
    const begin = () => {
      start.current = now();
      lastInput.current = now();
    };
    const count = () => {
      if (start.current === null) return;
      const end = Math.min(now(), lastInput.current + AWAY_MS);
      const secs = Math.max(0, (end - start.current) / 1000);
      pending.current += secs;
      start.current = now();
    };
    const flush = async (endsSession: boolean) => {
      if (saving.current || pending.current <= 5) return;
      const secs = Math.round(pending.current);
      pending.current = 0;
      saving.current = true;
      try {
        await addStudyTime(api, user.id, user.email, secs, endsSession);
      } catch {
        pending.current += secs;   // offline: try again later
      } finally {
        saving.current = false;
      }
    };
    begin();
    const tick = setInterval(() => {
      count();
      if (pending.current >= 30) void flush(false);
    }, FLUSH_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') begin();
      else {
        count();
        start.current = null;
        void flush(true);
      }
    });
    return () => {
      clearInterval(tick);
      sub.remove();
      count();
      start.current = null;
      void flush(true);
    };
  }, [api, learner, user]);

  return (
    <View style={{ flex: 1 }} onTouchStart={() => (lastInput.current = Date.now())}>
      {children}
    </View>
  );
}
