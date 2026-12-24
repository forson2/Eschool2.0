import { forwardToOldApp } from "@/lib/legacy";

/** /admin-planner: the old admin page (Learning planner), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-planner");
