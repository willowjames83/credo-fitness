/**
 * `?next=` handling for flows that hand someone back to where they were going (onboarding after a
 * shared-program import or a deep link, sign-in). Only same-origin in-app paths pass: anything
 * else (another origin, `//host`, backslashes, onboarding itself) falls back to the default.
 */
export function safeNext(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw) return fallback;
  let value: string;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (!/^\/app(\/|\?|$)/.test(value)) return fallback;
  if (value.includes("\\") || value.includes("//") || /[\u0000-\u001f]/.test(value))
    return fallback;
  if (/^\/app\/onboarding(\/|\?|$)/.test(value)) return fallback;
  return value;
}

/** `/app/onboarding?next=…` for a path someone should land on once onboarding is done. */
export function onboardingHref(next: string | null): string {
  const target = next ? safeNext(next, "") : "";
  return target && target !== "/app"
    ? `/app/onboarding?next=${encodeURIComponent(target)}`
    : "/app/onboarding";
}
