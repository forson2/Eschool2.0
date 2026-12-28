import { kitPage } from "@/legacy/shell/kitPage";
import { forwardToOldApp } from "@/lib/legacy";

/**
 * /profile/<id>: someone else's profile. A learner looking at another learner gets the learner design's profile
 * (it shows "Hidden" for what they don't share); a learner looking at a teacher, and everyone else, the old page.
 */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (new URL(request.url).searchParams.get("old") === "1") return forwardToOldApp(request);
  const who = await forwardToOldApp(new Request(new URL(`/api/users/${id}/relationship`, request.url), { headers: request.headers }));
  const rel = (await who.json().catch(() => null)) as { relationship?: { target_role?: string } } | null;
  if (rel?.relationship?.target_role !== "student") return forwardToOldApp(request);
  return kitPage("profile", `/profile/${id}`, "Profile", "student", () => forwardToOldApp(request));
}
