import { forwardToOldApp } from "@/lib/legacy";

/** /teacher-upload: the old teacher page, rendered by the API from templates/Teacher (with Jinja, as the old app did), unchanged. */
export const GET = (request: Request) => forwardToOldApp(request, "/teacher-upload");
export const POST = GET;
