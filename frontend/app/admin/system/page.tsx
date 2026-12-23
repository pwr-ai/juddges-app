"use client";

import { useAdminSystemHealth, type ServiceHealth } from "@/lib/api/admin";
import { ErrorCard } from "@/lib/styles/components";
import { StatusBadge } from "@/components/editorial";
import { PageHeader, Panel, PanelNote } from "@/components/charts/layout";
import { AdminPage, SkeletonLine } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import logger from "@/lib/logger";
import { useEffect } from "react";

const pageLogger = logger.child("AdminSystemPage");

function ServiceCardSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <SkeletonLine className="w-32" />
        <SkeletonLine className="w-20" />
      </div>
      <SkeletonLine className="w-40" />
    </div>
  );
}

function ServiceCard({ id, svc }: { id: string; svc: ServiceHealth }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-base font-medium capitalize text-foreground">{svc.name ?? id}</h2>
        <StatusBadge status={svc.status} size="sm" className="font-sans" />
      </header>
      <dl className="flex flex-col gap-1 text-sm">
        {svc.response_time_ms !== null && (
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-ink-soft">Response time</dt>
            <dd className="tabular-nums text-foreground">{svc.response_time_ms} ms</dd>
          </div>
        )}
        {svc.message && (
          <div className="flex flex-col gap-0.5">
            <dt className="sr-only">Message</dt>
            <dd className="break-words text-ink-soft">{svc.message}</dd>
          </div>
        )}
        {svc.response_time_ms === null && !svc.message && (
          <div>
            <dt className="sr-only">Details</dt>
            <dd className="text-ink-muted">No details reported</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

const OVERALL_COPY: Record<string, string> = {
  healthy: "All services are healthy",
  degraded: "Some services are degraded",
  unhealthy: "One or more services are down",
};

export default function AdminSystemPage() {
  const { data, isLoading, isError, error, refetch } = useAdminSystemHealth();

  // The raw exception is for us, not for the admin looking at the screen.
  useEffect(() => {
    if (error) pageLogger.error("Failed to load system health", error);
  }, [error]);

  const services = data ? Object.entries(data.services) : [];

  return (
    <AdminPage>
      <PageHeader title="System health" description="Status and response time of each backend service." />

      {!isLoading && data && (
        <div
          role="status"
          className={cn(
            "flex items-center gap-3 rounded-lg border border-border bg-card px-5 py-3",
            data.status !== "healthy" && "border-l-2",
            data.status === "degraded" && "border-l-gold",
            data.status !== "healthy" && data.status !== "degraded" && "border-l-destructive",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              data.status === "healthy" ? "bg-primary" : data.status === "degraded" ? "bg-gold" : "bg-destructive",
            )}
          />
          <span className="text-sm font-medium text-foreground">
            {OVERALL_COPY[data.status] ?? `Overall status: ${data.status}`}
          </span>
        </div>
      )}

      {isError && (
        <div role="alert">
          <ErrorCard
            title="The health check could not be run"
            message="The health endpoint did not respond, so the status of the database, search index and worker services is unknown. The check itself failed, which does not mean the services are down. Run it again, and if it keeps failing read the backend container logs."
            onRetry={() => { void refetch(); }}
            retryLabel="Re-run health check"
          />
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
          {Array.from({ length: 4 }).map((_, i) => <ServiceCardSkeleton key={i} />)}
        </div>
      ) : isError ? null : services.length === 0 ? (
        <Panel>
          <PanelNote className="py-8 text-center">
            The health check ran but reported no services. Check that the backend is running with health reporting on, then run the check again.
          </PanelNote>
        </Panel>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
          {services.map(([key, svc]) => <ServiceCard key={key} id={key} svc={svc} />)}
        </div>
      )}
    </AdminPage>
  );
}
