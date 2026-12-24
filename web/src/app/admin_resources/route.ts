import { forwardToOldApp } from "@/lib/legacy";

/** /admin_resources: the old admin page (Resources), rendered by the API from templates/Admin (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/admin_resources");
