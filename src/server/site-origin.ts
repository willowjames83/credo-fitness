/**
 * The deployment's own origin when the host tells us what it is.
 *
 * `NEXT_PUBLIC_APP_URL` always wins. Without it, a Vercel deployment knows its address from
 * Vercel's system variables, so an import with no settings still gets correct share links,
 * canonical URLs and trusted origins. Anywhere else this returns undefined and callers fall back
 * to the request's `Host` (see `docs/DEPLOY.md`).
 *
 * Plain TypeScript with no imports: `next.config.ts` reads it at build time and `env.ts` at
 * request time.
 */
type EnvSource = Record<string, string | undefined>;

const host = (value: string | undefined): string | undefined => {
  const v = value?.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return v && /^[a-z0-9.-]+$/i.test(v) ? v : undefined;
};

export function vercelOrigin(source: EnvSource): string | undefined {
  if (source.VERCEL !== "1") return undefined;
  // Production: the project's shortest production domain (a custom domain once one is added).
  // Preview: the branch address, else this deployment's own address.
  const name =
    source.VERCEL_ENV === "production"
      ? (host(source.VERCEL_PROJECT_PRODUCTION_URL) ?? host(source.VERCEL_URL))
      : (host(source.VERCEL_BRANCH_URL) ?? host(source.VERCEL_URL));
  return name ? `https://${name}` : undefined;
}

/** The configured origin, else the host's own. Empty strings count as unset. */
export function siteOrigin(source: EnvSource): string | undefined {
  const configured = source.NEXT_PUBLIC_APP_URL?.trim();
  return configured ? configured : vercelOrigin(source);
}
