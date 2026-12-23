import "server-only";

import { redirect } from "next/navigation";
import { ApiError, ROLE_HOME, type Role, type User } from "@eschool/shared";

import { serverApi } from "./session";

/** The signed-in user, checked by the API on every request. Sends to /Login if not signed in. */
export async function getCurrentUser(): Promise<User> {
  const api = await serverApi();
  try {
    return await api.me();
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) redirect("/session-ended");
    throw e;
  }
}

/** For pages that belong to one role: anyone else is sent to their own home (like home_endpoint_for_role). */
export async function requireRole(role: Role): Promise<User> {
  const user = await getCurrentUser();
  if (user.role !== role) redirect(ROLE_HOME[user.role]);
  return user;
}
