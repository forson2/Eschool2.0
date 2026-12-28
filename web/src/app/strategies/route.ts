import * as Page from "@/legacy/shell/Strategies";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** Strategies: the learner design's screens, drawn in the browser (see legacy/shell/kitPage.ts). The old page is still at /strategies?old=1. */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("strategies", "/strategies", "Strategies");
  return oldLearnerRoute(request, "/strategies", Page);
}
