import { headers as nextHeaders } from "next/headers";
import { getAuth } from "./auth";
import { HttpError, accountsDisabled } from "./http";

/**
 * The signed-in user, for route handlers and server components.
 *
 *   // route handler
 *   const user = await requireUser(request);          // throws 401 / 503 HttpError
 *   // server component (inside <Suspense>: it reads cookies at request time)
 *   const user = await getSessionUser();              // SessionUser | null
 *
 * Always take the user id from here, never from a request body.
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}

type HeaderSource = Request | Headers | undefined;

async function resolveHeaders(source: HeaderSource): Promise<Headers> {
  if (source instanceof Request) return source.headers;
  if (source instanceof Headers) return source;
  return new Headers(await nextHeaders());
}

/** The session's user, or `null` when signed out or when accounts are disabled. */
export async function getSessionUser(source?: HeaderSource): Promise<SessionUser | null> {
  const auth = getAuth();
  if (!auth) return null;
  const session = await auth.api.getSession({ headers: await resolveHeaders(source) });
  if (!session) return null;
  const { id, email, name, createdAt } = session.user;
  return { id, email, name, createdAt: new Date(createdAt) };
}

/**
 * The session's user, or throws an `HttpError`: 503 `accounts_disabled` when the server has no
 * accounts, 401 `unauthorized` when signed out. Inside `handle()` these become JSON responses.
 */
export async function requireUser(source?: HeaderSource): Promise<SessionUser> {
  if (!getAuth()) throw accountsDisabled();
  const user = await getSessionUser(source);
  if (!user) throw new HttpError(401, "unauthorized");
  return user;
}
