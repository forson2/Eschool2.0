import { withKit } from "@/lib/kit";
import { forwardToOldApp } from "@/lib/legacy";

/** /teacher-settings: the old teacher page, rendered by the API from templates/Teacher (with Jinja, as the old app did), unchanged. */
export const GET = async (request: Request) => withKit(await forwardToOldApp(request, "/teacher-settings"), "teacher");
