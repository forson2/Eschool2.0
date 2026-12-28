import type { Metadata } from "next";

import COUNTRIES from "@/legacy/markup/countries.json";
import { AuthShell } from "@/legacy/markup/AuthShell";
import { AuthScript } from "@/legacy/scripts/AuthScript";
import { readFlash } from "@/lib/session";

export const metadata: Metadata = { title: "Create your account | Eschool" };
export const dynamic = "force-dynamic";

/** Create an account, from the learner design (Web-Create-account). The form posts to /register as before, with the
 *  same fields; on a problem it comes back here with the message, and the country stays chosen. */
export default async function RegisterPage() {
  const flash = await readFlash();
  const country = flash.country || "KE";
  return (
    <AuthShell>
      <h1>Create your account</h1>
      <p className="mu" style={{ fontSize: 14.5, lineHeight: "21px", margin: "4px 0 18px" }}>Learn anywhere, earn certificates and build real skills.</p>
      {flash.message ? <p className="errt" role="alert" style={{ fontSize: 13.5, background: "#FDF0F0", borderRadius: 9, padding: "10px 12px", margin: "0 0 14px" }}>{flash.message}</p> : null}
      <form id="regForm" method="post" action="/register" noValidate>
        <p className="lab" style={{ marginBottom: 8 }}>I am a…</p>
        <div role="group" aria-label="I am a" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
          {[["learner", "Learner"], ["teacher", "Teacher"], ["parent", "Parent"]].map(([v, l]) => (
            <button key={v} type="button" className="ch" data-role={v} aria-pressed={v === "learner"} style={{ height: 44, borderRadius: 11 }}>{l}</button>
          ))}
        </div>
        <input type="hidden" id="role" name="role" defaultValue="learner" />
        <div className="g2" style={{ gap: 12, marginTop: 14 }}>
          <label className="lab">First name<input id="firstname" name="firstname" maxLength={40} autoComplete="given-name" required /></label>
          <label className="lab">Last name<input id="lastname" name="lastname" maxLength={40} autoComplete="family-name" required /></label>
        </div>
        <label className="lab" style={{ marginTop: 12 }}>Email<input type="email" id="email" name="email" maxLength={120} autoComplete="email" required /></label>
        <label className="lab" style={{ marginTop: 12 }}>Country
          <select id="country" name="country" defaultValue={country} required>
            {(COUNTRIES as [string, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <p className="mu" style={{ fontSize: 12.5, marginTop: 4 }}>Your country decides which courses you see.</p>
        <label className="lab" style={{ marginTop: 12 }}>Password<span className="pw"><input type="password" id="password" name="password" autoComplete="new-password" required minLength={8} /><button type="button" aria-label="Show password" aria-pressed="false">Show</button></span></label>
        <span id="strength" aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5, marginTop: 7 }}>{[0, 1, 2, 3].map((i) => <i key={i} style={{ display: "block", height: 4, borderRadius: 2, background: "#E6E9F0" }} />)}</span>
        <p className="mu" id="strengthText" aria-live="polite" style={{ fontSize: 12.5, marginTop: 4 }}>8 characters, with a capital, a number and a symbol.</p>
        <label className="lab" style={{ marginTop: 12 }}>Confirm password<span className="pw"><input type="password" id="confirm_password" name="confirm_password" autoComplete="new-password" required /><button type="button" aria-label="Show password" aria-pressed="false">Show</button></span></label>
        <span className="errt" id="matchMsg" aria-live="polite" />
        <label style={{ display: "flex", gap: 9, alignItems: "flex-start", marginTop: 14, cursor: "pointer" }}><input type="checkbox" id="terms" style={{ width: 18, height: 18, accentColor: "#4361EE", marginTop: 1 }} /><span>I agree to the <a className="tx" href="/policies#terms">terms</a> and <a className="tx" href="/policies#privacy">privacy policy</a></span></label>
        <p className="errt" id="regErr" role="alert" style={{ marginTop: 10 }} />
        <button type="submit" className="bt" id="submitBtn" style={{ width: "100%", marginTop: 14, justifyContent: "center" }}>Create account</button>
      </form>
      <p className="mu" style={{ marginTop: 16 }}>Have an account? <a className="tx" href="/Login">Sign in</a></p>
      <AuthScript kind="register" />
    </AuthShell>
  );
}
