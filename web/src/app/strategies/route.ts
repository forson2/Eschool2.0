import * as Page from "@/legacy/shell/Strategies";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** The Learning Strategies Hub: the old page (templates/Learner/strategies.html on body.html), unchanged. */
export const GET = (request: Request) => oldLearnerRoute(request, "/strategies", Page);
