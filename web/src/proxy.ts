import { NextResponse, type NextRequest } from "next/server";
import { ApiError, createApi, ROLE_HOME, type Role, type TokenPair } from "@eschool/shared";
import { redirectTo } from "./lib/redirect";

/**
 * Runs before each page, and keeps the old site's addresses and behaviour:
 *  - the forms still post to /Login and /register: those posts are handed to /web-auth/*
 *  - /login (small l) goes to /Login (Google sign-in: app/login/google)
 *  - signed-in pages need a sign-in, otherwise -> /Login
 *  - /, /Login and /register send signed-in people to their own home page (old redirect_if_logged_in)
 *  - when the short-lived access token has expired, quietly gets a new one with the refresh token
 *  - a message for the next page (es_flash) is handed to that page once, then deleted
 * The real permission checks happen in the API; this only routes people.
 */

const ACCESS = "es_at";
const REFRESH = "es_rt";
const KEEP = "es_keep";
const FLASH = "es_flash";
const PROTECTED = ["/dashboard", "/parent-dashboard", "/teacher-dashboard", "/admin-dashboard", "/welcome", "/courses", "/messages", "/settings", "/progres", "/progress",
  "/leaderboard", "/achievements", "/points", "/schedule", "/careerD", "/resourses", "/resources", "/live", "/strategies", "/teachers", "/plans",
  "/parent-children", "/parent-teacher", "/parent-progress", "/parent-controls", "/parent-message", "/parent-goals", "/parent-settings", "/parent-support", "/teacher-upload", "/upload", "/teacher-messages", "/teacher-resourses", "/teacher-rankings", "/teacher-parent", "/teacher-tutoring",
  "/teacher-settings", "/teacher-support", "/teacher-schedule", "/teacher-live", "/teacher-profile", "/teacher-progress", "/profile",
  "/admin-users", "/admin-payments", "/admin_resources", "/admin-live", "/admin-planner", "/admin-reviews", "/admin_messages", "/admin_support", "/admin-announcements", "/admin-activity", "/admin-settings"];
const GUEST_ONLY = ["/", "/Login", "/register"];

/** Reads the role from the token without checking it: only used to pick a page, never for access. */
function roleFromToken(token: string | undefined): Role | null {
  try {
    const payload = JSON.parse(atob(token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return ["student", "parent", "teacher", "admin"].includes(payload.role) ? payload.role : null;
  } catch {
    return null;
  }
}

function setTokens(res: NextResponse, tokens: TokenPair, keep: boolean) {
  const base = { httpOnly: true, secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "1" : process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  const long = keep ? { maxAge: 30 * 86400 } : {};
  res.cookies.set({ name: ACCESS, value: tokens.access_token, ...base, maxAge: tokens.expires_in });
  res.cookies.set({ name: REFRESH, value: tokens.refresh_token, ...base, ...long });
  res.cookies.set({ name: KEEP, value: keep ? "1" : "0", ...base, ...long });
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // the old addresses that are now handled elsewhere
  if (request.method === "POST" && (path === "/Login" || path === "/register")) {
    return NextResponse.rewrite(new URL(path === "/Login" ? "/web-auth/login" : "/web-auth/register", request.url));
  }
  if (path === "/login") {
    return redirectTo("/Login" + request.nextUrl.search, 302, request);
  }

  let access = request.cookies.get(ACCESS)?.value;
  const refresh = request.cookies.get(REFRESH)?.value;
  const keep = request.cookies.get(KEEP)?.value === "1";
  let fresh: TokenPair | null = null;
  let refreshFailed = false;

  // access cookie gone (it expires with the token) but still signed in -> renew
  if (!access && refresh && process.env.API_URL) {
    try {
      const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
      const api = createApi({
        baseUrl: process.env.API_URL,
        headers: { ...(ip ? { "X-Forwarded-For": ip } : {}), "User-Agent": request.headers.get("user-agent") ?? "" },
      });
      fresh = await api.refresh(refresh);
      access = fresh.access_token;
    } catch (e) {
      // only a real "no" from the API ends the sign-in; if the API is briefly down, keep the cookies
      refreshFailed = e instanceof ApiError && (e.status === 401 || e.status === 403);
    }
  }

  const signedIn = Boolean(access);
  const flash = request.cookies.get(FLASH)?.value;
  let res: NextResponse;

  if (PROTECTED.includes(path) && !signedIn) {
    res = redirectTo("/Login", 302, request);
  } else if (GUEST_ONLY.includes(path) && signedIn && request.method === "GET") {
    const role = roleFromToken(access);
    res = redirectTo(role ? ROLE_HOME[role] : "/dashboard", 302, request);
  } else {
    const headers = new Headers(request.headers);
    if (fresh) {
      // let this same request's page see the new access token
      request.cookies.set(ACCESS, fresh.access_token);
      headers.set("cookie", request.cookies.toString());
    }
    if (flash) headers.set("x-eschool-flash", flash);
    else headers.delete("x-eschool-flash"); // only this proxy may set it
    res = NextResponse.next({ request: { headers } });
    if (flash) res.cookies.delete(FLASH);
  }

  if (fresh) setTokens(res, fresh, keep);
  else if (refreshFailed) for (const n of [ACCESS, REFRESH, KEEP]) res.cookies.delete(n);
  return res;
}

export const config = {
  matcher: [
    "/", "/Login", "/login", "/register", "/welcome", "/profile", "/profile/:path*", "/teacher/stripe/again",
    "/dashboard", "/parent-dashboard", "/teacher-dashboard", "/admin-dashboard",
    "/api/:path*", "/badge-dp/:path*", "/notifications", "/notifications/:path*", "/courses", "/messages", "/messages/:path*", "/settings", "/progres", "/progress", "/static/uploads/:path*",
    "/leaderboard", "/achievements", "/points", "/schedule", "/careerD", "/resourses", "/resources", "/live", "/strategies", "/teachers", "/plans",
    "/support", "/uploads/:path*",
    "/parent-children", "/parent-teacher", "/parent-link", "/parent-progress", "/parent-controls", "/parent-message", "/parent-goals",
    "/parent-settings", "/parent-support", "/teacher-upload", "/upload", "/teacher-messages", "/teacher-resourses", "/teacher-rankings", "/teacher-parent", "/teacher-tutoring",
    "/teacher-settings", "/teacher-support", "/teacher-schedule", "/teacher-live", "/teacher-profile", "/teacher-progress",
    "/teacher-live/:path*", "/teacher-dp/:path*", "/teacher-legend/:path*",
    "/admin-users", "/admin-payments", "/admin_resources", "/admin-live", "/admin-planner", "/admin-reviews", "/admin_messages", "/admin_support", "/admin-announcements", "/admin-activity", "/admin-settings",
  ],
};
