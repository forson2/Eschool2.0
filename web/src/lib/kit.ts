import "server-only";

/**
 * The Eschool design kit on a page the old app drew: the shared stylesheet (fonts, colours, top bar, sidebar,
 * cards, buttons), the role's own stylesheet, and the small layout script, added last in <body> so they come after
 * every style the original page has. Anything that isn't a full HTML page (a redirect, JSON, a file) passes through.
 */
const V = 4;
export async function withKit(r: Response, role: "learner" | "teacher" | "parent" | "admin"): Promise<Response> {
  const type = r.headers.get("content-type") ?? "";
  if (r.status !== 200 || !type.includes("text/html")) return r;
  const html = await r.text();
  const at = html.lastIndexOf("</body>");
  if (at < 0) return new Response(html, { status: r.status, headers: r.headers });
  const kit =
    `<link rel="stylesheet" href="/legacy/kit/learner-kit.css?v=${V}">\n` +
    (role === "learner" ? "" : `<link rel="stylesheet" href="/legacy/kit/${role}-kit.css?v=${V}">\n`) +
    `<script src="/legacy/kit/learner-kit.js?v=${V}" defer></script>\n`;
  const headers = new Headers(r.headers);
  headers.delete("content-length");
  headers.delete("etag");
  return new Response(html.slice(0, at) + kit + html.slice(at), { status: r.status, headers });
}
