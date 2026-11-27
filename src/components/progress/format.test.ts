import { describe, expect, it } from "vitest";
import { lbToKg } from "@/domain";
import { fmtMinutes, fmtRelativeDay, fmtSigned, fmtVolume, greeting } from "./format";

const NOW = new Date(2026, 10, 27, 15).getTime(); // Friday

describe("format", () => {
  it("relative days", () => {
    expect(fmtRelativeDay(new Date(2026, 10, 27, 7).getTime(), NOW)).toBe("Today");
    expect(fmtRelativeDay(new Date(2026, 10, 26, 7).getTime(), NOW)).toBe("Yesterday");
    expect(fmtRelativeDay(new Date(2026, 10, 23, 7).getTime(), NOW)).toBe("Monday");
    expect(fmtRelativeDay(new Date(2026, 10, 10, 7).getTime(), NOW)).toBe("10 Nov");
    expect(fmtRelativeDay(new Date(2025, 10, 10, 7).getTime(), NOW)).toBe("10 Nov 2025");
  });
  it("minutes, volume, signed", () => {
    expect(fmtMinutes(45 * 60)).toBe("45 min");
    expect(fmtMinutes(65 * 60)).toBe("1 h 05 min");
    expect(fmtVolume(lbToKg(12450), "lb")).toBe("12,450 lb");
    expect(fmtSigned(3)).toBe("+3");
    expect(fmtSigned(-2)).toBe("−2");
    expect(fmtSigned(0.2)).toBe("0");
    expect(fmtSigned(-1.25, 1)).toBe("−1.3");
  });
  it("greets by time of day", () => {
    expect(greeting(new Date(2026, 0, 1, 8).getTime())).toBe("Good morning");
    expect(greeting(new Date(2026, 0, 1, 14).getTime())).toBe("Good afternoon");
    expect(greeting(new Date(2026, 0, 1, 21).getTime())).toBe("Good evening");
  });
});
