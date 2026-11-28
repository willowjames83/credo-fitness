import { describe, expect, it } from "vitest";
import { keyboardInset } from "./keyboard-inset";

describe("keyboardInset", () => {
  it("is the part of the layout viewport the keyboard covers", () => {
    // iPhone 390×844, keyboard up: the visible part is 508 px tall from the top.
    expect(keyboardInset(844, { height: 508, offsetTop: 0 })).toBe(336);
    // The visible part scrolled down inside the layout viewport.
    expect(keyboardInset(844, { height: 508, offsetTop: 120 })).toBe(216);
  });

  it("ignores toolbars, rounding and missing support", () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(844, { height: 790, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(844, { height: 843.6, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(844, null)).toBe(0);
  });
});
