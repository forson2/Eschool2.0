import { forwardToOldApp } from "@/lib/legacy";

/** /admin-activity: the old admin page (Activity log), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-activity");
