import { type NextRequest } from "next/server";

/** Google sign-in on the website (app/login/google): the state cookie, the old message, the way back. */
export const GOOGLE_STATE = "es_gstate";
export const NOT_SET_UP = "Google sign-in isn't available right now. Please sign in with your email and password.";

/** The address Google sends people back to: the old one, /login/google/callback (or GOOGLE_REDIRECT_URI, as before). */
export function callbackUrl(request: NextRequest): string {
  const fixed = (process.env.GOOGLE_REDIRECT_URI ?? "").trim();
  if (fixed) return fixed;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}/login/google/callback`;
}

