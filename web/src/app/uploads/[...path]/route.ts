import { cookies } from "next/headers";

import { ACCESS_COOKIE, apiUrl } from "@/lib/session";

/**
 * Resource files at their old address (/uploads/<id>/<file>), from the API with the old rules (pictures open,
 * the rest for signed-in people). Videos and sound can be played from any point (Range requests pass through).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("range", range);
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (token) headers.set("authorization", `Bearer ${token}`);
  const r = await fetch(apiUrl() + url.pathname + url.search, { headers, cache: "no-store" });
  const out = new Headers();
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "content-disposition", "cache-control", "last-modified", "etag", "x-content-type-options"]) {
    const v = r.headers.get(name);
    if (v) out.set(name, v);
  }
  return new Response(r.body, { status: r.status, headers: out });
}
