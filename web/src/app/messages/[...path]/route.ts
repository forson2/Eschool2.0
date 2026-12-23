import { forwardToOldApp } from "@/lib/legacy";

/**
 * The old message addresses (conversations, a conversation, send, send-file, files, search, a person,
 * block, mute, report), answered by the old code on the API exactly as before.
 */
export const GET = (request: Request) => forwardToOldApp(request);
export const POST = (request: Request) => forwardToOldApp(request);
export const DELETE = (request: Request) => forwardToOldApp(request);
