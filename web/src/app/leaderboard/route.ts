import * as Page from "@/legacy/shell/Leaderboard";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";
import { kitPage } from "@/legacy/shell/kitPage";

/**
 * Leaderboard: the learner design's "Leaderboard (website)" screen (drawn in the browser, see legacy/shell/kitPage.ts).
 * The original page is still at /leaderboard?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") === "1") {
    return oldLearnerRoute(request, "/leaderboard", Page);
  }
  return kitPage("leaderboard", "/leaderboard", "Leaderboard");
}
