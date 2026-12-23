import { NextResponse, type NextRequest } from "next/server";
import { ApiError, ROLE_HOME } from "@eschool/shared";

import { ACCESS_COOKIE, flashCookie, REFRESH_COOKIE, roleFromToken, serverApi, tokenCookies } from "@/lib/session";
import { redirectTo } from "@/lib/redirect";

/**
 * The sign-in form posts to /Login, as before; the proxy sends the post here.
 * Same answers as the old login(): signed in -> your home page; a problem -> back to /Login
 * with the message and the email you typed.
 */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const remember = Boolean(form.get("remember"));
  const back = (message: string) => {
    const res = redirectTo("/Login", 303);
    res.cookies.set(flashCookie({ message, email }));
    return res;
  };

  // Already signed in as a DIFFERENT account? Refuse instead of overwriting.
  const current = request.cookies.get(ACCESS_COOKIE)?.value || request.cookies.get(REFRESH_COOKIE)?.value;
  if (current) {
    try {
      const me = await (await serverApi()).me();
      if (email.toLowerCase() !== me.email.toLowerCase()) {
        const name = `${me.firstname} ${me.lastname}`.trim();
        return back(`You're already signed in as ${name} in this browser. Log out first, or use a private window for a second account.`);
      }
      // the same account: like the old login(), the password is checked and it signs in again
    } catch {
      // the old sign-in has ended: carry on with this one
    }
  }

  try {
    const res = await (await serverApi()).login({ email, password, remember, client: "web" });
    const out = redirectTo(ROLE_HOME[roleFromToken(res.access_token) ?? res.user.role], 303);
    for (const c of tokenCookies(res, remember)) out.cookies.set(c);
    return out;
  } catch (e) {
    return back(e instanceof ApiError && e.status !== 422 ? e.message : "Invalid email or password.");
  }
}
