import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

/** Canonical links and structured data name the configured site, whatever it is. */

async function load(appUrl: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", appUrl);
  const [index, post, blog] = await Promise.all([import("./page"), import("./[slug]/page"), import("@/lib/blog")]);
  const slug = blog.getAllSlugs()[0]!;
  const props = () => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });
  const page = (await post.default(props())) as ReactElement<{ children: ReactElement<{ dangerouslySetInnerHTML: { __html: string } }>[] }>;
  const jsonLd = JSON.parse(page.props.children[0]!.props.dangerouslySetInnerHTML.__html) as { "@graph": Record<string, unknown>[] };
  return { slug, index: index.metadata, post: await post.generateMetadata(props()), article: jsonLd["@graph"][0]! };
}

describe("blog URLs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["https://credo.example/", "https://credo.example"],
    ["", "http://localhost:3000"],
  ])("NEXT_PUBLIC_APP_URL=%j → %s", async (configured, origin) => {
    const { slug, index, post, article } = await load(configured);
    const url = `${origin}/blog/${slug}`;
    expect(index.alternates?.canonical).toBe(`${origin}/blog`);
    expect(post.alternates?.canonical).toBe(url);
    expect(post.openGraph).toMatchObject({ url });
    expect(article).toMatchObject({
      "@type": "Article",
      image: `${origin}/opengraph-image`,
      author: { url: origin },
      publisher: { url: origin },
      mainEntityOfPage: { "@id": url },
    });
  });
});
