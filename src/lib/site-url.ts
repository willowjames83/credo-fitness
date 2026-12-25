/**
 * The site's own public origin for canonical URLs, JSON-LD, the sitemap and setup instructions:
 * `NEXT_PUBLIC_APP_URL`, which `next.config.ts` fills in on Vercel. Without one it is the local
 * dev address, never somebody's real domain.
 *
 * Next inlines `NEXT_PUBLIC_APP_URL` at build time, so this works in client components too. Server
 * code that needs the runtime value uses `getEnv()` instead.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
