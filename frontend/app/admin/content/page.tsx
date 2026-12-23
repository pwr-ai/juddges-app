"use client";

import { useAdminContentStats } from "@/lib/api/admin";
import { ErrorCard } from "@/lib/styles/components";
import { Stat } from "@/components/editorial";
import { PageHeader, Panel, PanelNote, statClassName } from "@/components/charts/layout";
import { AdminPage, StatCard, StatCardSkeleton } from "@/components/admin/admin-ui";
import logger from "@/lib/logger";
import { useEffect } from "react";

const pageLogger = logger.child("AdminContentPage");

export default function AdminContentPage() {
  const { data, isLoading, isError, error, refetch } = useAdminContentStats();

  // The raw exception is for us, not for the admin looking at the screen.
  useEffect(() => {
    if (error) pageLogger.error("Failed to load content stats", error);
  }, [error]);

  const statCards = data
    ? [
        { label: "Posts", value: data.total_posts.toLocaleString() },
        { label: "Published", value: data.published.toLocaleString() },
        { label: "Drafts", value: data.drafts.toLocaleString() },
        { label: "Views", value: data.total_views.toLocaleString() },
      ]
    : null;

  const rows = data
    ? [
        {
          label: "Published share",
          value: data.total_posts > 0 ? `${Math.round((data.published / data.total_posts) * 100)}%` : "—",
        },
        {
          label: "Average views per published post",
          value: data.published > 0 ? Math.round(data.total_views / data.published).toLocaleString() : "—",
        },
        { label: "Drafts awaiting review", value: data.drafts.toLocaleString() },
      ]
    : [];

  return (
    <AdminPage>
      <PageHeader title="Content" description="Blog posts, drafts and views." />

      {isError && (
        <div role="alert">
          <ErrorCard
            title="Blog statistics could not be loaded"
            message="The content statistics endpoint did not respond, so post, draft and view counts are unavailable. Published posts are unaffected. Retry, and if it keeps failing check Admin → System for service health."
            onRetry={() => { void refetch(); }}
            retryLabel="Reload statistics"
          />
        </div>
      )}

      <section aria-label="Blog figures" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {isLoading
          ? Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
          : statCards?.map((card) => (
              <StatCard key={card.label}>
                <Stat static size="sm" value={card.value} label={card.label} className={statClassName} />
              </StatCard>
            ))}
      </section>

      {!isLoading && data && (
        <Panel title="Publishing">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {rows.map((row) => (
              <div key={row.label} className="flex flex-col gap-1">
                <dt className="text-[13px] leading-5 text-ink-soft">{row.label}</dt>
                <dd className="text-lg font-medium tabular-nums text-foreground">{row.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      {!isLoading && !isError && !data && (
        <Panel>
          <PanelNote className="py-8 text-center">
            No blog posts yet. Statistics appear here once the first post is published.
          </PanelNote>
        </Panel>
      )}
    </AdminPage>
  );
}
