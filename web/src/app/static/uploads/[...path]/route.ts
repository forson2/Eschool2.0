import { apiUrl } from "@/lib/session";

/** Profile photos people uploaded (static/uploads/avatars/...), from the API where they are kept, at their old address. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const h = new Headers();
  for (const name of ["if-none-match", "if-modified-since"]) {
    const v = request.headers.get(name);
    if (v) h.set(name, v);
  }
  const r = await fetch(apiUrl() + url.pathname + url.search, { headers: h, cache: "no-store" });
  const headers = new Headers();
  for (const name of ["content-type", "content-length", "etag", "last-modified"]) {
    const v = r.headers.get(name);
    if (v) headers.set(name, v);
  }
  return new Response(r.status === 304 ? null : r.body, { status: r.status, headers });
}
