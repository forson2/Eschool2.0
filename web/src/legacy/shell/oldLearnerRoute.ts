import "server-only";

import { forwardToOldApp } from "@/lib/legacy";
import { apiFetch } from "@/lib/session";

import type { Values } from "./fill";
import { learnerPage } from "./learner";

type Page = { BEFORE: string; BODY: string; AFTER: string };

/**
 * An old Learner page at its old address: the old route runs on the API unchanged (signed out, not a learner,
 * an alias: it answers with its redirect, which goes back to the browser as it is); otherwise the page is the
 * old template's own HTML, filled with the route's values.
 */
export async function oldLearnerRoute(
  request: Request, path: string, page: Page | ((ctx: Record<string, unknown>) => Page),
  extra?: (ctx: Record<string, unknown>) => Partial<Values> | Promise<Partial<Values>>,
): Promise<Response> {
  const r = await forwardToOldApp(request, path);
  if (!r.headers.get("x-eschool-template")) return r;
  const { context } = (await r.json()) as { context: Record<string, unknown> };
  const chosen = typeof page === "function" ? page(context) : page;
  return learnerPage(chosen, path, { othersToTheirHome: false, extra: extra ? await extra(context) : undefined });
}

/** The site's currency (the old app's CURRENCY, used by the teachers and plans pages). */
export async function siteCurrency(): Promise<string> {
  try {
    const r = await apiFetch("/api/learner/plan");
    const d = (await r.json()) as { options?: { currency?: string } };
    return d.options?.currency || "KES";
  } catch {
    return "KES";
  }
}
