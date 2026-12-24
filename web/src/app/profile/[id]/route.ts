import { forwardToOldApp } from "@/lib/legacy";

/**
 * /profile/<id>: someone else's profile (from a notification, People, Messages, the leaderboard), the old page
 * unchanged, inside your own layout. If they keep their profile private, the old "private" or "preview" page.
 */
export const GET = (request: Request) => forwardToOldApp(request);
