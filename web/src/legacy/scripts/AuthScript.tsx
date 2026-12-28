"use client";
// The sign-in and sign-up forms' small script: show or hide passwords, the password strength bars, the role
// choice and the "they match" check. The forms post as plain forms, so they work even before this runs.
import { useEffect } from "react";

export function AuthScript({ kind }: { kind: "login" | "register" }) {
  useEffect(() => {
    document.querySelectorAll<HTMLButtonElement>(".pw button").forEach((b) => {
      b.onclick = () => {
        const i = b.parentElement!.querySelector("input")!;
        const show = i.type === "password";
        i.type = show ? "text" : "password";
        b.textContent = show ? "Hide" : "Show";
        b.setAttribute("aria-pressed", String(show));
        b.setAttribute("aria-label", show ? "Hide password" : "Show password");
      };
    });
    const form = document.getElementById(kind === "login" ? "loginForm" : "regForm") as HTMLFormElement | null;
    const btn = document.getElementById("submitBtn") as HTMLButtonElement | null;
    if (kind === "register") {
      const pw = document.getElementById("password") as HTMLInputElement;
      const cf = document.getElementById("confirm_password") as HTMLInputElement;
      const bars = document.querySelectorAll<HTMLElement>("#strength i");
      const say = document.getElementById("strengthText")!;
      const match = document.getElementById("matchMsg")!;
      const score = (v: string) => [v.length >= 8, /[A-Z]/.test(v), /\d/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length;
      const paint = () => {
        const n = pw.value ? score(pw.value) : 0;
        bars.forEach((b, i) => { b.style.background = i < n ? ["#C42B2B", "#E3911C", "#4361EE", "#12A07C"][n - 1] : "#E6E9F0"; });
        say.textContent = pw.value ? ["Too weak", "Weak", "Good", "Strong"][Math.max(0, n - 1)] + ". 8 characters, with a capital, a number and a symbol." : "8 characters, with a capital, a number and a symbol.";
        match.textContent = cf.value && cf.value !== pw.value ? "The passwords don't match yet." : "";
      };
      pw.oninput = paint; cf.oninput = paint; paint();
      document.querySelectorAll<HTMLButtonElement>("[data-role]").forEach((b) => {
        b.onclick = () => {
          document.querySelectorAll<HTMLButtonElement>("[data-role]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
          (document.getElementById("role") as HTMLInputElement).value = b.dataset.role!;
        };
      });
      form?.addEventListener("submit", (ev) => {
        const err = document.getElementById("regErr")!;
        const terms = document.getElementById("terms") as HTMLInputElement;
        const bad = !form.checkValidity() ? "Fill in every box." : pw.value !== cf.value ? "The passwords don't match." : !terms.checked ? "Tick the box to agree to the terms and privacy policy." : "";
        if (bad) { ev.preventDefault(); err.textContent = bad; return; }
        if (btn) { btn.disabled = true; btn.textContent = "Creating your account…"; }
      });
    } else {
      form?.addEventListener("submit", (ev) => {
        const e = (document.getElementById("email") as HTMLInputElement).value.trim(), p = (document.getElementById("password") as HTMLInputElement).value;
        if (!e || !p) { ev.preventDefault(); const er = document.querySelector(".errt") || document.createElement("span"); er.className = "errt"; er.setAttribute("role", "alert"); er.textContent = "Type your email and password."; form.querySelector(".pw")!.after(er); return; }
        if (btn) { btn.disabled = true; btn.textContent = "Signing in…"; }
      });
    }
  }, [kind]);
  return null;
}
