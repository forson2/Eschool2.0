import { forwardToOldApp } from "@/lib/legacy";

/** The old /teacher-legend/<id>.svg picture, drawn by the old code on the API exactly as before. */
export const GET = (request: Request) => forwardToOldApp(request);
