import "server-only";

import { forwardToOldApp } from "@/lib/legacy";
import { isSignedIn } from "@/lib/session";
import { jinjaEscape } from "@/legacy/shell/fill";

import * as Aboutus from "./Aboutus";
import * as Contact from "./Contact";
import * as Earn from "./Earn";
import * as ForgotPassword from "./ForgotPassword";
import * as Intro from "./Intro";
import * as ResetPassword from "./ResetPassword";
import * as Services from "./Services";
import * as Support from "./Support";

type Page = { TEMPLATE: string; VARS: string[]; VARIANTS: Record<string, string> };
const PAGES: Record<string, Page> = Object.fromEntries(
  [Aboutus, Contact, Earn, ForgotPassword, Intro, ResetPassword, Services, Support].map((p) => [p.TEMPLATE, p]),
);

/** A number from home_stats by key ("students", "subjects.Biology.courses"), like (hs.get(key) or 0)|int. */
function stat(stats: unknown, key: string): number {
  let v: unknown = stats;
  for (const part of key.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[part] : undefined;
  const n = Math.trunc(Number(v) || 0);
  return Number.isFinite(n) ? n : 0;
}

function fillPage(html: string, ctx: Record<string, unknown>): string {
  return html.replace(/@@(text|num|numc):([\w. ]+?)@@/g, (_, kind: string, key: string) => {
    if (kind === "text") return jinjaEscape(ctx[key] ?? "");
    const n = stat(ctx.home_stats, key);
    return kind === "numc" ? n.toLocaleString("en-US") : String(n);   // '{:,}'.format(n)
  });
}

/**
 * An old public page. The old route runs on the API unchanged and says which template it chose and with what
 * values (or answers with a redirect / JSON, which goes back to the browser as it is). The page is then the
 * old template's own HTML for that case, filled with those values.
 */
export async function serveOldPage(request: Request, answered?: Response): Promise<Response> {
  const r = answered ?? (await forwardToOldApp(request));
  const template = r.headers.get("x-eschool-template");
  if (!template) return r;
  const { context } = (await r.json()) as { context: Record<string, unknown> };
  const page = PAGES[template];
  const signed = await isSignedIn();
  const key = [`signed=${Number(signed)}`, ...page?.VARS.map((v) => `${v}=${Number(Boolean(context[v]))}`) ?? []].join("|");
  const html = page?.VARIANTS[key];
  if (html === undefined) return new Response("Not Found", { status: 404 });   // a page not moved to the new site yet
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  for (const c of r.headers.getSetCookie()) headers.append("set-cookie", c);
  return new Response(fillPage(html, context), { status: r.status, headers });
}

/** Route handlers for an old page address. */
export const oldPage = {
  GET: (request: Request) => serveOldPage(request),
  POST: (request: Request) => serveOldPage(request),
};
