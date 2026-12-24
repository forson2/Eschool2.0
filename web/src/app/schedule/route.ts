import * as Page from "@/legacy/shell/Schedule";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** My Goals / schedule: the old page (templates/Learner/schedule.html on body.html), unchanged; the goals card shows when a parent set goals. */
export const GET = (request: Request) =>
  oldLearnerRoute(request, "/schedule", Page, (c) => ({ flags: { parent_goals: Boolean(c.has_parent_goals) } }));
