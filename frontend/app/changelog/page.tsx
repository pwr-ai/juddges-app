import Link from "next/link";
import type { Metadata } from "next";
import { loadChangelogEntries } from "@/lib/changelog";
import { ContentPage, PageHeader } from "@/components/landing/content-page";

export const metadata: Metadata = {
  title: "Changelog",
  description: "Release notes and product updates for Juddges.",
};

export const dynamic = "force-static";

export default async function ChangelogPage() {
  const entries = await loadChangelogEntries();

  return (
    <ContentPage>
      <PageHeader
        eyebrow="Releases"
        title="Changelog"
        description="Release notes for JuDDGES, generated from the git history at build time."
        actions={
          <Link
            href="/changelog/feed.xml"
            className="inline-flex h-9 items-center rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            RSS feed
          </Link>
        }
      />
      {entries.length === 0 ? (
        <p className="rounded-lg border border-border bg-card px-6 py-12 text-center text-sm text-ink-soft">
          No release notes yet.
        </p>
      ) : (
        <ul className="flex max-w-3xl flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {entries.map((e) => (
            <li key={e.slug}>
              <Link
                href={`/changelog/${e.slug}`}
                className="group flex min-h-12 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="font-mono text-sm text-foreground">v{e.version}</span>
                <span className="flex items-center gap-3 text-sm tabular-nums text-ink-muted">
                  {e.date ?? "Unreleased"}
                  <span aria-hidden className="transition-colors group-hover:text-foreground">→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ContentPage>
  );
}
