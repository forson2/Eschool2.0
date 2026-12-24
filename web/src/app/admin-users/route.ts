import { forwardToOldApp } from "@/lib/legacy";

/** /admin-users: the old admin page (Users), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin-users");
