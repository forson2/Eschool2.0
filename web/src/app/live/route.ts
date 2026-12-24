import * as Page from "@/legacy/shell/Live";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** Live classes (and watching one, ?watch=<id>): the old page (templates/Learner/live.html on body.html), unchanged. */
export const GET = (request: Request) => oldLearnerRoute(request, "/live", Page);
