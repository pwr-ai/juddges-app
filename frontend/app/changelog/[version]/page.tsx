import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { loadChangelogEntries, loadChangelogEntry } from "@/lib/changelog";
import { ContentPage } from "@/components/landing/content-page";
import { Headline } from "@/components/editorial";
import { MarkdownRenderer } from "@/components/blog/markdown-renderer";

interface PageProps {
  params: Promise<{ version: string }>;
}

// Unknown versions go straight to the app-wide 404. With on-demand rendering
// the not-found response is the generic `__next_error__` shell: the root
// layout's <script src="/runtime-env.js"> is then client-rendered, so the
// Supabase browser client has no config and the error boundary replaces the
// 404 page (#881).
export const dynamicParams = false;

export async function generateStaticParams() {
  const entries = await loadChangelogEntries();
  return entries.map((e) => ({ version: e.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { version } = await params;
  const entry = await loadChangelogEntry(version);
  if (!entry) return { title: "Release not found" };
  return {
    title: `${entry.title} — Changelog`,
    description: `Release notes for Juddges ${entry.title}.`,
  };
}

export default async function ChangelogDetailPage({ params }: PageProps) {
  const { version } = await params;
  const entry = await loadChangelogEntry(version);
  if (!entry) notFound();

  return (
    <ContentPage width="prose">
      <div className="flex flex-col gap-6">
        <Link
          href="/changelog"
          className="-ml-2 inline-flex h-8 items-center gap-1.5 self-start rounded-md px-2 text-sm text-ink-soft transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span aria-hidden>←</span> All releases
        </Link>
        <header className="flex flex-col gap-1 border-b border-border pb-6">
          <Headline as="h1">{entry.title}</Headline>
          {entry.date && (
            <p className="text-sm tabular-nums text-ink-muted">Released {entry.date}</p>
          )}
        </header>
        <MarkdownRenderer content={entry.body} />
      </div>
    </ContentPage>
  );
}
