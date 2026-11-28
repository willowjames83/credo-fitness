import { z } from "zod";

/**
 * Zod 4 compiles fast object parsers with `new Function` after probing whether `eval` is
 * allowed. The Content-Security-Policy (see `src/server/security-headers.ts`) does not allow
 * `'unsafe-eval'`, so in the browser that probe would be reported as a CSP violation on every
 * page that loads a schema. Turn the JIT off in the browser (zod then uses its regular parser);
 * the server keeps the faster compiled path.
 *
 * Import this before any schema is created (it is the first import of `src/data/schemas.ts`).
 */
if (typeof window !== "undefined") z.config({ jitless: true });
