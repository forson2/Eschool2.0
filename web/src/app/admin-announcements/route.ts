import { forwardToOldApp } from "@/lib/legacy";

/** /admin-announcements: the old admin page (Announcements), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-announcements");
