import * as Page from "@/legacy/shell/Careerd";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** Career growth: the old page (templates/Learner/careerD.html on body.html), unchanged. */
export const GET = (request: Request) => oldLearnerRoute(request, "/careerD", Page);
