import * as Page from "@/legacy/shell/Achievements";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";
import { kitPage } from "@/legacy/shell/kitPage";

/**
 * Achievements: the learner design's "Achievements (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * The original page is still at /achievements?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") === "1") {
    return oldLearnerRoute(request, "/achievements", Page);
  }
  return kitPage("achievements", "/achievements", "Achievements");
}
