import { NextResponse, type NextRequest } from "next/server";

/**
 * A redirect that keeps the browser on the address it used (localhost, the computer's IP from a phone, or the
 * real domain), whatever the server calls itself. Route handlers send a short address (Location: /Login), as
 * the old Flask site did (302, like Flask). The proxy must send a full one, so pass the request there: it is
 * built from the Host header the browser sent.
 */
export function redirectTo(path: string, status = 302, request?: NextRequest): NextResponse {
  if (!request) return new NextResponse(null, { status, headers: { Location: path } });
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return NextResponse.redirect(new URL(path, `${proto}://${host}`), status);
}
