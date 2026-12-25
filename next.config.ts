import type { NextConfig } from "next";
import { securityHeaderRules } from "./src/server/security-headers";
import { vercelOrigin } from "./src/server/site-origin";

/**
 * `headers()` is evaluated at build time (`next build`) and baked into the route manifest, so
 * "https" is decided by the build's environment: an https `NEXT_PUBLIC_APP_URL`, or a Vercel
 * build. See `src/server/security-headers.ts` for the policy and its trade-offs.
 */
const dev = process.env.NODE_ENV === "development";
const https = (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https:") || process.env.VERCEL === "1";

/**
 * With no `NEXT_PUBLIC_APP_URL`, a Vercel build inlines the deployment's own address so client and
 * prerendered code (canonical URLs, the blog, share images) match what the server derives.
 */
const derivedAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() ? undefined : vercelOrigin(process.env);

const nextConfig: NextConfig = {
  ...(derivedAppUrl ? { env: { NEXT_PUBLIC_APP_URL: derivedAppUrl } } : {}),
  cacheComponents: true,
  poweredByHeader: false,
  async headers() {
    return [
      ...securityHeaderRules({ dev, https }),
      // The product is a private app shell: keep it out of search results.
      { source: "/app", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // Versioned by folder (scripts/demos/build.mjs), so a file never changes at its address.
      { source: "/demos/:version/:path+", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/app/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
