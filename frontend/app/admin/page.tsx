"use client";

import {
  useAdminStats,
  useAdminActivity,
  useAdminSystemHealth,
} from "@/lib/api/admin";
import { useDashboardStats } from "@/lib/api/dashboard";
import { ErrorCard } from "@/lib/styles/components";
import { Stat, StatusBadge } from "@/components/editorial";
import { PageHeader, Panel, PanelNote, statClassName } from "@/components/charts/layout";
import {
  AdminPage,
  SkeletonLine,
  StatCard,
  StatCardSkeleton,
  adminTable,
} from "@/components/admin/admin-ui";
import logger from "@/lib/logger";
import { useEffect } from "react";

const pageLogger = logger.child("AdminDashboardPage");

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPct(value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return "—";
  return `${value.toFixed(1)}%`;
}

export default function AdminDashboardPage() {
  const statsQuery = useAdminStats();
  const dashboardStatsQuery = useDashboardStats();
  const activityQuery = useAdminActivity(8);
  const healthQuery = useAdminSystemHealth();

  // Raw error text must never reach the screen: it leaks internals and tells an
  // admin nothing they can act on. Keep it in the console for debugging instead.
  useEffect(() => {
    if (statsQuery.error) pageLogger.error("Failed to load admin stats", statsQuery.error);
    if (dashboardStatsQuery.error) pageLogger.error("Failed to load corpus stats", dashboardStatsQuery.error);
    if (activityQuery.error) pageLogger.error("Failed to load recent activity", activityQuery.error);
    if (healthQuery.error) pageLogger.error("Failed to load system health", healthQuery.error);
  }, [statsQuery.error, dashboardStatsQuery.error, activityQuery.error, healthQuery.error]);

  const stats = statsQuery.data;
  const dashboardStats = dashboardStatsQuery.data;
  const activity = activityQuery.data ?? [];
  const health = healthQuery.data;

  const totalDocsValue = dashboardStats
    ? dashboardStats.total_judgments.toLocaleString()
    : stats?.total_documents.toLocaleString() ?? "—";

  const embeddingsPct = dashboardStats?.data_completeness?.embeddings_pct;
  const summaryPct = dashboardStats?.data_completeness?.with_summary_pct;

  const statCards = stats
    ? [
        { label: "Users", value: stats.total_users.toLocaleString() },
        { label: "Documents", value: totalDocsValue },
        { label: "Searches today", value: stats.searches_today.toLocaleString() },
        { label: "Active sessions", value: stats.active_sessions_24h.toLocaleString(), detail: "Last 24 hours" },
      ]
    : null;

  return (
    <AdminPage>
      <PageHeader title="Overview" description="Accounts, corpus coverage, recent activity and service health." />

      {statsQuery.isError && (
        <div role="alert">
          <ErrorCard
            title="Platform statistics could not be loaded"
            message="The admin statistics endpoint did not respond, so the user, document and search counts are unavailable. This is usually a short backend outage. Retry, and if it keeps failing check Admin → System for service health."
            onRetry={() => { void statsQuery.refetch(); }}
            retryLabel="Reload statistics"
          />
        </div>
      )}

      <section aria-label="Platform figures" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statsQuery.isLoading
          ? Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
          : statCards?.map((card) => (
              <StatCard key={card.label}>
                <Stat static size="sm" value={card.value} label={card.label} detail={card.detail} className={statClassName} />
              </StatCard>
            ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <Panel title="Recent activity" flush className="lg:col-span-2">
          {activityQuery.isError && (
            <div role="alert" className="px-5 pb-5 sm:px-6">
              <ErrorCard
                title="Recent activity could not be loaded"
                message="The audit log endpoint did not respond, so this feed is empty because of the error, not because nothing happened. Retry to fetch it again."
                onRetry={() => { void activityQuery.refetch(); }}
                retryLabel="Reload activity"
              />
            </div>
          )}

          {activityQuery.isLoading && (
            <div className="flex flex-col gap-3 px-5 pb-5 sm:px-6">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex gap-4">
                  <SkeletonLine className="w-40" />
                  <SkeletonLine className="flex-1" />
                  <SkeletonLine className="w-16" />
                </div>
              ))}
            </div>
          )}

          {!activityQuery.isLoading && !activityQuery.isError && (
            <div className="overflow-x-auto border-t border-border">
              <table className={adminTable.table}>
                <thead>
                  <tr className={adminTable.headRow}>
                    <th className={adminTable.th}>User</th>
                    <th className={adminTable.th}>Action</th>
                    <th className={adminTable.thRight}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.length === 0 ? (
                    <tr>
                      <td colSpan={3} className={adminTable.empty}>
                        No activity yet. Sign-ins, searches and document actions appear here as they happen.
                      </td>
                    </tr>
                  ) : (
                    activity.map((row) => (
                      <tr key={row.id} className={adminTable.row}>
                        <td className={`${adminTable.td} whitespace-nowrap text-foreground`}>
                          {row.user_email ?? <span className="text-ink-muted">Anonymous</span>}
                        </td>
                        <td className={`${adminTable.td} text-ink-soft`}>
                          {row.action_type}
                          {row.resource_type && <span className="text-ink-muted"> · {row.resource_type}</span>}
                        </td>
                        <td className={`${adminTable.tdRight} whitespace-nowrap tabular-nums text-ink-muted`}>
                          {formatDate(row.created_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel title="Service health">
            {healthQuery.isError && (
              <div role="alert">
                <ErrorCard
                  title="Service health could not be loaded"
                  message="The health check endpoint did not respond. The check could not run, which does not mean the services are down. Retry, and if it keeps failing read the backend container logs."
                  onRetry={() => { void healthQuery.refetch(); }}
                  retryLabel="Re-run health check"
                />
              </div>
            )}

            {healthQuery.isLoading && (
              <div className="flex flex-col gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex h-7 items-center justify-between">
                    <SkeletonLine className="w-24" />
                    <SkeletonLine className="w-16" />
                  </div>
                ))}
              </div>
            )}

            {!healthQuery.isLoading && !healthQuery.isError && (
              health && Object.entries(health.services).length > 0 ? (
                <ul className="flex flex-col gap-1">
                  {Object.entries(health.services).map(([key, svc]) => (
                    <li key={key} className="flex h-8 items-center justify-between gap-3">
                      <span className="text-sm capitalize text-foreground">{svc.name ?? key}</span>
                      <StatusBadge status={svc.status} size="sm" className="font-sans" />
                    </li>
                  ))}
                </ul>
              ) : (
                <PanelNote>
                  The health check returned no services. Check that the backend is running with health reporting on, then run the check again.
                </PanelNote>
              )
            )}
          </Panel>

          <Panel title="Corpus coverage">
            {dashboardStatsQuery.isError ? (
              <div role="alert">
                <ErrorCard
                  title="Corpus data-quality figures could not be loaded"
                  message="The corpus statistics endpoint did not respond, so embedding and summary coverage is unknown. The corpus itself is unaffected. Retry, and if it keeps failing check Admin → System for service health."
                  onRetry={() => { void dashboardStatsQuery.refetch(); }}
                  retryLabel="Reload data quality"
                />
              </div>
            ) : dashboardStatsQuery.isLoading ? (
              <div className="grid grid-cols-2 gap-4">
                <SkeletonLine className="h-14" />
                <SkeletonLine className="h-14" />
              </div>
            ) : dashboardStats ? (
              <div className="grid grid-cols-2 gap-4">
                <Stat static size="sm" value={formatPct(embeddingsPct)} label="With embeddings" className={statClassName} />
                <Stat static size="sm" value={formatPct(summaryPct)} label="With summaries" className={statClassName} />
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}
