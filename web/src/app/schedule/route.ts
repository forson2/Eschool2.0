import * as Page from "@/legacy/shell/Schedule";
import { kitPage } from "@/legacy/shell/kitPage";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/**
 * Schedule: the learner design's Schedule screens (week, list, add an event, mark a day), drawn in the browser
 * (see legacy/shell/kitPage.ts). The old page (templates/Learner/schedule.html on body.html) is still at /schedule?old=1.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("old") !== "1") return kitPage("schedule", "/schedule", "Schedule");
  return oldLearnerRoute(request, "/schedule", Page, (c) => ({ flags: { parent_goals: Boolean(c.has_parent_goals) } }));
}
