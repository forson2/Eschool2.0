import { NextResponse, type NextRequest } from "next/server";
import { ApiError, ROLE_HOME, type SignupRole } from "@eschool/shared";

import { flashCookie, serverApi, tokenCookies } from "@/lib/session";
import { redirectTo } from "@/lib/redirect";

/**
 * The sign-up form posts to /register, as before; the proxy sends the post here.
 * Same as the old register(): the account is created and signed in straight away; learners go to
 * /welcome, others to their home page. A problem -> back to /register with the message (the old
 * page kept only the chosen country).
 */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const get = (k: string) => String(form.get(k) ?? "");
  const country = get("country");
  const chosen = get("role").trim().toLowerCase();
  const role: SignupRole = chosen === "teacher" ? "teacher" : chosen === "parent" ? "parent" : "student";

  const back = (message: string) => {
    const res = redirectTo("/register", 303);
    res.cookies.set(flashCookie({ message, country }));
    return res;
  };

  try {
    const res = await (await serverApi()).register({
      firstname: get("firstname"),
      lastname: get("lastname"),
      email: get("email").trim(),
      password: get("password"),
      // the old server only compared the two when the field was sent
      ...(form.has("confirm_password") ? { confirm_password: get("confirm_password") } : {}),
      role,
      country: country || null,
      // the old site kept the new account signed in like any sign-in without "remember me"
      remember: false,
      client: "web",
    });
    const out = redirectTo(role === "student" ? "/welcome" : ROLE_HOME[role], 303);
    for (const c of tokenCookies(res, false)) out.cookies.set(c);
    return out;
  } catch (e) {
    return back(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
  }
}
