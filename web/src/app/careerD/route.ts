import * as Page from "@/legacy/shell/Careerd";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/**
 * Career growth: the learner design's screens (my career, explore, a career, compare, missions, insights, the
 * interest test), drawn in the browser (see legacy/shell/kitPage.ts). The old page is still at /careerD?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("careerD", "/careerD", "Career growth");
  return oldLearnerRoute(request, "/careerD", Page);
}
