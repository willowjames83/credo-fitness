import { getEnv } from "./env";

/**
 * Small helpers shared by every route handler: JSON responses, a throwable HTTP error, same-origin
 * checks for state-changing requests and bounded body reading. Responses never carry stack traces
 * or internal messages.
 */

const BASE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(BASE_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { ...init, headers });
}

/** Stable, machine-readable error codes. */
export type ErrorCode =
  | "accounts_disabled"
  | "unauthorized"
  | "forbidden_origin"
  | "invalid_request"
  | "invalid_record"
  | "payload_too_large"
  | "rate_limited"
  | "user_mismatch"
  | "not_found"
  | "payment_required"
  | "already_subscribed"
  | "billing_unavailable"
  | "internal_error";

/**
 * Throw from a handler (or a helper it calls) to answer with `{ error, ...details }`. Wrap the
 * handler body in `handle()` to turn it into a response.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly details: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {},
  ) {
    super(code);
    this.name = "HttpError";
  }

  toResponse(): Response {
    return json({ error: this.code, ...this.details }, { status: this.status, headers: this.headers });
  }
}

export const accountsDisabled = () =>
  new HttpError(503, "accounts_disabled", {
    message: "Accounts are not configured on this server. Credo works locally on this device.",
  });

/**
 * Run a handler body; `HttpError`s become their response, anything else a generic 500 (logged
 * server-side, never echoed).
 */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof HttpError) return error.toResponse();
    if (error instanceof Response) return error;
    console.error("[credo] Unhandled route error", error);
    return json({ error: "internal_error" }, { status: 500 });
  }
}

/** Origins allowed to make state-changing requests: the configured app URL and the request's own. */
export function allowedOrigins(request: Request): Set<string> {
  const origins = new Set<string>();
  const appUrl = getEnv().NEXT_PUBLIC_APP_URL;
  if (appUrl) origins.add(new URL(appUrl).origin);
  try {
    origins.add(new URL(request.url).origin);
  } catch {
    // Relative or malformed URL: rely on the configured origin only.
  }
  const host = request.headers.get("host");
  if (host) {
    const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
    origins.add(`${proto}://${host}`);
  }
  return origins;
}

/**
 * CSRF defence for cookie-authenticated, state-changing routes. Requires an `Origin` header that
 * matches the app, or (when a browser omits `Origin`) `Sec-Fetch-Site: same-origin`. Requests
 * with neither are refused: browsers always send one of them on `fetch` POSTs.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin) {
    if (origin !== "null" && allowedOrigins(request).has(origin)) return;
    throw new HttpError(403, "forbidden_origin");
  }
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin") return;
  throw new HttpError(403, "forbidden_origin");
}

/**
 * Read and parse a JSON body of at most `maxBytes`, streaming so an oversized body is cut off
 * without being buffered. Throws 413 / 400 `HttpError`s.
 */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415 as number, "invalid_request", { message: "Expected application/json." });
  }
  const declared = Number(request.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, "payload_too_large", { maxBytes });
  }
  if (!request.body) throw new HttpError(400, "invalid_request", { message: "Empty body." });

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, "payload_too_large", { maxBytes });
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, "invalid_request", { message: "Body is not valid JSON." });
  }
}
