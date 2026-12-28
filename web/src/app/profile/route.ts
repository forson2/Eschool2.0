import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * /profile: your own profile. Learners get the learner design's Profile (see legacy/shell/kitPage.ts); teachers and
 * admins the old teacher profile; parents have none (the old route sends them to their settings). ?old=1: the old page.
 */
export const GET = (request: Request) =>
  new URL(request.url).searchParams.get("old") === "1" ? forwardToOldApp(request, "/profile") : kitPage("profile", "/profile", "Profile", "student", () => forwardToOldApp(request, "/profile"));
