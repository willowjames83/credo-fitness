import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SERVICE_WORKER_SOURCE } from "@/components/pwa/service-worker-source";

/**
 * Serves the service worker at /sw.js.
 *
 * Prerendered at build time (no request data is read), so the script is a static file stamped
 * with this build's ID. A new deploy therefore ships a byte-different worker, which is what makes
 * browsers install the update and drop the previous version's caches.
 *
 * The app-shell route list is taken from the build's route manifest, so new /app screens are
 * precached without touching this file. Both reads are synchronous on purpose: they happen while
 * prerendering, and async file reads would make the route dynamic.
 */

const DIST = join(process.cwd(), ".next");

function readBuildId(): string {
  try {
    return readFileSync(join(DIST, "BUILD_ID"), "utf8").trim();
  } catch {
    return "dev";
  }
}

/** Static (no dynamic segment) app routes, e.g. "/app", "/app/train", "/app/you/data". */
function readShellRoutes(): string[] {
  const fallback = [
    "/app",
    "/app/train",
    "/app/protein",
    "/app/progress",
    "/app/coach",
    "/app/you",
  ];
  try {
    const manifest = JSON.parse(
      readFileSync(join(DIST, "app-path-routes-manifest.json"), "utf8"),
    ) as Record<string, string>;
    const routes = Object.values(manifest).filter(
      (r) =>
        (r === "/app" || r.startsWith("/app/")) && !r.includes("[") && !r.startsWith("/app/dev"),
    );
    return routes.length ? [...new Set(routes)].sort() : fallback;
  } catch {
    return fallback;
  }
}

export function GET() {
  const body = SERVICE_WORKER_SOURCE.replace(
    "__CREDO_BUILD_ID__",
    JSON.stringify(readBuildId()),
  ).replace("__CREDO_SHELL_ROUTES__", JSON.stringify(readShellRoutes()));
  return new Response(body, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, max-age=0, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
