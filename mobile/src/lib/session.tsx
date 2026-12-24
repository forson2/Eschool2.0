import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ApiError,
  createApi,
  type AuthResponse,
  type RegisterInput,
  type TokenPair,
  type User,
} from '@eschool/shared';

import { API_URL } from './config';
import { getItem, setItem } from './storage';

const ACCESS_KEY = 'eschool.access';
const REFRESH_KEY = 'eschool.refresh';
const USER_KEY = 'eschool.user';
/** The accounts added to "Switch account" on this phone (the old site's eschool_accounts cookie). */
const COOKIE_KEY = 'eschool.cookie';

type Session = {
  user: User | null;
  isLoading: boolean;
  /** "welcome" right after a learner signs up */
  firstStep: 'welcome' | null;
  /** `remember`: stay signed in for 30 days (otherwise the sign-in ends after a day without use). */
  signIn: (email: string, password: string, remember?: boolean) => Promise<void>;
  /**
   * Sign in with Google: Google opens in the phone's browser and comes back to the app with a one-time code that is
   * swapped for the sign-in. 'cancel' when the person closed it; throws with the old site's message on a problem.
   */
  signInWithGoogle: () => Promise<'ok' | 'cancel'>;
  register: (input: Omit<RegisterInput, 'client' | 'remember'>) => Promise<void>;
  signOut: () => Promise<void>;
  signOutEverywhere: () => Promise<void>;
  finishFirstStep: () => void;
  /** API client for signed-in calls: renews the access token by itself when it runs out. */
  api: ReturnType<typeof createApi>;
  /** The current access token, renewed first if it ran out (for uploads and downloads that can't use `api`). */
  freshToken: () => Promise<string | null>;
  /** Reads the signed-in user again (after a name, country or email change in Settings). */
  reloadUser: () => Promise<void>;
  /** Switch account (the old header menu): becomes another learner account added on this phone. */
  switchAccount: (id: number) => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

/**
 * A 401 because the sign-in ran out (renew and try again), not an old page's own "no" with 401, like a wrong
 * password in Add account (trying again would count it as a second failed attempt).
 */
function signInExpired(e: ApiError): boolean {
  const b = e.body as { success?: boolean; message?: string } | null;
  if (!b || b.success !== false || !b.message) return true;
  return /log ?in again|sign ?in again|authentication required|not authenticated|not signed in|session/i.test(b.message);
}

/** The current tokens. Kept outside React (there is one session per app); the copy on disk is in secure storage. */
const tokens = { access: null as string | null, refresh: null as string | null };
const kept = { cookie: null as string | null };

export function useSession(): Session {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [firstStep, setFirstStep] = useState<'welcome' | null>(null);
  const refreshing = useRef<Promise<boolean> | null>(null);

  const publicApi = useMemo(() => createApi({ baseUrl: API_URL }), []);

  const save = useCallback(async (pair: TokenPair | null, u?: User | null) => {
    Object.assign(tokens, { access: pair?.access_token ?? null, refresh: pair?.refresh_token ?? null });
    await Promise.all([
      setItem(ACCESS_KEY, tokens.access),
      setItem(REFRESH_KEY, tokens.refresh),
      u !== undefined ? setItem(USER_KEY, u ? JSON.stringify(u) : null) : Promise.resolve(),
    ]);
    if (u !== undefined) setUser(u);
  }, []);

  const clearLocal = useCallback(async () => {
    await save(null, null);
    setFirstStep(null);
  }, [save]);

  /** One renewal at a time, even if several calls fail together. */
  const renew = useCallback(async (): Promise<boolean> => {
    if (!tokens.refresh) return false;
    refreshing.current ??= (async () => {
      try {
        const pair = await publicApi.refresh(tokens.refresh!);
        await save(pair);
        return true;
      } catch (e) {
        // only a real "no" from the server signs out; no internet keeps the user signed in
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) await clearLocal();
        return false;
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  }, [publicApi, save, clearLocal]);

  /** Signed-in API: on 401 it renews the token once and tries again. */
  const api = useMemo(() => {
    const inner = createApi({
      baseUrl: API_URL,
      getAccessToken: () => tokens.access,
      // e.g. a new password: the other devices were signed out, this phone keeps going with new tokens
      onTokens: (pair) => save(pair),
      onSignedOut: () => clearLocal(),
      getCookie: () => kept.cookie,
      onCookie: (v) => {
        Object.assign(kept, { cookie: v });
        return setItem(COOKIE_KEY, v);
      },
    });
    const wrapped = {} as typeof inner;
    for (const [name, fn] of Object.entries(inner) as [keyof typeof inner, (...a: unknown[]) => Promise<unknown>][]) {
      (wrapped as Record<string, unknown>)[name] = async (...args: unknown[]) => {
        try {
          return await fn(...args);
        } catch (e) {
          if (e instanceof ApiError && e.status === 401 && signInExpired(e) && (await renew())) return fn(...args);
          throw e;
        }
      };
    }
    return wrapped;
  }, [renew, save, clearLocal]);

  // On start: load the saved sign-in, show the saved user at once, then check it with the server.
  useEffect(() => {
    (async () => {
      const [access, refresh, savedUser, cookie] = await Promise.all([getItem(ACCESS_KEY), getItem(REFRESH_KEY), getItem(USER_KEY), getItem(COOKIE_KEY)]);
      Object.assign(tokens, { access, refresh });
      Object.assign(kept, { cookie });
      let shown = false;
      if (refresh && savedUser) {
        try {
          setUser(JSON.parse(savedUser)); // works offline too
          shown = true;
        } catch {
          // ignore a broken saved copy
        }
      }
      if (shown || !refresh) setLoading(false);
      if (refresh) {
        try {
          const fresh = await api.me();
          setUser(fresh);
          await setItem(USER_KEY, JSON.stringify(fresh));
        } catch (e) {
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) await clearLocal();
        } finally {
          setLoading(false);
        }
      }
    })();
  }, [api, clearLocal]);

  const afterAuth = useCallback(
    async (res: AuthResponse) => {
      await save(res, res.user);
      setFirstStep(res.next === 'welcome' ? 'welcome' : null);
    },
    [save],
  );

  const value = useMemo<Session>(
    () => ({
      user,
      isLoading,
      firstStep,
      api,
      signIn: async (email, password, remember = true) =>
        afterAuth(await publicApi.login({ email, password, remember, client: 'mobile' })),
      register: async (input) => afterAuth(await publicApi.register({ ...input, remember: true, client: 'mobile' })),
      signInWithGoogle: async () => {
        const back = Linking.createURL('google');
        const start = `${API_URL}/api/v1/auth/google/start?return_to=${encodeURIComponent(back)}`;
        const res = await WebBrowser.openAuthSessionAsync(start, back);
        if (res.type !== 'success') return 'cancel';
        const q = Linking.parse(res.url).queryParams ?? {};
        if (typeof q.error === 'string') throw new Error(q.error);
        if (typeof q.handoff !== 'string') throw new Error('Google sign-in failed. Please try again.');
        const r = await fetch(`${API_URL}/api/v1/auth/google/handoff`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: q.handoff }),
        });
        const d = (await r.json().catch(() => ({}))) as AuthResponse & { detail?: string };
        if (!r.ok || !d.access_token) throw new Error(typeof d.detail === 'string' ? d.detail : 'Google sign-in failed. Please try again.');
        await afterAuth(d);
        return 'ok';
      },
      signOut: async () => {
        const refresh = tokens.refresh;
        await clearLocal();
        if (refresh) publicApi.logout(refresh).catch(() => {});
      },
      signOutEverywhere: async () => {
        try {
          await api.logoutAll();
        } finally {
          await clearLocal();
        }
      },
      finishFirstStep: () => setFirstStep(null),
      reloadUser: async () => {
        const fresh = await api.me();
        setUser(fresh);
        await setItem(USER_KEY, JSON.stringify(fresh));
      },
      switchAccount: async (id) => {
        // the old code answers with new tokens for that account (saved by onTokens), then we read who it is
        await api.old(`/api/accounts/switch/${id}`, { method: 'POST' });
        const fresh = await api.me();
        setUser(fresh);
        await setItem(USER_KEY, JSON.stringify(fresh));
      },
      freshToken: async () => {
        // a cheap signed-in call: renews the token if it ran out
        await api.me().catch(() => {});
        return tokens.access;
      },
    }),
    [user, isLoading, firstStep, api, publicApi, afterAuth, clearLocal],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}
