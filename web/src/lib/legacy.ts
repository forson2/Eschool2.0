import "server-only";

import { cookies } from "next/headers";
import { ACCESS_COOKIE, FLASH_COOKIE, KEEP_COOKIE, REFRESH_COOKIE, apiUrl, forwardedHeaders, tokenCookies } from "./session";

/** Cookies that belong to this website's own sign-in: never passed to the old code. */
const OURS = new Set([ACCESS_COOKIE, REFRESH_COOKIE, KEEP_COOKIE, FLASH_COOKIE]);
/** Headers from the old code's answers that the browser should get. */
const KEEP_HEADERS = ["content-type", "cache-control", "location", "content-disposition", "etag", "last-modified", "expires", "vary",
  // which old template the old route chose (pages are drawn by legacy/pages/render.ts)
  "x-eschool-template"];

/**
 * Passes one request to the old endpoint of the same address on the API (the old code runs there unchanged),
 * and gives its answer back to the browser exactly: status, body, headers and cookies.
 * The browser never sees a token; the signed-in person is sent as a bearer token from the httpOnly cookie.
 */
export async function forwardToOldApp(request: Request, path = new URL(request.url).pathname): Promise<Response> {
  const jar = await cookies();
  const url = new URL(request.url);
  const h = new Headers(await forwardedHeaders());
  // stripe-signature: Stripe's events are checked against it (POST /api/stripe/webhook), so it must reach the old code
  for (const name of ["content-type", "accept", "accept-language", "referer", "origin", "x-requested-with", "stripe-signature"]) {
    const v = request.headers.get(name);
    if (v) h.set(name, v);
  }
  // the address the browser used, so full links the old code builds (e.g. in a reset email) point back here
  h.set("x-forwarded-host", request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host);
  h.set("x-forwarded-proto", request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", ""));
  const theirs = jar.getAll().filter((c) => !OURS.has(c.name));
  if (theirs.length) h.set("cookie", theirs.map((c) => `${c.name}=${c.value}`).join("; "));
  const token = jar.get(ACCESS_COOKIE)?.value;
  if (token) h.set("authorization", `Bearer ${token}`);

  const hasBody = !["GET", "HEAD"].includes(request.method);
  const r = await fetch(apiUrl() + path + url.search, {
    method: request.method,
    headers: h,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
    cache: "no-store",
  });

  const out = new Headers();
  for (const name of KEEP_HEADERS) {
    const v = r.headers.get(name);
    if (v) out.set(name, v);
  }
  for (const c of r.headers.getSetCookie()) out.append("set-cookie", c);

  // the old code switched to another of the person's accounts: sign this browser in as that account
  const switched = r.headers.get("x-eschool-tokens");
  if (switched) {
    const pair = JSON.parse(switched);
    for (const c of tokenCookies(pair, Boolean(pair.remember))) jar.set(c);
  }
  // the old code signed the person out
  if (r.headers.get("x-eschool-session") === "cleared") for (const n of [ACCESS_COOKIE, REFRESH_COOKIE, KEEP_COOKIE, "es_sticky"]) jar.delete(n);

  return new Response(request.method === "HEAD" ? null : r.body, { status: r.status, headers: out });
}
