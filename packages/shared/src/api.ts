import type {
  AuthResponse,
  Country,
  Dashboard,
  LearnerShell,
  LoginInput,
  RegisterInput,
  TokenPair,
  User,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The answer's JSON, e.g. the old app's {"errors": {"bio": "..."}} for each field. */
    public body: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** FastAPI sends either {"detail": "text"} or {"detail": [{msg, loc}, ...]} for field errors. */
function messageFrom(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  // the old app's endpoints answer {"success": false, "message": "..."}
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message === "string" && message) return message;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as { msg?: string; loc?: unknown[] };
    const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1] ?? "") : "";
    if (field === "email") return "Please enter a valid email address.";
    if (first.msg) return first.msg.replace(/^Value error, /, "");
  }
  if (status === 0) return "Can't reach Eschool. Check your internet connection.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "Something went wrong. Please try again.";
}

export interface ApiOptions {
  /** e.g. http://localhost:8000 (no trailing slash) */
  baseUrl: string;
  /** Extra headers on every call (user agent, forwarded IP, ...) */
  headers?: Record<string, string>;
  /** Used for calls that need a signed-in user */
  getAccessToken?: () => string | null | undefined | Promise<string | null | undefined>;
  /** The old code handed back new tokens (a new password, or a switch to a linked account). */
  onTokens?: (pair: TokenPair) => void | Promise<void>;
  /** The old code signed the person out. */
  onSignedOut?: () => void | Promise<void>;
  /**
   * Cookies the old code keeps on the device (the accounts added to "Switch account"). The app has no cookie jar on
   * the web, so it keeps them itself: sent in X-Eschool-Cookie, new values come back in the X-Eschool-Cookie header.
   */
  getCookie?: () => string | null | undefined;
  onCookie?: (value: string) => void | Promise<void>;
}

export function createApi(opts: ApiOptions) {
  const root = opts.baseUrl.replace(/\/+$/, "");
  const base = root + "/api/v1";

  async function call<T>(path: string, init: RequestInit & { auth?: boolean; at?: string; raw?: boolean } = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...(opts.headers ?? {}),
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (init.body) headers["Content-Type"] = "application/json";
    if (init.auth) {
      const token = await opts.getAccessToken?.();
      if (token) headers.Authorization = `Bearer ${token}`;
      const kept = opts.getCookie?.();
      if (kept) headers["X-Eschool-Cookie"] = kept;
    }
    let res: Response;
    try {
      res = await fetch((init.at ?? base) + path, { ...init, headers, cache: "no-store" });
    } catch {
      throw new ApiError(0, messageFrom(null, 0));
    }
    const handed = res.headers.get("x-eschool-tokens");
    if (handed && opts.onTokens) {
      try { await opts.onTokens(JSON.parse(handed) as TokenPair); } catch { /* keep the old tokens */ }
    }
    if (res.headers.get("x-eschool-session") === "cleared" && opts.onSignedOut) await opts.onSignedOut();
    const cookie = res.headers.get("x-eschool-cookie");
    if (cookie && opts.onCookie) await opts.onCookie(cookie);
    const text = await res.text();
    if (init.raw && res.ok) return text as T;
    const body = text ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null;
    if (!res.ok) throw new ApiError(res.status, messageFrom(body, res.status), body);
    return body as T;
  }

  const post = <T>(path: string, data?: unknown, auth = false) =>
    call<T>(path, { method: "POST", body: data === undefined ? undefined : JSON.stringify(data), auth });

  return {
    login: (input: LoginInput) => post<AuthResponse>("/auth/login", input),
    register: (input: RegisterInput) => post<AuthResponse>("/auth/register", input),
    refresh: (refresh_token: string) => post<TokenPair>("/auth/refresh", { refresh_token }),
    logout: (refresh_token: string) => post<{ message: string }>("/auth/logout", { refresh_token }),
    logoutAll: () => post<{ message: string }>("/auth/logout-all", undefined, true),
    me: () => call<User>("/auth/me", { auth: true }),
    dashboard: () => call<Dashboard>("/dashboard", { auth: true }),
    countries: () => call<Country[]>("/meta/countries"),
    health: () => call<{ status: string }>("/health"),
    /** What the learner pages were drawn with: name, badge picture, country, today's quote, course ids. */
    learnerShell: () => call<LearnerShell>("/learner-shell", { auth: true }),
    /**
     * An endpoint of the old app at its old address (e.g. "/api/starter"), signed in.
     * The old code runs on the API unchanged, so it answers exactly as it did for the website.
     */
    old: <T>(path: string, init: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown } = {}) =>
      call<T>(path, {
        method: init.method ?? "GET",
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        auth: true,
        at: root,
        headers: { "X-Requested-With": "XMLHttpRequest" },
      }),
    /** A signed-in file of the old app as text, e.g. a learner's badge picture (its top-3 crown is drawn only when signed in). */
    oldText: (path: string) => call<string>(path, { auth: true, at: root, raw: true }),
    /**
     * The values an old page that the API draws itself (the parent pages) was drawn with, e.g. "/parent-dashboard":
     * the same facts the website shows, for the app to draw its own screen.
     */
    page: <T>(path: string) =>
      call<{ template: string; context: T }>(path, {
        auth: true,
        at: root,
        headers: { "X-Requested-With": "XMLHttpRequest", "X-Eschool-Context": "1" },
      }).then((r) => r.context),
    /** Like page, with which page the old route chose too (a profile: the profile, or a "private" or parent note). */
    pageAndTemplate: <T>(path: string) =>
      call<{ template: string; context: T }>(path, {
        auth: true,
        at: root,
        headers: { "X-Requested-With": "XMLHttpRequest", "X-Eschool-Context": "1" },
      }).catch((e: unknown) => {
        // a profile someone keeps private answers 403, with the same page values
        const b = e instanceof ApiError ? (e.body as { template?: string; context?: T } | null) : null;
        if (b?.template && b.context) return { template: b.template, context: b.context };
        throw e;
      }),
  };
}

export type EschoolApi = ReturnType<typeof createApi>;
