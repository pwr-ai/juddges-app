"use client";

import { useAdminDocumentStats } from "@/lib/api/admin";
import { ErrorCard } from "@/lib/styles/components";
import { Stat } from "@/components/editorial";
import { PageHeader, Panel, statClassName } from "@/components/charts/layout";
import {
  AdminPage,
  SkeletonLine,
  StatCard,
  StatCardSkeleton,
  adminTable,
} from "@/components/admin/admin-ui";
import logger from "@/lib/logger";
import { useEffect } from "react";

const pageLogger = logger.child("AdminDocumentsPage");

function formatKey(key: string): string {
  if (key.length <= 3) return key.toUpperCase();
  const match = key.match(/^(.*)_(pl|uk)$/i);
  const base = (match ? match[1] : key).replace(/_/g, " ");
  const label = base.charAt(0).toUpperCase() + base.slice(1);
  return match ? `${label} (${match[2].toUpperCase()})` : label;
}

function BreakdownTableSkeleton() {
  return (
    <Panel flush>
      <div className="px-5 pb-4 pt-5 sm:px-6">
        <SkeletonLine className="w-28" />
      </div>
      <div className="flex flex-col gap-3 border-t border-border px-5 py-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex justify-between">
            <SkeletonLine className="w-24" />
            <SkeletonLine className="w-12" />
          </div>
        ))}
      </div>
    </Panel>
  );
}

function BreakdownTable({
  title,
  data,
}: {
  title: string;
  data: Record<string, number>;
}) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <Panel title={title} flush>
      <div className="overflow-x-auto border-t border-border">
        <table className={adminTable.table}>
          <thead>
            <tr className={adminTable.headRow}>
              <th className={adminTable.th}>Value</th>
              <th className={adminTable.thRight}>Documents</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={2} className={adminTable.empty}>
                  No document carries this field yet.
                </td>
              </tr>
            ) : (
              entries.map(([key, count]) => (
                <tr key={key} className={adminTable.row}>
                  <td className={`${adminTable.td} text-foreground`}>{formatKey(key)}</td>
                  <td className={`${adminTable.tdRight} tabular-nums text-ink-soft`}>
                    {count.toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export default function AdminDocumentsPage() {
  const { data, isLoading, isError, error, refetch } = useAdminDocumentStats();

  // The raw exception is for us, not for the admin looking at the screen.
  useEffect(() => {
    if (error) pageLogger.error("Failed to load document stats", error);
  }, [error]);

  const statCards = data
    ? [
        { label: "Documents", value: data.total.toLocaleString() },
        { label: "Added this week", value: data.added_this_week.toLocaleString() },
        { label: "Document types", value: Object.keys(data.by_type).length.toLocaleString() },
        { label: "Jurisdictions", value: Object.keys(data.by_country).length.toLocaleString() },
      ]
    : null;

  return (
    <AdminPage>
      <PageHeader title="Documents" description="Corpus size and how it breaks down by type, country and language." />

      {isError && (
        <div role="alert">
          <ErrorCard
            title="Corpus statistics could not be loaded"
            message="The document statistics endpoint did not respond, so the counts and breakdowns are unavailable. The corpus itself is unaffected. Retry, and if it keeps failing check Admin → System for service health."
            onRetry={() => { void refetch(); }}
            retryLabel="Reload statistics"
          />
        </div>
      )}

      <section aria-label="Corpus figures" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {isLoading
          ? Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
          : statCards?.map((card) => (
              <StatCard key={card.label}>
                <Stat static size="sm" value={card.value} label={card.label} className={statClassName} />
              </StatCard>
            ))}
      </section>

      {isLoading ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <BreakdownTableSkeleton />
          <BreakdownTableSkeleton />
          <BreakdownTableSkeleton />
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <BreakdownTable title="By type" data={data.by_type} />
          <BreakdownTable title="By country" data={data.by_country} />
          <BreakdownTable title="By language" data={data.by_language} />
        </div>
      ) : null}
    </AdminPage>
  );
}
