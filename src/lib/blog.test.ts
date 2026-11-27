import { describe, expect, it } from "vitest";
import {
  categoryCounts,
  formatDate,
  getAllPostMeta,
  getAllSlugs,
  getPostBySlug,
  getRelatedPosts,
} from "./blog";

describe("blog", () => {
  it("has 100 posts with unique slugs, newest first", () => {
    const slugs = getAllSlugs();
    expect(slugs).toHaveLength(100);
    expect(new Set(slugs).size).toBe(100);
    const dates = getAllPostMeta().map((p) => p.publishedAt);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it("never puts bodies or FAQs in post metadata", () => {
    for (const meta of getAllPostMeta()) {
      expect(meta).not.toHaveProperty("body");
      expect(meta).not.toHaveProperty("faqs");
    }
  });

  it("only links to posts that exist", () => {
    const slugs = new Set(getAllSlugs());
    for (const slug of slugs) {
      const body = getPostBySlug(slug)!.body;
      for (const m of body.matchAll(/href="\/blog\/([^"#?]+)"/g))
        expect(slugs, `${slug} → ${m[1]}`).toContain(m[1]);
    }
  });

  it("counts categories and finds related posts in the same category first", () => {
    const counts = categoryCounts();
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(100);
    const post = getAllPostMeta()[0]!;
    const related = getRelatedPosts(post, 3);
    expect(related).toHaveLength(3);
    expect(related.every((p) => p.slug !== post.slug)).toBe(true);
    expect(related[0]!.category).toBe(post.category);
  });

  it("formats dates without time zones", () => {
    expect(formatDate("2024-09-05")).toBe("September 5, 2024");
    expect(formatDate("2026-02-19", true)).toBe("Feb 19, 2026");
  });
});
