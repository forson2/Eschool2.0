import { forwardToOldApp } from "@/lib/legacy";

/**
 * /profile: your own profile, the old page unchanged. Learners get templates/Learner/profile.html in the learner
 * layout, teachers and admins the teacher profile; parents have none (the old route sends them to their settings).
 */
export const GET = (request: Request) => forwardToOldApp(request, "/profile");
