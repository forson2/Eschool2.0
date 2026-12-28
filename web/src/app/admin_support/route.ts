import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * /admin_support: the admin design's "Support (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * The ticket list; one ticket (?t=) and ?old=1 open the original page.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.has("old") || q.has("t")) return forwardToOldApp(request, "/admin_support");
  return kitPage("admin_support", "/admin_support", "Support", "admin");
}
