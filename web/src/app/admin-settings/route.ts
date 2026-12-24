import { forwardToOldApp } from "@/lib/legacy";

/** /admin-settings: the old admin page (Settings), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-settings");
