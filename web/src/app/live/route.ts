import * as Page from "@/legacy/shell/Live";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/**
 * Live classes: the learner design's screens (the list, a class, rating one), drawn in the browser (see
 * legacy/shell/kitPage.ts). Watching a class (?watch=<id>) is still the old classroom, and the old page is at ?old=1.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (!q.get("watch") && q.get("old") !== "1") return kitPage("live", "/live", "Live classes");
  return oldLearnerRoute(request, "/live", Page);
}
