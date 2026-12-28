import type { Metadata } from "next";

import { AuthShell } from "@/legacy/markup/AuthShell";
import { AuthScript } from "@/legacy/scripts/AuthScript";
import { readFlash } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in | Eschool" };
export const dynamic = "force-dynamic";

/**
 * Sign in, from the learner design (Web-Main, Web-Sign-in-error). The form posts to /Login as before; the proxy
 * hands the post to /web-auth/login, which comes back here with the message (and the email typed) when something
 * is wrong. The old page is gone; its address, fields and Google button are the same.
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const flash = await readFlash();
  const message = flash.message ?? sp.message ?? "";
  const ok = flash.ok === "1" || (!flash.message && sp.ok === "1");
  return (
    <AuthShell>
      <h1>Welcome back</h1>
      <p className="mu" style={{ fontSize: 14.5, lineHeight: "21px", margin: "4px 0 22px" }}>Sign in and pick up where you left off.</p>
      <form id="loginForm" method="post" action="/Login" noValidate>
        <label className="lab">Email<input type="email" id="email" name="email" defaultValue={flash.email ?? ""} placeholder="you@example.com" autoComplete="email" required /></label>
        <label className="lab" style={{ marginTop: 14 }}>Password<span className="pw"><input type="password" id="password" name="password" autoComplete="current-password" required /><button type="button" id="togglePw" aria-pressed="false" aria-label="Show password">Show</button></span></label>
        {message ? <span className="errt" role={ok ? "status" : "alert"} style={{ fontSize: 13.5, lineHeight: "19px", background: ok ? "#E9F7F2" : "#FDF0F0", color: ok ? "#0F7A60" : "#A82424", borderRadius: 9, padding: "10px 12px", margin: "14px 0 0" }}>{message}</span> : null}
        <div className="hb" style={{ margin: "14px 0 0" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 9, minHeight: 32, cursor: "pointer" }}><input type="checkbox" id="remember" name="remember" defaultChecked style={{ width: 18, height: 18, accentColor: "#4361EE" }} />Remember me</label>
          <a className="tx" href="/forgot-password">Forgot password?</a>
        </div>
        <button type="submit" className="bt" id="submitBtn" style={{ width: "100%", marginTop: 18, justifyContent: "center" }}>Sign in</button>
      </form>
      <a className="bt q" id="googleBtn" href="/login/google" style={{ width: "100%", marginTop: 10, justifyContent: "center", boxSizing: "border-box" }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z" /></svg>
        Continue with Google
      </a>
      <div style={{ borderTop: "1px solid #E8EBF2", marginTop: 24, paddingTop: 18 }}>
        <p className="mu">New to Eschool? <a className="tx" href="/register">Create an account</a></p>
        <p className="mu" style={{ marginTop: 8, fontSize: 12.5 }}><a className="tx" href="/policies#terms">Terms</a> and <a className="tx" href="/policies#privacy">Privacy policy</a></p>
      </div>
      <AuthScript kind="login" />
    </AuthShell>
  );
}
