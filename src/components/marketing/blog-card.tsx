import Link from "next/link";
import { cn } from "@/lib/cn";
import { CATEGORY_STYLE, categoryLabel, formatDate, type BlogPostMeta } from "@/lib/blog";

export function CategoryTag({
  category,
  className,
}: {
  category: BlogPostMeta["category"];
  className?: string;
}) {
  const style = CATEGORY_STYLE[category];
  return (
    <span className={cn("inline-flex items-center gap-2 label-caps", style.ink, className)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", style.dot)} />
      {categoryLabel(category)}
    </span>
  );
}

/** A post in a list: category, serif title, date and read time (the summary is on the post). */
export function BlogCard({
  post,
  className,
  headingLevel = "h2",
  ...data
}: {
  post: BlogPostMeta;
  className?: string;
  headingLevel?: "h2" | "h3";
} & Record<`data-${string}`, string | boolean | undefined>) {
  const Heading = headingLevel;
  return (
    <article
      {...data}
      data-category={post.category}
      className={cn("group relative flex flex-col border-t border-border pt-5", className)}
    >
      <p className="flex flex-wrap items-center gap-x-3 text-13 text-text-3">
        <CategoryTag category={post.category} />
        <span>
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, true)}</time>
          <span aria-hidden> · </span>
          {post.readTime} min read
        </span>
      </p>
      <Heading className="mt-3 font-display display-tight text-22 leading-[1.15] text-text text-balance sm:text-30 sm:leading-[1.1]">
        <Link
          href={`/blog/${post.slug}`}
          className="underline-offset-4 decoration-1 group-hover:underline after:absolute after:inset-0 after:content-['']"
        >
          {post.title}
        </Link>
      </Heading>
    </article>
  );
}
