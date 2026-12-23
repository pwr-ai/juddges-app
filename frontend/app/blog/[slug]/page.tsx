import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Calendar, Clock, Eye, User } from "lucide-react";
import { cache } from "react";

import { BlogPostCard } from "@/components/blog/blog-post-card";
import { MarkdownRenderer } from "@/components/blog/markdown-renderer";
import { Headline } from "@/components/editorial";
import {
  loadPublicBlogPost,
  type PublicBlogPost,
} from "@/lib/blog/public-api";
import { normalizeBlogImageSource } from "@/lib/blog/image-policy";
import type { BlogPost } from "@/types/blog";

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

// Next invokes metadata and the page within one server request. React cache
// keeps both consumers on the same validated upstream snapshot while the
// underlying backend fetch remains explicitly no-store.
const getPublicBlogPost = cache(loadPublicBlogPost);

function formatDate(value?: string | null): string {
  if (!value) return "Publication date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Publication date unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function toBlogPost(post: PublicBlogPost): BlogPost {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    content: post.content ?? undefined,
    featured_image: post.featured_image ?? undefined,
    author: {
      name: post.author.name,
      avatar: post.author.avatar ?? undefined,
      title: post.author.title,
    },
    status: "published",
    published_at: post.published_at ?? undefined,
    created_at: post.created_at,
    updated_at: post.updated_at,
    tags: post.tags,
    category: post.category,
    read_time: post.read_time ?? undefined,
    views: post.views,
    likes: post.likes_count,
    ai_summary: post.ai_summary ?? undefined,
  };
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublicBlogPost(slug);
  if (!post) return { title: "Article not found" };
  const featuredImage = normalizeBlogImageSource(post.featured_image);

  return {
    title: post.title,
    description: post.excerpt,
    openGraph: {
      type: "article",
      title: post.title,
      description: post.excerpt,
      publishedTime: post.published_at ?? undefined,
      modifiedTime: post.updated_at,
      images: featuredImage ? [featuredImage] : undefined,
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = await getPublicBlogPost(slug);
  if (!post) notFound();
  const featuredImage = normalizeBlogImageSource(post.featured_image);

  return (
    <div className="min-h-screen w-full bg-background py-8 lg:py-12">
      <article className="mx-auto flex w-full max-w-3xl flex-col px-6 lg:px-8">
        <Link
          href="/blog"
          className="-ml-2 inline-flex h-8 items-center gap-1.5 self-start rounded-md px-2 text-sm text-ink-soft transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span aria-hidden>←</span> All posts
        </Link>

        <header className="mt-6 flex flex-col gap-3">
          <p className="text-[13px] font-medium text-ink-soft">{post.category}</p>
          <Headline as="h1" size="lg">
            {post.title}
          </Headline>
          <p className="text-lg leading-7 text-ink-soft">
            {post.excerpt}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-border py-3 text-sm tabular-nums text-ink-soft">
            <span className="flex items-center gap-2">
              <User aria-hidden="true" className="size-4 text-ink-muted" />
              {post.author.name}
              {post.author.title ? ` · ${post.author.title}` : ""}
            </span>
            <span className="flex items-center gap-2">
              <Calendar aria-hidden="true" className="size-4 text-ink-muted" />
              {formatDate(post.published_at)}
            </span>
            {post.read_time ? (
              <span className="flex items-center gap-2">
                <Clock aria-hidden="true" className="size-4 text-ink-muted" />
                {post.read_time} min read
              </span>
            ) : null}
            <span className="flex items-center gap-2">
              <Eye aria-hidden="true" className="size-4 text-ink-muted" />
              {post.views.toLocaleString("en-GB")} views
            </span>
          </div>
        </header>

        {featuredImage ? (
          <div className="relative mt-8 aspect-[2/1] overflow-hidden rounded-lg border border-border bg-muted">
            <Image
              src={featuredImage}
              alt=""
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 960px"
              className="object-cover"
            />
          </div>
        ) : post.featured_image ? (
          <div
            role="img"
            aria-label="Article image unavailable"
            className="mt-8 flex aspect-[2/1] items-center justify-center rounded-lg border border-border bg-muted"
          >
            <span
              aria-hidden="true"
              className="text-sm text-ink-muted"
            >
              Article image unavailable
            </span>
          </div>
        ) : null}

        {post.ai_summary ? (
          <aside className="mt-8 flex flex-col gap-1 rounded-lg bg-muted px-5 py-4">
            <p className="text-sm font-medium text-foreground">Summary</p>
            <p className="text-[15px] leading-7 text-ink-soft">{post.ai_summary}</p>
          </aside>
        ) : null}

        <div className="mt-8">
          <MarkdownRenderer content={post.content ?? ""} />
          {post.tags.length ? (
            <footer className="mt-10 flex flex-wrap gap-2 border-t border-border pt-6">
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-ink-soft"
                >
                  {tag}
                </span>
              ))}
            </footer>
          ) : null}
        </div>

        {post.related_posts.length ? (
          <section aria-labelledby="related-posts" className="mt-16 flex flex-col gap-4 border-t border-border pt-8">
            <h2 id="related-posts" className="text-lg font-medium text-foreground">
              Related articles
            </h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
              {post.related_posts.map((related) => (
                <BlogPostCard key={related.id} post={toBlogPost(related)} />
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </div>
  );
}
