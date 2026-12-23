import "server-only";

import { cookies, headers } from "next/headers";
import { createApi, type Role, type TokenPair } from "@eschool/shared";

/**
 * The website never shows tokens to the browser's JavaScript: they live in
 * httpOnly cookies, and only this Next.js server talks to the FastAPI backend.
 */
export const ACCESS_COOKIE = "es_at";
export const REFRESH_COOKIE = "es_rt";
export const KEEP_COOKIE = "es_keep"; // "1" = remember me
export const FLASH_COOKIE = "es_flash"; // a message for the next page (like Flask's flash)

/** "Remember me" keeps you signed in this long (same as the old app). */
export const REMEMBER_DAYS = 30;

export function apiUrl(): string {
  const url = process.env.API_URL;
  if (!url) throw new Error("API_URL is not set (e.g. http://localhost:8000)");
  return url;
}

/**
 * HTTPS-only cookies. On by default in production; COOKIE_SECURE=0 turns it off for testing on your own
 * Wi-Fi (a phone opening http://<computer's IP>:3000). Keep it on for a real site served over https.
 */
export const secure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "1" : process.env.NODE_ENV === "production";

/** Cookie settings for both tokens. Works with cookies() and NextResponse.cookies. */
export function tokenCookies(tokens: TokenPair, keep: boolean) {
  const base = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
  return [
    { name: ACCESS_COOKIE, value: tokens.access_token, ...base, maxAge: tokens.expires_in },
    // without "remember me" the sign-in ends when the browser is closed (as before)
    { name: REFRESH_COOKIE, value: tokens.refresh_token, ...base, ...(keep ? { maxAge: REMEMBER_DAYS * 86400 } : {}) },
    { name: KEEP_COOKIE, value: keep ? "1" : "0", ...base, ...(keep ? { maxAge: REMEMBER_DAYS * 86400 } : {}) },
  ];
}

export function flashCookie(value: Record<string, string>) {
  return {
    name: FLASH_COOKIE,
    value: Buffer.from(JSON.stringify(value)).toString("base64url"),
    httpOnly: true, secure, sameSite: "lax" as const, path: "/", maxAge: 60,
  };
}

/** The flash message the proxy handed to this request (and already deleted), if any. */
export async function readFlash(): Promise<Record<string, string>> {
  const raw = (await headers()).get("x-eschool-flash");
  if (!raw) return {};
  try {
    return JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

/** Is anyone signed in in this browser (a session cookie is present)? Same test as the old `'user_id' in session`. */
export async function isSignedIn(): Promise<boolean> {
  const jar = await cookies();
  return Boolean(jar.get(ACCESS_COOKIE)?.value || jar.get(REFRESH_COOKIE)?.value);
}

/** Reads the role from the access token without checking it: only for choosing a page, never for access. */
export function roleFromToken(token: string | undefined): Role | null {
  try {
    const payload = JSON.parse(Buffer.from(token!.split(".")[1], "base64url").toString("utf8"));
    return ["student", "parent", "teacher", "admin"].includes(payload.role) ? payload.role : null;
  } catch {
    return null;
  }
}

/** Passes the visitor's browser and IP on to the API (device names, wrong-password limits). */
export async function forwardedHeaders(): Promise<Record<string, string>> {
  const h = await headers();
  const out: Record<string, string> = {};
  const ua = h.get("user-agent");
  if (ua) out["User-Agent"] = ua;
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
  if (ip) out["X-Forwarded-For"] = ip;
  return out;
}

/** API client for server code. Signed-in calls use the access cookie. */
export async function serverApi() {
  const jar = await cookies();
  return createApi({
    baseUrl: apiUrl(),
    headers: await forwardedHeaders(),
    getAccessToken: () => jar.get(ACCESS_COOKIE)?.value,
  });
}

/** Calls the API directly (for answers that aren't JSON, like badge pictures), with the user's token. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return apiRaw("/api/v1" + path, init);
}

/** Same, for an address of the old app (no /api/v1 in front). */
export async function apiRaw(path: string, init: RequestInit = {}): Promise<Response> {
  const jar = await cookies();
  const token = jar.get(ACCESS_COOKIE)?.value;
  const h = new Headers(init.headers);
  for (const [k, v] of Object.entries(await forwardedHeaders())) h.set(k, v);
  if (token) h.set("Authorization", `Bearer ${token}`);
  return fetch(apiUrl() + path, { ...init, headers: h, cache: "no-store" });
}
