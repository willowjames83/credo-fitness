import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { BlogCard, CategoryTag } from "@/components/marketing/blog-card";
import { Container } from "@/components/marketing/section";
import { Button } from "@/components/ui/button";
import {
  CANONICAL_ORIGIN,
  OG_IMAGE,
  categoryLabel,
  formatDate,
  getAllSlugs,
  getPostBySlug,
  getRelatedPosts,
} from "@/lib/blog";

/*
 * Every post is prerendered from generateStaticParams, so navigations to real posts are static.
 * Only an unknown slug renders at request time (to a 404), which is allowed to block.
 */
export const instant = false;

export function generateStaticParams() {
  return getAllSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) return {};
  const url = `${CANONICAL_ORIGIN}/blog/${post.slug}`;
  return {
    title: post.title,
    description: post.description,
    keywords: post.keywords,
    authors: [{ name: "Credo Team" }],
    alternates: { canonical: url },
    openGraph: {
      title: post.title,
      description: post.description,
      type: "article",
      url,
      siteName: "Credo",
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: ["Credo Team"],
      section: categoryLabel(post.category),
      tags: post.keywords,
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.description,
      images: [OG_IMAGE],
    },
  };
}

/** Long-form typography for the HTML post bodies: ~68 characters per line, 17/28. */
const PROSE = [
  "text-17 leading-[1.7] text-text-2",
  "[&>p]:mt-6 [&>p:first-child]:mt-0 [&>p:first-child]:text-text",
  "[&_h2]:mt-14 [&_h2]:mb-0 [&_h2]:font-display [&_h2]:text-30 [&_h2]:leading-[1.15] [&_h2]:tracking-[-0.01em] [&_h2]:text-text [&_h2]:text-balance",
  "[&_h3]:mt-10 [&_h3]:text-17 [&_h3]:font-semibold [&_h3]:text-text",
  "[&_h2+p]:mt-4 [&_h3+p]:mt-3",
  "[&_strong]:font-semibold [&_strong]:text-text [&_em]:italic",
  "[&_a]:text-text [&_a]:underline [&_a]:decoration-border-strong [&_a]:decoration-1 [&_a]:underline-offset-[3px] [&_a:hover]:decoration-text",
  "[&_ul]:mt-6 [&_ul]:space-y-2 [&_ul]:pl-5 [&_ul]:list-disc [&_li]:pl-1 [&_li::marker]:text-text-3",
  "[&_ol]:mt-6 [&_ol]:space-y-2 [&_ol]:pl-5 [&_ol]:list-decimal",
  "[&_blockquote]:mt-8 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-5 [&_blockquote]:font-display [&_blockquote]:text-22 [&_blockquote]:text-text",
].join(" ");

function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}

export default async function BlogPost({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) notFound();

  const url = `${CANONICAL_ORIGIN}/blog/${post.slug}`;
  const related = getRelatedPosts(post, 3);
  const updated = post.updatedAt !== post.publishedAt;

  const structured = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: post.title,
        description: post.description,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        keywords: post.keywords.join(", "),
        articleSection: categoryLabel(post.category),
        image: `${CANONICAL_ORIGIN}${OG_IMAGE.url}`,
        author: { "@type": "Organization", name: "Credo", url: CANONICAL_ORIGIN },
        publisher: { "@type": "Organization", name: "Credo", url: CANONICAL_ORIGIN },
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
      },
      ...(post.faqs.length > 0
        ? [
            {
              "@type": "FAQPage",
              mainEntity: post.faqs.map((faq) => ({
                "@type": "Question",
                name: faq.question,
                acceptedAnswer: { "@type": "Answer", text: faq.answer },
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Container className="pt-10 pb-24 md:pt-16 md:pb-32">
        <article className="mx-auto max-w-[42rem]">
          <Link
            href="/blog"
            className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-control px-1 text-15 text-text-2 transition-colors hover:text-text"
          >
            <ArrowLeft aria-hidden className="size-4" /> Blog
          </Link>

          <header className="mt-8 md:mt-12">
            <CategoryTag category={post.category} />
            <h1 className="mt-5 font-display display-tight text-44 text-text text-balance">
              {post.title}
            </h1>
            <p className="mt-6 text-17 text-text-2 text-pretty md:text-22 md:leading-[1.45]">
              {post.description}
            </p>
            <p className="mt-8 flex flex-wrap gap-x-2 border-y border-border py-4 text-13 text-text-3">
              <span className="text-text-2">Credo Team</span>
              <span aria-hidden>·</span>
              <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
              {updated ? (
                <>
                  <span aria-hidden>·</span>
                  <span>
                    Updated <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time>
                  </span>
                </>
              ) : null}
              <span aria-hidden>·</span>
              <span>{post.readTime} min read</span>
            </p>
          </header>

          <div className={`mt-10 ${PROSE}`} dangerouslySetInnerHTML={{ __html: post.body }} />

          {post.faqs.length > 0 ? (
            <section aria-labelledby="faq" className="mt-16 border-t border-border pt-10">
              <h2 id="faq" className="font-display display-tight text-30 text-text">
                Frequently asked questions
              </h2>
              <div className="mt-6 divide-y divide-border border-y border-border">
                {post.faqs.map((faq) => (
                  <details key={faq.question} className="mk-faq group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-17 font-semibold text-text">
                      <h3>{faq.question}</h3>
                      <Plus
                        aria-hidden
                        className="mk-faq-icon size-5 shrink-0 text-text-3 transition-transform duration-200"
                      />
                    </summary>
                    <p className="pb-5 text-15 leading-[1.7] text-text-2">{faq.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          <p className="mt-10 text-13 text-text-3">
            This article is for general education, not medical advice. Talk to a qualified clinician
            before starting a new exercise or nutrition programme, especially if you have a health
            condition.
          </p>

          <aside className="mt-14 flex flex-col items-start gap-6 rounded-sheet border border-border bg-surface p-6 sm:p-8">
            <CredoMark size={32} />
            <div>
              <p className="font-display display-tight text-30 text-text text-balance">
                Train for the body you want today, and need at 80.
              </p>
              <p className="mt-3 text-15 text-text-2">
                Strength, cardio, stability and protein, programmed and scored in one app. Free to
                start, nothing to download.
              </p>
            </div>
            <Button href="/app" variant="ember" size="lg" trailingIcon={<ArrowRight />}>
              Start free
            </Button>
          </aside>
        </article>

        {related.length > 0 ? (
          <section aria-labelledby="related" className="mx-auto mt-24 max-w-[1200px]">
            <h2 id="related" className="label-caps text-text-3">
              Keep reading
            </h2>
            <div className="mt-6 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p) => (
                <BlogCard key={p.slug} post={p} headingLevel="h3" />
              ))}
            </div>
          </section>
        ) : null}
      </Container>
    </>
  );
}
