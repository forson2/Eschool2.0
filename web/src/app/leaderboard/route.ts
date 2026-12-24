import * as Page from "@/legacy/shell/Leaderboard";
import { oldLearnerRoute } from "@/legacy/shell/oldLearnerRoute";

/** The leaderboard: the old page (templates/Learner/leaderboard.html on body.html), unchanged. */
export const GET = (request: Request) => oldLearnerRoute(request, "/leaderboard", Page);
