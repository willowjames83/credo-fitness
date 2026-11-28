import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown, toPlainText } from "./markdown";

describe("parseMarkdown", () => {
  it("parses paragraphs, lists and headings", () => {
    const blocks = parseMarkdown("Hello **there**.\nSecond line\n\n- one\n- two *now*\n\n1. first\n2. second\n\n## Plan");
    expect(blocks.map((b) => b.type)).toEqual(["p", "ul", "ol", "h"]);
    const p = blocks[0]!;
    expect(p.type === "p" && p.lines).toHaveLength(2);
    expect(parseInline("Hello **there**.")).toEqual([
      { type: "text", text: "Hello " },
      { type: "strong", children: [{ type: "text", text: "there" }] },
      { type: "text", text: "." },
    ]);
  });

  it("never produces HTML and leaves unfinished syntax as text", () => {
    const blocks = parseMarkdown("<script>alert(1)</script> **unfinished");
    expect(blocks).toEqual([
      { type: "p", lines: [[{ type: "text", text: "<script>alert(1)</script> **unfinished" }]] },
    ]);
  });

  it("does not treat multiplication or snake_case as emphasis", () => {
    expect(parseInline("3 * 8 reps and side_plank_hold")).toEqual([{ type: "text", text: "3 * 8 reps and side_plank_hold" }]);
    expect(parseInline("`code` and _em_")).toEqual([
      { type: "code", text: "code" },
      { type: "text", text: " and " },
      { type: "em", children: [{ type: "text", text: "em" }] },
    ]);
  });

  it("keeps the numbering start", () => {
    const [ol] = parseMarkdown("3. third\n4. fourth");
    expect(ol).toMatchObject({ type: "ol", start: 3 });
  });

  it("copies as plain text", () => {
    expect(toPlainText("## Hi\n**Bold** and `x`")).toBe("Hi\nBold and x");
  });
});
