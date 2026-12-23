import { forwardToOldApp } from "@/lib/legacy";

/** The old script that adds the paperclip and file cards to the messages page (served by the old code). */
export const GET = (request: Request) => forwardToOldApp(request);
