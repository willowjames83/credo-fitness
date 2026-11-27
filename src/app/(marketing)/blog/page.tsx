import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BlogCard, CategoryTag } from "@/components/marketing/blog-card";
import { BlogFilter, type BlogFilterOption } from "@/components/marketing/blog-filter";
import { Container } from "@/components/marketing/section";
import {
  BLOG_CATEGORIES,
  CATEGORY_STYLE,
  OG_IMAGE,
  categoryCounts,
  formatDate,
  getAllPostMeta,
} from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Science-backed training for people who want to be strong, active and metabolically healthy at 80. Strength, cardio, stability and protein, explained plainly.",
  alternates: { canonical: "https://credo.fit/blog" },
  openGraph: {
    title: "The Credo Blog",
    description: "Science-backed training for a long, capable life.",
    url: "/blog",
    type: "website",
    images: [OG_IMAGE],
  },
};

export default function BlogIndex() {
  const posts = getAllPostMeta();
  const counts = categoryCounts();
  const [featured, ...rest] = posts;
  const options: BlogFilterOption[] = [
    { key: "all", label: "All", count: posts.length },
    ...BLOG_CATEGORIES.map((c) => ({
      key: c.key,
      label: c.label,
      count: counts[c.key],
      dot: CATEGORY_STYLE[c.key].dot,
    })),
  ];

  return (
    <Container className="pt-14 pb-24 md:pt-24 md:pb-32">
      <header className="max-w-3xl">
        <p className="mk-enter label-caps text-text-3">The Credo Blog</p>
        <h1
          className="mk-enter mt-5 font-display display-tight text-44 text-text text-balance md:text-72"
          style={{ "--d": "60ms" } as React.CSSProperties}
        >
          Training for a long, capable life.
        </h1>
        <p
          className="mk-enter mt-6 max-w-2xl text-17 text-text-2 text-pretty"
          style={{ "--d": "120ms" } as React.CSSProperties}
        >
          Strength, cardio, stability and protein, explained plainly. What the research says, what
          it doesn&apos;t, and how to put it into a week of training.
        </p>
      </header>

      <div className="mt-12 md:mt-16">
        <BlogFilter options={options}>
          {featured ? (
            <article
              data-featured
              className="group relative mt-10 grid gap-6 rounded-sheet border border-border bg-surface p-6 sm:p-8 md:grid-cols-[1.4fr_1fr] md:gap-12 md:p-10"
            >
              <div>
                <div className="flex items-center gap-3">
                  <span className="label-caps text-text-3">Latest</span>
                  <CategoryTag category={featured.category} />
                </div>
                <h2 className="mt-5 font-display display-tight text-30 text-text text-balance md:text-44">
                  <Link
                    href={`/blog/${featured.slug}`}
                    className="decoration-1 underline-offset-4 group-hover:underline after:absolute after:inset-0 after:content-['']"
                  >
                    {featured.title}
                  </Link>
                </h2>
              </div>
              <div className="flex flex-col justify-end">
                <p className="text-17 text-text-2 text-pretty">{featured.description}</p>
                <p className="mt-6 flex items-center gap-2 text-15 font-semibold text-text">
                  Read the article{" "}
                  <ArrowRight
                    aria-hidden
                    className="size-4 transition-transform group-hover:translate-x-0.5"
                  />
                </p>
                <p className="mt-2 text-13 text-text-3">
                  <time dateTime={featured.publishedAt}>{formatDate(featured.publishedAt)}</time> ·{" "}
                  {featured.readTime} min read
                </p>
              </div>
            </article>
          ) : null}

          <div className="mt-12 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {featured ? <BlogCard post={featured} data-featured-copy /> : null}
            {rest.map((post) => (
              <BlogCard key={post.slug} post={post} />
            ))}
          </div>
        </BlogFilter>
      </div>
    </Container>
  );
}
