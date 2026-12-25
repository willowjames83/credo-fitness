import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { resetEnvForTests } from "../env";
import {
  bearerFrom,
  generateSecret,
  hashSecret,
  hashesEqual,
  isMcpScope,
  scopeAllows,
  secretKind,
} from "./tokens";
import {
  DEFAULT_CLIENT_NAME,
  authorizationServerMetadata,
  cleanClientName,
  pkceChallenge,
  pkceMatches,
  protectedResourceMetadata,
  redirectUriMatches,
  redirectUriProblem,
  scopeFromOauth,
  scopeToOauth,
} from "./oauth";
import {
  dayRange,
  distanceToM,
  groupLabels,
  isTimeZone,
  latestDay,
  mass,
  massToKg,
  ordinal,
  page,
  parseWhen,
  requireExercise,
  todayIn,
} from "./format";
import { ALL_TOOLS, MCP_INSTRUCTIONS } from "./server";
import { ToolFailure } from "./tools/define";
import { mcpUrls, sameResource } from "./urls";

describe("tokens", () => {
  it("generates high-entropy, prefixed secrets", () => {
    const a = generateSecret("pat");
    const b = generateSecret("pat");
    expect(a).toMatch(/^credo_pat_[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(secretKind(a)).toBe("pat");
    expect(secretKind(generateSecret("access"))).toBe("access");
    expect(secretKind(generateSecret("refresh"))).toBe("refresh");
    expect(secretKind(generateSecret("code"))).toBe("code");
  });

  it("rejects malformed secrets", () => {
    expect(secretKind("credo_pat_short")).toBeNull();
    expect(secretKind(`credo_pat_${"a".repeat(42)}!`)).toBeNull();
    expect(secretKind(`credo_xyz_${"a".repeat(43)}`)).toBeNull();
    expect(secretKind("")).toBeNull();
  });

  it("hashes with SHA-256 and compares in constant time", () => {
    const s = generateSecret("pat");
    expect(hashSecret(s)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSecret(s)).toBe(hashSecret(s));
    expect(hashesEqual(hashSecret(s), hashSecret(s))).toBe(true);
    expect(hashesEqual(hashSecret(s), hashSecret(`${s}x`))).toBe(false);
    expect(hashesEqual("", "")).toBe(false);
    expect(hashesEqual("ab", "abcd")).toBe(false);
  });

  it("parses bearer headers", () => {
    expect(bearerFrom("Bearer abc")).toBe("abc");
    expect(bearerFrom("bearer   abc ")).toBe("abc");
    expect(bearerFrom("Basic abc")).toBeNull();
    expect(bearerFrom("Bearer a b")).toBeNull();
    expect(bearerFrom(null)).toBeNull();
  });

  it("checks scopes", () => {
    expect(scopeAllows("read", "read")).toBe(true);
    expect(scopeAllows("read", "read_write")).toBe(false);
    expect(scopeAllows("read_write", "read_write")).toBe(true);
    expect(scopeAllows("read_write", "read")).toBe(true);
    expect(isMcpScope("read")).toBe(true);
    expect(isMcpScope("admin")).toBe(false);
  });
});

describe("oauth helpers", () => {
  it("maps OAuth scopes", () => {
    expect(scopeFromOauth("read")).toBe("read");
    expect(scopeFromOauth("read write")).toBe("read_write");
    expect(scopeFromOauth("write")).toBe("read_write");
    expect(scopeFromOauth(undefined)).toBe("read_write");
    expect(scopeFromOauth("admin")).toBeNull();
    expect(scopeToOauth("read_write")).toBe("read write");
  });

  it("restricts redirect URIs", () => {
    expect(redirectUriProblem("https://claude.ai/api/mcp/auth_callback")).toBeNull();
    expect(redirectUriProblem("http://localhost:6274/oauth/callback")).toBeNull();
    expect(redirectUriProblem("http://127.0.0.1:1234/cb")).toBeNull();
    expect(redirectUriProblem("com.example.app:/callback")).toBeNull();
    expect(redirectUriProblem("http://example.com/cb")).toMatch(/https/);
    expect(redirectUriProblem("javascript:alert(1)")).toMatch(/forbidden/);
    expect(redirectUriProblem("https://a.example/cb#frag")).toMatch(/fragment/);
    expect(redirectUriProblem("https://u:p@a.example/cb")).toMatch(/credentials/);
    expect(redirectUriProblem("myapp:/cb")).toMatch(/reverse-domain/);
    expect(redirectUriProblem("not a url")).toMatch(/absolute/);
  });

  it("matches redirect URIs exactly, ignoring only the loopback port", () => {
    expect(redirectUriMatches("https://a.example/cb", "https://a.example/cb")).toBe(true);
    expect(redirectUriMatches("https://a.example/cb", "https://a.example/cb2")).toBe(false);
    expect(redirectUriMatches("http://localhost:1000/cb", "http://localhost:2000/cb")).toBe(true);
    expect(redirectUriMatches("http://localhost:1000/cb", "http://localhost:2000/other")).toBe(false);
    expect(redirectUriMatches("http://localhost/cb", "http://127.0.0.1/cb")).toBe(false);
  });

  it("computes the RFC 7636 S256 challenge", () => {
    // RFC 7636 appendix B.
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("describes the resource and the authorization server", () => {
    const urls = mcpUrls(new Request("http://localhost:3202/api/mcp"));
    expect(protectedResourceMetadata(urls).resource).toBe(`${urls.origin}/api/mcp`);
    const as = authorizationServerMetadata(urls);
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(as.authorization_response_iss_parameter_supported).toBe(true);
    expect(as.issuer).toBe(urls.origin);
    expect(sameResource("https://x/api/mcp/", "https://x/api/mcp")).toBe(true);
  });

  it("compares PKCE verifiers in constant time and only on an exact match", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(pkceMatches(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true);
    expect(pkceMatches(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cN")).toBe(false);
    expect(pkceMatches(verifier, "short")).toBe(false);
    // `plain` (challenge = verifier) is never accepted.
    expect(pkceMatches(verifier, verifier)).toBe(false);
  });

  it("cleans attacker-controlled client names for the consent screen", () => {
    expect(cleanClientName("Claude")).toBe("Claude");
    // Bidi overrides and zero-width characters that disguise a name are removed.
    expect(cleanClientName("Cla‮edu‬")).toBe("Claedu");
    expect(cleanClientName("Cl​aude")).toBe("Claude");
    expect(cleanClientName("  Many\n\tspaces  ")).toBe("Many spaces");
    expect(cleanClientName("\u0000\u0007")).toBe(DEFAULT_CLIENT_NAME);
    expect(cleanClientName(undefined)).toBe(DEFAULT_CLIENT_NAME);
    expect([...cleanClientName("x".repeat(500))]).toHaveLength(60);
    // Markup stays inert text (React escapes it); nothing here is HTML.
    expect(cleanClientName("<img src=x onerror=alert(1)>")).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("days and time zones", () => {
  // 2026-11-27 23:30 UTC: already the 28th in Auckland, still the 27th in New York.
  const now = Date.UTC(2026, 10, 27, 23, 30);

  it("knows IANA zones", () => {
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Pacific/Auckland")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
  });

  it("computes today in the user's zone", () => {
    expect(todayIn(now, "Pacific/Auckland")).toBe("2026-11-28");
    expect(todayIn(now, "America/New_York")).toBe("2026-11-27");
    expect(todayIn(now, "UTC")).toBe("2026-11-27");
  });

  it("never calls the user's today 'in the future'", () => {
    expect(latestDay(now, "Pacific/Auckland")).toBe("2026-11-28");
    expect(latestDay(now, "America/New_York")).toBe("2026-11-27");
    // Without a zone, a day up to UTC+14 ahead of the server is accepted.
    expect(latestDay(now) >= "2026-11-28").toBe(true);
  });
});

describe("units and inputs", () => {
  it("converts weights and distances through the domain units", () => {
    expect(massToKg(225, "lb")).toBeCloseTo(102.058, 3);
    expect(mass(massToKg(225, "lb"), "lb")).toBe(225);
    expect(mass(100, "kg")).toBe(100);
    expect(mass(100, "lb")).toBe(220.5);
    expect(distanceToM(5, "km")).toBe(5000);
    expect(distanceToM(1, "mi")).toBeCloseTo(1609.3, 1);
  });

  it("parses dates and refuses the future", () => {
    const now = Date.parse("2026-11-27T15:00:00Z");
    expect(parseWhen(undefined, now)).toBe(now);
    expect(parseWhen("2026-11-27T07:30:00-05:00", now)).toBe(Date.parse("2026-11-27T12:30:00Z"));
    expect(() => parseWhen("2026-12-25T10:00:00Z", now)).toThrow(ToolFailure);
    expect(() => parseWhen("yesterday", now)).toThrow(/not a valid date/);
    expect(parseWhen("2026-11-20", now)).toBeLessThan(now);
  });

  it("pages and validates cursors", () => {
    const items = Array.from({ length: 5 }, (_, i) => i);
    expect(page(items, undefined, 2)).toEqual({ items: [0, 1], nextCursor: "2", total: 5 });
    expect(page(items, "4", 2)).toEqual({ items: [4], nextCursor: null, total: 5 });
    expect(() => page(items, "x", 2)).toThrow(ToolFailure);
    expect(() => dayRange("2026-11-10", "2026-11-01", Date.now(), 30)).toThrow(/after/);
  });

  it("suggests exercises for unknown ids", () => {
    expect(requireExercise("bench_press").id).toBe("bench_press");
    expect(() => requireExercise("bench_pres")).toThrow(/bench_press/);
  });

  it("formats", () => {
    expect([1, 2, 3, 11, 12, 13, 21, 72, 101].map(ordinal)).toEqual(["1st", "2nd", "3rd", "11th", "12th", "13th", "21st", "72nd", "101st"]);
    expect(groupLabels(["a", "a", "b", "a"])).toEqual(["a ×2", "b", "a"]);
  });
});

describe("tool definitions", () => {
  const input = (name: string) => z.object(ALL_TOOLS.find((t) => t.name === name)!.input);

  it("has unique names, descriptions and kinds", () => {
    const names = ALL_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of ALL_TOOLS) {
      expect(t.name).toMatch(/^[a-z_]+$/);
      expect(t.description.length).toBeGreaterThan(40);
    }
    expect(ALL_TOOLS.filter((t) => t.kind === "write").map((t) => t.name).sort()).toEqual(
      [
        "create_program",
        "delete_record",
        "import_history",
        "log_benchmark",
        "log_body_metric",
        "log_cardio_session",
        "log_protein",
        "log_workout",
        "set_active_program",
        "set_exercise_preference",
      ].sort(),
    );
  });

  it("never takes a user parameter", () => {
    for (const t of ALL_TOOLS) {
      for (const key of Object.keys(t.input)) expect(key, t.name).not.toMatch(/user|email|account/i);
    }
  });

  it("validates inputs", () => {
    expect(input("get_score_history").safeParse({ weeks: 12 }).success).toBe(true);
    expect(input("get_score_history").safeParse({ weeks: 0 }).success).toBe(false);
    expect(input("list_workouts").safeParse({ from: "2026-11-01", limit: 10 }).success).toBe(true);
    expect(input("list_workouts").safeParse({ from: "Nov 1" }).success).toBe(false);
    expect(input("list_workouts").safeParse({ limit: 500 }).success).toBe(false);
    expect(input("get_profile").safeParse({ unit: "stone" }).success).toBe(false);
    expect(input("search_exercises").safeParse({ muscle: "glutes", equipment: "dumbbell" }).success).toBe(true);
    expect(input("search_exercises").safeParse({ muscle: "wings" }).success).toBe(false);
    expect(input("get_protein").safeParse({ day: "2026-11-27" }).success).toBe(true);

    const workout = input("log_workout");
    expect(workout.safeParse({ exercises: [{ exercise_id: "bench_press", sets: [{ weight: 100, reps: 5 }] }] }).success).toBe(true);
    expect(workout.safeParse({ exercises: [] }).success).toBe(false);
    expect(workout.safeParse({ exercises: [{ exercise_id: "bench_press", sets: [{ weight: -5, reps: 5 }] }] }).success).toBe(false);
    expect(workout.safeParse({ exercises: [{ exercise_id: "bench_press", sets: [{ reps: 5, extra: 1 }] }] }).success).toBe(false);

    expect(input("log_cardio_session").safeParse({ type: "run", duration_min: 30 }).success).toBe(true);
    expect(input("log_cardio_session").safeParse({ type: "teleport", duration_min: 30 }).success).toBe(false);
    expect(input("log_protein").safeParse({ grams: 30 }).success).toBe(true);
    expect(input("log_protein").safeParse({ grams: 0 }).success).toBe(false);
    expect(input("log_protein").safeParse({ grams: 5000 }).success).toBe(false);
    expect(input("log_benchmark").safeParse({ benchmark_id: "back_squat", weight: 100, reps: 5 }).success).toBe(true);
    expect(input("log_benchmark").safeParse({ benchmark_id: "marathon" }).success).toBe(false);
    expect(input("log_body_metric").safeParse({ kind: "weight", value: 80 }).success).toBe(true);
    expect(input("log_body_metric").safeParse({ kind: "mood", value: 5 }).success).toBe(false);
    expect(input("set_exercise_preference").safeParse({ exercise_id: "squat", note: null }).success).toBe(true);
    expect(input("create_program").safeParse({ name: "P", days: [] }).success).toBe(false);
    expect(input("delete_record").safeParse({ kind: "profile", id: "me" }).success).toBe(false);
    expect(input("delete_record").safeParse({ kind: "workouts", id: "x" }).success).toBe(true);
  });

  it("instructions cover the pillars, units and protein-only nutrition", () => {
    expect(MCP_INSTRUCTIONS).toMatch(/strength 35%, cardio 35%, stability 15%, nutrition 15%/);
    expect(MCP_INSTRUCTIONS).toMatch(/SI/);
    expect(MCP_INSTRUCTIONS).toMatch(/protein only/);
  });
});

describe("without a database", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    resetEnvForTests();
  });

  it("answers 503 accounts_disabled and never crashes at import", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.BETTER_AUTH_SECRET;
    resetEnvForTests();
    const route = await import("@/app/api/mcp/route");
    const res = await route.POST(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${generateSecret("pat")}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(res.status).toBe(503);
    const token = await import("@/app/api/mcp/oauth/token/route");
    expect((await token.POST(new Request("http://localhost/api/mcp/oauth/token", { method: "POST" }))).status).toBe(503);
    const tokens = await import("@/app/api/mcp/tokens/route");
    expect((await tokens.GET(new Request("http://localhost/api/mcp/tokens"))).status).toBe(503);
    const meta = await import("@/app/.well-known/oauth-authorization-server/route");
    expect((await meta.GET(new Request("http://localhost/.well-known/oauth-authorization-server"))).status).toBe(200);
  });
});
