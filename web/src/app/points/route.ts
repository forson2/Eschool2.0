import * as Page from "@/legacy/shell/Points";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";
import { apiFetch } from "@/lib/session";
import { kitPage } from "@/legacy/shell/kitPage";

/**
 * Eschool Points: the learner design's "Eschool Points (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * The original page is still at /points?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") === "1") {
    return oldLearnerRoute(request, "/points", Page, async () => {
      const s = (await (await apiFetch("/learner-shell")).json()) as { firstname?: string; lastname?: string };
      // the old page's avatar initials: the first character of each name ([:1], as Jinja took it)
      return { json: { first_initial: Array.from(s.firstname || "")[0] ?? "", last_initial: Array.from(s.lastname || "")[0] ?? "" } };
    });
  }
  return kitPage("points", "/points", "Eschool Points");
}
