import { getAuth } from "@/server/auth";
import { accountsDisabled, handle } from "@/server/http";

/**
 * Better Auth endpoints (`/api/auth/sign-up/email`, `/sign-in/email`, `/sign-out`,
 * `/get-session`, `/change-password`, …). Answers 503 `accounts_disabled` without a database.
 * Better Auth checks the Origin of state-changing requests against the app's trusted origins.
 */
async function route(request: Request): Promise<Response> {
  return handle(async () => {
    const auth = getAuth();
    if (!auth) throw accountsDisabled();
    const response = await auth.handler(request);
    if (response.status >= 500) {
      // Never forward internal error details.
      console.error("[credo] Auth handler error", response.status, new URL(request.url).pathname);
      return Response.json({ error: "internal_error" }, { status: 500 });
    }
    // Session and account answers are per user: never stored by a browser or a shared cache.
    if (!response.headers.has("cache-control")) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "no-store");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    return response;
  });
}

export const GET = route;
export const POST = route;
