// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Disclosure } from "./disclosure";

afterEach(cleanup);

describe("Disclosure", () => {
  it("is a real button that toggles aria-expanded and renders its content only when open", () => {
    render(
      <Disclosure title="Weekly volume" value="42 hard sets">
        <p>Table</p>
      </Disclosure>,
    );
    const button = screen.getByRole("button", { name: /Weekly volume/ });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Table")).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const content = screen.getByText("Table").parentElement!;
    expect(button.getAttribute("aria-controls")).toBe(content.id);
    fireEvent.click(button);
    expect(screen.queryByText("Table")).toBeNull();
  });

  it("can start open and be controlled", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <Disclosure title="Details" variant="quiet" open={false} onOpenChange={onOpenChange}>
        <p>More</p>
      </Disclosure>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText("More")).toBeNull();
    rerender(
      <Disclosure title="Details" variant="quiet" open onOpenChange={onOpenChange}>
        <p>More</p>
      </Disclosure>,
    );
    expect(screen.getByText("More")).toBeTruthy();
    cleanup();
    render(
      <Disclosure title="Day 1" variant="card" defaultOpen>
        <p>Squat</p>
      </Disclosure>,
    );
    expect(screen.getByRole("button", { name: "Day 1" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Squat")).toBeTruthy();
  });
});
