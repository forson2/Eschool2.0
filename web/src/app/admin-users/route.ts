import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * /admin-users: the admin design's "Users (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * One person opens at ?id=; the original page is still at ?old=1.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.has("old")) return forwardToOldApp(request, "/admin-users");
  return kitPage("admin-users", "/admin-users", "Users", "admin");
}
