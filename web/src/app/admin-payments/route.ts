import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * /admin-payments: the admin design's "Payments (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * The Money tab; the other tabs (?tab=missed, payouts, refunds, money) and ?old=1 open the original page.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.has("old") || q.has("tab")) return forwardToOldApp(request, "/admin-payments");
  return kitPage("admin-payments", "/admin-payments", "Payments", "admin");
}
