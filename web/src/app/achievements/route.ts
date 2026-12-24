import * as Page from "@/legacy/shell/Achievements";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** Achievements: the old page (templates/Learner/achievements.html on body.html), unchanged. */
export const GET = (request: Request) => oldLearnerRoute(request, "/achievements", Page);
