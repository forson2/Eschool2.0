import { type NextRequest } from "next/server";
import { ROLE_HOME, type TokenPair } from "@eschool/shared";

import { redirectTo } from "@/lib/redirect";
import { apiUrl, forwardedHeaders, roleFromToken, tokenCookies } from "@/lib/session";
import { GOOGLE_STATE, callbackUrl } from "@/lib/google";

const FAILED = "Google sign-in failed. Please try again.";

/**
 * /login/google/callback: Google sends people back here, as before. The code goes to the API, which matches the Google
 * email to an account (or makes a new learner account, as the old google_callback() did) and signs in; then your home
 * page. A problem: back to sign-in with the old message.
 */
export async function GET(request: NextRequest) {
  const back = (message: string) => {
    const res = redirectTo("/Login?" + new URLSearchParams({ message }).toString(), 302, request);
    res.cookies.delete({ name: GOOGLE_STATE, path: "/login/google" });
    return res;
  };
  const sp = request.nextUrl.searchParams;
  const [state, remember] = (request.cookies.get(GOOGLE_STATE)?.value ?? "").split(".");
  if (!state || sp.get("state") !== state || !sp.get("code")) return back(FAILED);

  const r = await fetch(apiUrl() + "/api/v1/auth/google", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await forwardedHeaders()) },
    body: JSON.stringify({ code: sp.get("code"), redirect_uri: callbackUrl(request), remember: remember === "1", client: "web" }),
    cache: "no-store",
  });
  const d = (await r.json().catch(() => ({}))) as Partial<TokenPair> & { detail?: string; user?: { role: keyof typeof ROLE_HOME } };
  if (!r.ok || !d.access_token) return back(typeof d.detail === "string" ? d.detail : FAILED);
  const res = redirectTo(ROLE_HOME[roleFromToken(d.access_token) ?? d.user?.role ?? "student"], 302, request);
  for (const c of tokenCookies(d as TokenPair, remember === "1")) res.cookies.set(c);
  res.cookies.delete({ name: GOOGLE_STATE, path: "/login/google" });
  return res;
}
