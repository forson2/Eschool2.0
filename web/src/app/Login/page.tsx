import "@/legacy/fonts/fronten";

import type { Metadata } from "next";

import { PublicLayout } from "@/components/PublicLayout";
import { css } from "@/legacy/assets";
import { Login } from "@/legacy/markup/Login";
import { LoginAlertError } from "@/legacy/markup/LoginAlertError";
import { LoginAlertOk } from "@/legacy/markup/LoginAlertOk";
import { LoginScript } from "@/legacy/scripts/LoginScript";
import { readFlash } from "@/lib/session";

export const metadata: Metadata = { title: "Eschool" };
export const dynamic = "force-dynamic";

/**
 * Sign in (old Home/Login.html at the same address, /Login).
 * The form posts to /Login like before; the proxy hands the post to /web-auth/login, which comes
 * back here with the message (and the email typed) when something is wrong.
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const flash = await readFlash();
  const message = flash.message ?? sp.message ?? "";
  const ok = flash.ok === "1" || (!flash.message && sp.ok === "1");
  const T = (kind: string) => (kind === "email" ? flash.email ?? "" : kind === "year" ? String(new Date().getFullYear()) : message);
  const alert = message ? ok ? <LoginAlertOk T={T} /> : <LoginAlertError T={T} /> : null;
  return (
    <PublicLayout here="/Login">
      <link rel="stylesheet" href={css("login")} precedence="page" />
      <Login T={T} alert={alert} />
      <LoginScript />
    </PublicLayout>
  );
}
