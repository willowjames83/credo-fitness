import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { siteOrigin, vercelOrigin } from "./site-origin";
import { getEnv, resetEnvForTests } from "./env";
import { createCredoMcpServer } from "./mcp/server";

describe("vercelOrigin", () => {
  it("is undefined off Vercel", () => {
    expect(vercelOrigin({})).toBeUndefined();
    expect(vercelOrigin({ VERCEL_URL: "x.vercel.app" })).toBeUndefined();
  });

  it("uses the production domain in production", () => {
    expect(
      vercelOrigin({
        VERCEL: "1",
        VERCEL_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "credo.example",
        VERCEL_URL: "credo-abc123.vercel.app",
      }),
    ).toBe("https://credo.example");
  });

  it("falls back to the deployment address when production has no domain yet", () => {
    expect(vercelOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: "credo-abc123.vercel.app" })).toBe(
      "https://credo-abc123.vercel.app",
    );
  });

  it("uses the branch address on a preview, never the production domain", () => {
    expect(
      vercelOrigin({
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_PROJECT_PRODUCTION_URL: "credo.example",
        VERCEL_BRANCH_URL: "credo-git-fix.vercel.app",
        VERCEL_URL: "credo-abc123.vercel.app",
      }),
    ).toBe("https://credo-git-fix.vercel.app");
  });

  it("ignores a value that is not a bare host", () => {
    expect(vercelOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "bad host!" })).toBeUndefined();
    expect(vercelOrigin({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "https://credo.example/x" })).toBe(
      "https://credo.example",
    );
  });
});

describe("siteOrigin", () => {
  const vercel = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "credo.example" };

  it("prefers the configured address", () => {
    expect(siteOrigin({ ...vercel, NEXT_PUBLIC_APP_URL: "https://app.credo.example" })).toBe("https://app.credo.example");
  });

  it("treats an empty configured address as unset", () => {
    expect(siteOrigin({ ...vercel, NEXT_PUBLIC_APP_URL: " " })).toBe("https://credo.example");
    expect(siteOrigin({})).toBeUndefined();
  });
});

describe("getEnv on Vercel", () => {
  it("fills the app URL from the host when none is configured", () => {
    expect(getEnv({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "credo.example" }).NEXT_PUBLIC_APP_URL).toBe(
      "https://credo.example",
    );
  });

  it("keeps the configured app URL", () => {
    expect(
      getEnv({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "credo.example", NEXT_PUBLIC_APP_URL: "https://app.credo.example" })
        .NEXT_PUBLIC_APP_URL,
    ).toBe("https://app.credo.example");
  });

  it("stays unset off Vercel", () => {
    expect(getEnv({}).NEXT_PUBLIC_APP_URL).toBeUndefined();
  });
});

describe("the MCP server's website", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvForTests();
  });

  async function websiteUrl(appUrl: string, origin?: string) {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", appUrl);
    resetEnvForTests();
    const server = createCredoMcpServer({ kind: "pat", principal: "pat:t", userId: "u", scope: "read", label: "t" }, 0, origin);
    const client = new Client({ name: "test", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const url = client.getServerVersion()?.websiteUrl;
    await client.close();
    return url;
  }

  it("is the origin that served the request, else the configured one, else the local address", async () => {
    expect(await websiteUrl("https://credo.example", "https://preview.credo.example")).toBe("https://preview.credo.example");
    expect(await websiteUrl("https://credo.example")).toBe("https://credo.example");
    expect(await websiteUrl("")).toBe("http://localhost:3000");
  });
});

describe("no hard-coded domain", () => {
  // A real company's live website, not ours: every address comes from the configured origin.
  const OTHER_COMPANY = ["credo", "fit"].join(".");

  it("no file under src names it", () => {
    const src = fileURLToPath(new URL("..", import.meta.url));
    const files = readdirSync(src, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    expect(files.length).toBeGreaterThan(100);
    const hits = files.map((f) => join(f.parentPath, f.name)).filter((f) => readFileSync(f, "utf8").toLowerCase().includes(OTHER_COMPANY));
    expect(hits.map((f) => f.slice(src.length))).toEqual([]);
  });
});
