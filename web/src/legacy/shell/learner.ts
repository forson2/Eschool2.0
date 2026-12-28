import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ROLE_HOME, type Role } from "@eschool/shared";

import { apiFetch } from "@/lib/session";
import { fill, type Values } from "./fill";

type Shell = {
  user_id: number; firstname: string; lastname: string; email: string; role: Role; avatar_url: string | null;
  country_name: string; course_ids: string[] | null; quote_text: string; quote_author: string;
};
type Page = { BEFORE: string; BODY: string; AFTER: string };

/**
 * Builds an old Learner page for the signed-in learner, as the old app sent it:
 * the page itself, plus what the old app added to every signed-in page (saved browser data at the top of
 * <head>, the calls script and time-zone script at the end of <body>).
 */
export async function learnerPage(
  page: Page, path: string,
  opts: { extra?: Partial<Values>; othersToTheirHome?: boolean } = {},
): Promise<Response> {
  const shellRes = await apiFetch("/learner-shell");
  if (shellRes.status === 401 || shellRes.status === 403) redirect("/session-ended");
  if (!shellRes.ok) throw new Error(`API answered ${shellRes.status}`);
  const s: Shell = await shellRes.json();
  // the old dashboard sent others to their own home (pages like /courses open for everyone)
  if ((opts.othersToTheirHome ?? true) && s.role !== "student") redirect(ROLE_HOME[s.role]);

  const extra = opts.extra ?? {};
  const values: Values = {
    text: {
      firstname: s.firstname, lastname: s.lastname, avatar_url: s.avatar_url ?? "", email: s.email,
      initials: ((s.firstname || "").slice(0, 1) + (s.lastname || "").slice(0, 1)).toUpperCase(),
      // Jinja's [:1] takes one character (Array.from, so a letter outside the basic plane stays whole)
      initials_as_typed: (Array.from(s.firstname || "")[0] ?? "") + (Array.from(s.lastname || "")[0] ?? ""),
      country_label: s.country_name || "Learner", quote_text: s.quote_text, quote_author: s.quote_author,
      user_id: String(s.user_id),
      ...extra.text,
    },
    json: { email: s.email, user_id: s.user_id, course_ids: s.course_ids, firstname: s.firstname || "", ...extra.json },
    flags: { avatar: Boolean(s.avatar_url), quote: Boolean(s.quote_text), ...extra.flags },
    scripts: extra.scripts,
  };
  const html = fill(page.BEFORE + page.BODY + page.AFTER, values);
  // the old after_request hooks add their parts to the finished page (they run on the API, unchanged)
  const sticky = (await cookies()).get("es_sticky");
  const done = await apiFetch(`/page-extras?path=${encodeURIComponent(path)}`, {
    method: "POST", body: html,
    headers: { "Content-Type": "text/html; charset=utf-8", ...(sticky ? { Cookie: `es_sticky=${sticky.value}` } : {}) },
  });
  if (!done.ok) throw new Error(`API answered ${done.status}`);
  return new Response(withKit(await done.text()), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/**
 * The Eschool design kit (the learner design's website row): its stylesheet and small layout script go last in
 * <body>, after every style the original page has, so the page looks like the design and still works as before.
 */
const KIT = '<link rel="stylesheet" href="/legacy/kit/learner-kit.css?v=4">\n<script src="/legacy/kit/learner-kit.js?v=4" defer></script>\n';
export function withKit(html: string): string {
  const at = html.lastIndexOf("</body>");
  return at < 0 ? html + KIT : html.slice(0, at) + KIT + html.slice(at);
}
