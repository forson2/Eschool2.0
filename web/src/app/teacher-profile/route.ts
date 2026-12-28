import { withKit } from "@/lib/kit";
import { forwardToOldApp } from "@/lib/legacy";

/** /teacher-profile: the old teacher page, rendered by the API from templates/Teacher (with Jinja, as the old app did), unchanged. */
export const GET = async (request: Request) => withKit(await forwardToOldApp(request, "/teacher-profile"), "teacher");
