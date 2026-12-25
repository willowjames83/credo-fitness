// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConnectionsScreen } from "./connections-screen";

vi.mock("@/lib/features", () => ({ useFeatures: () => ({ accounts: true, ai: true, billing: false, loading: false }) }));
vi.mock("@/data/sync/auth-client", () => ({ getSession: async () => ({ ok: true, user: { id: "u1" } }) }));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  listConnections: async () => ({ ok: true, tokens: [], connections: [], mcpAllowed: true }),
}));

afterEach(cleanup);

it("tells people to connect Claude to the address they are using", async () => {
  render(<ConnectionsScreen />);
  expect((await screen.findByLabelText("server URL")).textContent).toBe(`${window.location.origin}/api/mcp`);
});
