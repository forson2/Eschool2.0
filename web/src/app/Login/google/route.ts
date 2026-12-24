import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ROLE_HOME } from "@eschool/shared";

import { redirectTo } from "@/lib/redirect";
import { GOOGLE_STATE, NOT_SET_UP, callbackUrl } from "@/lib/google";
import { ACCESS_COOKIE, REFRESH_COOKIE, apiUrl, roleFromToken, secure } from "@/lib/session";

/**
 * /login/google: the "Continue with Google" button, as the old google_login(). Signed in already: your home page.
 * Google not set up: back to sign-in with the old message. Otherwise on to Google (a random state in a short cookie
 * proves the answer comes from this browser; "remember me" is kept for the way back).
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (token || request.cookies.get(REFRESH_COOKIE)?.value) {
    const role = roleFromToken(token);
    return redirectTo(role ? ROLE_HOME[role] : "/dashboard", 302, request);
  }
  let cfg: { enabled?: boolean; client_id?: string } = {};
  try {
    cfg = await (await fetch(apiUrl() + "/api/v1/auth/google/config", { cache: "no-store" })).json();
  } catch {
    cfg = {};
  }
  if (!cfg.enabled || !cfg.client_id) {
    return redirectTo("/Login?" + new URLSearchParams({ message: NOT_SET_UP }).toString(), 302, request);
  }
  const state = randomBytes(24).toString("base64url");
  const q = new URLSearchParams({
    client_id: cfg.client_id, redirect_uri: callbackUrl(request), response_type: "code", scope: "openid email profile",
    state, prompt: "select_account", access_type: "online",
  });
  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`, 302);
  res.cookies.set({
    name: GOOGLE_STATE, value: `${state}.${request.nextUrl.searchParams.get("remember") === "1" ? "1" : "0"}`,
    httpOnly: true, secure, sameSite: "lax", path: "/login/google", maxAge: 600,
  });
  return res;
}
