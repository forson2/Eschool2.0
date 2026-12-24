import * as Page from "@/legacy/shell/Resourses";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** Educational resources: the old page (templates/Learner/resourses.html on body.html), unchanged. */
export const GET = (request: Request) => oldLearnerRoute(request, "/resourses", Page);
