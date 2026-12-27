// @vitest-environment happy-dom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrengthWheel, type WheelSegment } from "./strength-wheel";

afterEach(cleanup);

const SEGMENTS: WheelSegment[] = [
  { key: "pull", label: "Pull", weight: 0.6, value: 80, description: "Pull, 80th percentile" },
  { key: "grip", label: "Grip", weight: 0.4, value: null, description: "Grip, no result yet" },
];

function Wheel({ score = 66 as number | null, ring = 100 as number | null }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <StrengthWheel
      score={score}
      ring={ring}
      segments={SEGMENTS}
      selected={selected}
      onSelect={setSelected}
      label="Strength score: 66"
    />
  );
}

describe("StrengthWheel", () => {
  it("is a named group with one button per movement, measured or not", () => {
    render(<Wheel />);
    const group = screen.getByRole("group", { name: "Strength score: 66" });
    expect(group.textContent).toContain("66");
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Pull, 80th percentile",
      "Grip, no result yet",
    ]);
  });

  it("selects one wedge at a time; tapping it again lets go", () => {
    render(<Wheel />);
    const [pull, grip] = screen.getAllByRole("button");
    fireEvent.click(pull!);
    expect(pull!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(grip!);
    expect([pull, grip].map((b) => b!.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    fireEvent.click(grip!);
    expect(grip!.getAttribute("aria-pressed")).toBe("false");
  });

  it("shows a dash with no score, and no ring when consistency does not count", () => {
    const { container, rerender } = render(<Wheel score={null} ring={null} />);
    expect(container.textContent).toContain("—");
    expect(container.querySelector("circle")).toBeNull();
    rerender(<Wheel ring={40} />);
    expect(container.querySelector("circle")).not.toBeNull();
  });
});
