import { allPosts } from "@/content/blog";
import {
  BLOG_CATEGORIES,
  type BlogCategory,
  type BlogPost,
  type BlogPostMeta,
} from "@/content/blog/types";

/**
 * Server-only access to the 100 posts. Post bodies never leave the server: pages render them as
 * server components, and anything handed to the client gets `BlogPostMeta` at most.
 */

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://credo.fit").replace(/\/$/, "");
/** Canonical origin for posts. Always the public domain, whatever host serves the build. */
export const CANONICAL_ORIGIN = "https://credo.fit";

/**
 * The site-wide Open Graph image (src/app/opengraph-image.tsx). Pages that set their own
 * `openGraph` replace the inherited image list, so they list this one explicitly.
 */
export const OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Credo — Train for the body you want today, and need at 80.",
};

export { BLOG_CATEGORIES };
export type { BlogCategory, BlogPost, BlogPostMeta };

const bySlug = new Map(allPosts.map((p) => [p.slug, p]));

function toMeta(post: BlogPost): BlogPostMeta {
  return {
    slug: post.slug,
    title: post.title,
    description: post.description,
    category: post.category,
    publishedAt: post.publishedAt,
    updatedAt: post.updatedAt,
    readTime: post.readTime,
    keywords: post.keywords,
  };
}

/** All posts, newest first, without bodies. */
export function getAllPostMeta(): BlogPostMeta[] {
  return allPosts.map(toMeta);
}

export function getAllSlugs(): string[] {
  return allPosts.map((p) => p.slug);
}

export function getPostBySlug(slug: string): BlogPost | undefined {
  return bySlug.get(slug);
}

/** Up to `limit` other posts in the same category, newest first, topped up from other categories. */
export function getRelatedPosts(post: BlogPostMeta, limit = 3): BlogPostMeta[] {
  const same = allPosts.filter((p) => p.category === post.category && p.slug !== post.slug);
  const others = allPosts.filter((p) => p.category !== post.category);
  return [...same, ...others].slice(0, limit).map(toMeta);
}

export function categoryCounts(): Record<BlogCategory, number> {
  const counts = { strength: 0, stability: 0, cardio: 0, nutrition: 0, longevity: 0 };
  for (const p of allPosts) counts[p.category]++;
  return counts;
}

export function categoryLabel(category: BlogCategory): string {
  return BLOG_CATEGORIES.find((c) => c.key === category)?.label ?? category;
}

export function isBlogCategory(value: unknown): value is BlogCategory {
  return BLOG_CATEGORIES.some((c) => c.key === value);
}

/**
 * Token classes per category: `dot` for a small marker (data colour), `ink` for text.
 * Pillar categories use their pillar tokens; `longevity` is neutral.
 */
export const CATEGORY_STYLE: Record<BlogCategory, { dot: string; ink: string }> = {
  strength: { dot: "bg-strength", ink: "text-strength-ink" },
  cardio: { dot: "bg-cardio", ink: "text-cardio-ink" },
  stability: { dot: "bg-stability", ink: "text-stability-ink" },
  nutrition: { dot: "bg-nutrition", ink: "text-nutrition-ink" },
  longevity: { dot: "bg-text-3", ink: "text-text-2" },
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2024-09-05" → "September 5, 2024". Pure string work: no time zones, no clock. */
export function formatDate(iso: string, short = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const month = MONTHS[(m ?? 1) - 1] ?? "";
  return `${short ? month.slice(0, 3) : month} ${d}, ${y}`;
}
