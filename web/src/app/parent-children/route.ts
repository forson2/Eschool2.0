import { forwardToOldApp } from "@/lib/legacy";

/** /parent-children: the old parent page, rendered by the API from templates/Parent (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/parent-children");
