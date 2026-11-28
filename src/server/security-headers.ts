/**
 * Security headers for every response, applied from `next.config.ts` (`headers()`), so they are
 * real HTTP headers on pages, route handlers, the service worker and static files alike.
 *
 * No imports: `next.config.ts` loads this file before the app is compiled.
 *
 * Content-Security-Policy — why `script-src 'unsafe-inline'`:
 * the App Router streams the React Server Components payload as inline
 * `<script>self.__next_f.push(…)</script>` tags whose content differs per page and per build,
 * and the root layout carries an inline theme script (no flash of the wrong theme). A nonce
 * would cover them, but nonces need every page rendered per request, which turns off the static
 * prerendering and Partial Prerendering this app relies on (`cacheComponents`); hashes cannot
 * cover per-page flight payloads (and a hash in the list makes browsers ignore
 * `'unsafe-inline'`). So scripts are limited to this origin plus inline, and every other
 * directive is as tight as the app allows: no plugins, no `<base>` hijacking, no framing, no
 * third-party connections, forms only to this origin. Untrusted text (share names, notes, OAuth
 * client names, coach answers) is only ever rendered as React text, never as HTML.
 */

export interface SecurityHeaderOptions {
  /** `next dev`: React needs `eval` for its dev tooling, and HMR uses a websocket. */
  dev: boolean;
  /** Served over https (the app URL is https, or a production build on Vercel). */
  https: boolean;
}

export function contentSecurityPolicy({ dev, https }: SecurityHeaderOptions): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
    // Inline style attributes (motion, layout measurements) and the fake billing test pages.
    "style-src": ["'self'", "'unsafe-inline'"],
    // Share cards are drawn to canvas and exported as blob: / data: URLs.
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'", "data:"],
    "media-src": ["'self'", "data:", "blob:"],
    "connect-src": ["'self'", ...(dev ? ["ws:", "wss:"] : [])],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "frame-src": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (https) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/**
 * Only what the app uses is allowed (screen wake lock in the logger, clipboard for copying
 * tokens and links, fullscreen for guided timers); sensors, camera, microphone, location and
 * payment APIs are denied to the app and to anything it might embed. Web Share (share cards) is
 * same-origin by default; `web-share` and `bluetooth` are left out because Chromium logs
 * "Unrecognized feature" console errors for them. Only names Chromium recognises are listed.
 */
export const PERMISSIONS_POLICY = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "hid=()",
  "midi=()",
  "display-capture=()",
  "accelerometer=()",
  "gyroscope=()",
  "magnetometer=()",
  "browsing-topics=()",
  "screen-wake-lock=(self)",
  "clipboard-write=(self)",
  "fullscreen=(self)",
].join(", ");

export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

export function securityHeaderRules(options: SecurityHeaderOptions): HeaderRule[] {
  const global = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Legacy companion of `frame-ancestors 'none'` for older browsers.
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // Browsers ignore HSTS over plain http, so a local `next start` is unaffected.
    ...(options.dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
  ];
  return [
    { source: "/:path*", headers: global },
    // The OAuth consent screen: never cached, never leaks the authorization request in a referrer.
    {
      source: "/oauth/:path*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
      ],
    },
    // Sign-in and sign-up forms carry `?next=`: keep it out of referrers too.
    ...["/login", "/signup"].map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] })),
  ];
}
