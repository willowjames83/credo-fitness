export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  category: "strength" | "stability" | "cardio" | "nutrition" | "longevity";
  publishedAt: string;
  updatedAt: string;
  readTime: number;
  keywords: string[];
  body: string;
  faqs: { question: string; answer: string }[];
}

export type BlogCategory = BlogPost["category"];

/** Everything about a post except its body and FAQs: what lists and cards need. */
export type BlogPostMeta = Omit<BlogPost, "body" | "faqs">;

/**
 * Categories in display order. Colours are not stored here: they come from the pillar tokens
 * (see `CATEGORY_STYLE` in `src/lib/blog.ts`); `longevity` uses the neutral text tokens.
 */
export const BLOG_CATEGORIES: { key: BlogCategory; label: string }[] = [
  { key: "strength", label: "Strength" },
  { key: "cardio", label: "Cardio" },
  { key: "stability", label: "Stability" },
  { key: "nutrition", label: "Nutrition" },
  { key: "longevity", label: "Longevity" },
];
