import { afterEach, describe, expect, it, vi } from "vitest";
import { getEnv } from "./env";

describe("CREDO_BILLING_LAUNCHED_AT", () => {
  afterEach(() => vi.restoreAllMocks());
  const parse = (v: string | undefined) => getEnv({ CREDO_BILLING_LAUNCHED_AT: v }).CREDO_BILLING_LAUNCHED_AT;

  it.each([
    ["2027-01-10", Date.UTC(2027, 0, 10)],
    ["2027-01-10T09:30", Date.UTC(2027, 0, 10, 9, 30)],
    ["2027-01-10T09:30:15", Date.UTC(2027, 0, 10, 9, 30, 15)],
    ["2027-01-10T09:30Z", Date.UTC(2027, 0, 10, 9, 30)],
    ["2027-01-10T09:30:00.000Z", Date.UTC(2027, 0, 10, 9, 30)],
    ["2027-01-10T09:30-05:00", Date.UTC(2027, 0, 10, 14, 30)],
  ])("%s parses, in UTC unless it says otherwise", (value, ms) => {
    expect(parse(value)).toBe(ms);
  });

  it("is unset when missing or empty", () => {
    expect(parse(undefined)).toBeUndefined();
    expect(parse(" ")).toBeUndefined();
  });

  it.each(["soon", "10/01/2027", "2027-02-30", "1799539200000"])("ignores %s, by name, and keeps the rest", (value) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const env = getEnv({ CREDO_BILLING_LAUNCHED_AT: value, ANTHROPIC_API_KEY: "k" });
    expect(env.CREDO_BILLING_LAUNCHED_AT).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBe("k");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("CREDO_BILLING_LAUNCHED_AT"));
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining(value));
  });
});
