// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROWTH_SOURCES, countOnce, landingOf, normalizeSource, resetGrowthForTests, sourceOf } from "./growth";

describe("sources", () => {
  it.each([
    [undefined, "direct"],
    ["", "direct"],
    [" Reddit ", "reddit"],
    ["twitter", "x"],
    ["HN", "hackernews"],
    ["chatgpt.com", "chatgpt"],
    ["https://www.google.co.uk/", "google"],
    ["https://www.google.com/search?q=a", "google"],
    ["https://mail.google.com/mail/u/0/", "email"],
    ["android-app://com.google.android.googlequicksearchbox/", "google"],
    ["https://t.co/abc", "x"],
    ["https://old.reddit.com/r/fitness", "reddit"],
    ["https://l.instagram.com/?u=x", "instagram"],
    ["https://someone.substack.com/p/a", "substack"],
    ["https://news.ycombinator.com/item?id=1", "hackernews"],
    ["https://claude.ai:443/chat/1", "claude"],
    // Look-alikes and names we have no entry for.
    ["https://netflix.com/", "referral"],
    ["https://google.com.evil.example/", "referral"],
    ["https://some-gym.example/links", "referral"],
    ["spring_campaign", "other"],
    ["constructor", "other"],
  ])("%s → %s", (raw, source) => expect(normalizeSource(raw)).toBe(source));

  it("keeps every known name, so normalizing twice changes nothing", () => {
    for (const s of GROWTH_SOURCES) expect(normalizeSource(s)).toBe(s);
  });

  it("prefers utm_source, then the referring site, then direct", () => {
    const at = (search: string, referrer: string) => sourceOf({ search, referrer, host: "credo.example" });
    expect(at("?utm_source=newsletter&utm_medium=email", "https://www.google.com/")).toBe("newsletter");
    expect(at("?utm_source=", "https://www.google.com/")).toBe("google");
    expect(at("", "https://credo.example/blog")).toBe("direct");
    expect(at("", "")).toBe("direct");
  });
});

it.each([
  ["/", "home"],
  ["/blog", "blog"],
  ["/blog/zone-2", "zone-2"],
  ["/fitness-test", "fitness-test"],
  ["/s/abc123", "share"],
  ["/app/you/plan", "app"],
  ["/privacy", "other"],
])("landing of %s is %s", (path, landing) => expect(landingOf(path)).toBe(landing));

describe("countOnce", () => {
  const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  const sent = () => send.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as Record<string, string>);
  const settle = () => new Promise((r) => setTimeout(r));
  const nav = (key: string, value: unknown) => Object.defineProperty(navigator, key, { value, configurable: true });

  beforeEach(() => {
    localStorage.clear();
    resetGrowthForTests();
    send.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", send);
    window.history.replaceState(null, "", "/blog/zone-2?utm_source=reddit");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const key of ["onLine", "doNotTrack", "globalPrivacyControl"]) Reflect.deleteProperty(navigator, key);
  });

  it("sends an event once, now and after a reload", async () => {
    countOnce("landing_viewed");
    countOnce("landing_viewed");
    await settle();
    resetGrowthForTests();
    countOnce("landing_viewed");
    expect(sent()).toEqual([{ event: "landing_viewed", source: "reddit", landing: "zone-2" }]);
    expect(send.mock.calls[0]![1]).toMatchObject({ method: "POST", keepalive: true, credentials: "omit" });
  });

  it("keeps the first visit's source and page for later events", () => {
    countOnce("landing_viewed");
    window.history.replaceState(null, "", "/app?utm_source=google");
    countOnce("app_opened");
    expect(sent()[1]).toEqual({ event: "app_opened", source: "reddit", landing: "zone-2" });
  });

  it("tries again on a later page load, not in a loop, when the request fails", async () => {
    send.mockRejectedValueOnce(new TypeError("network"));
    countOnce("app_opened");
    await settle();
    countOnce("app_opened");
    expect(send).toHaveBeenCalledTimes(1);
    resetGrowthForTests();
    send.mockResolvedValueOnce(new Response(null, { status: 500 }));
    countOnce("app_opened");
    await settle();
    resetGrowthForTests();
    countOnce("app_opened");
    await settle();
    resetGrowthForTests();
    countOnce("app_opened");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("waits while offline without using up the count", () => {
    nav("onLine", false);
    countOnce("app_opened");
    expect(send).not.toHaveBeenCalled();
    nav("onLine", true);
    countOnce("app_opened");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["doNotTrack", "1"],
    ["globalPrivacyControl", true],
  ])("sends and remembers nothing with %s", (key, value) => {
    nav(key, value);
    countOnce("landing_viewed");
    expect(send).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it("does nothing without storage, and never throws", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(() => countOnce("landing_viewed")).not.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});
