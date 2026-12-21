/**
 * System Status Page
 * Displays real-time health status of all backend services
 */

'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useSystemStatus } from '@/hooks/useSystemStatus';
import { StatusBadge } from '@/components/status/StatusBadge';
import { ServiceCard } from '@/components/status/ServiceCard';
import { ContentPage, PageHeader } from '@/components/landing/content-page';
import { cn } from '@/lib/utils';

const CRITICAL = ['redis', 'postgresql'];

export default function StatusPage() {
  const { status, loading, error, refetch } = useSystemStatus({
    pollInterval: 30000, // Poll every 30 seconds
    enabled: true,
  });

  const formatTimestamp = (timestamp?: string): string => {
    if (!timestamp) return 'not available';
    try {
      const date = new Date(timestamp);
      return date.toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'medium',
      });
    } catch {
      return timestamp;
    }
  };

  const formatResponseTime = (ms?: number): string => {
    if (!ms) return 'not available';
    if (ms < 1000) return `${ms.toFixed(0)} ms`;
    return `${(ms / 1000).toFixed(2)} s`;
  };

  const getCriticalServices = () => {
    if (!status) return [];
    return CRITICAL
      .filter((name) => status.services[name])
      .map((name) => status.services[name]);
  };

  const getOptionalServices = () => {
    if (!status) return [];
    return Object.values(status.services).filter(
      (service) => !CRITICAL.includes(service.name)
    );
  };

  const refreshButton = (
    <button
      type="button"
      onClick={() => refetch()}
      disabled={loading}
      className="inline-flex h-9 min-w-28 items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <RefreshCw className={cn('size-4 text-ink-muted', loading && 'animate-spin')} aria-hidden />
      {loading ? 'Refreshing' : 'Refresh'}
    </button>
  );

  const header = (
    <PageHeader
      eyebrow="System"
      title="System status"
      description="Health of the services behind JuDDGES. This page refreshes every 30 seconds."
      actions={error || status ? refreshButton : undefined}
    />
  );

  if (error) {
    return (
      <ContentPage width="wide">
        {header}
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-card p-6">
          <h2 className="text-base font-medium text-destructive">Status could not be loaded</h2>
          <p className="text-sm text-ink-soft">{error.message}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-2 inline-flex h-9 items-center self-start rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-primary/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Retry
          </button>
        </div>
      </ContentPage>
    );
  }

  if (loading && !status) {
    return (
      <ContentPage width="wide">
        {header}
        <div role="status" aria-live="polite" className="flex flex-col gap-6">
          <span className="sr-only">Loading status…</span>
          <div className="h-44 animate-pulse rounded-lg bg-muted" />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        </div>
      </ContentPage>
    );
  }

  return (
    <ContentPage width="wide">
      {header}

      {status && (
        <section aria-labelledby="overall-status-heading" className="rounded-lg border border-border bg-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="overall-status-heading" className="text-lg font-medium text-foreground">
                Overall status
              </h2>
              <p className="text-sm tabular-nums text-ink-muted">
                Last updated {formatTimestamp(status.timestamp)}
              </p>
            </div>
            <StatusBadge status={status.status} size="lg" />
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-6 border-t border-border pt-5 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">Version</dt>
              <dd className="font-mono text-base text-foreground">{status.version}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">Environment</dt>
              <dd className="text-base capitalize text-foreground">{status.environment}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">Check duration</dt>
              <dd className="text-base tabular-nums text-foreground">
                {formatResponseTime(status.response_time_ms)}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {status && getCriticalServices().length > 0 && (
        <section aria-labelledby="critical-services-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="critical-services-heading" className="text-lg font-medium text-foreground">
              Critical services
            </h2>
            <p className="text-sm text-ink-soft">The platform needs these to work.</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
            {getCriticalServices().map((service) => (
              <ServiceCard key={service.name} service={service} />
            ))}
          </div>
        </section>
      )}

      {status && getOptionalServices().length > 0 && (
        <section aria-labelledby="optional-services-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="optional-services-heading" className="text-lg font-medium text-foreground">
              Optional services
            </h2>
            <p className="text-sm text-ink-soft">These add features but are not required.</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
            {getOptionalServices().map((service) => (
              <ServiceCard key={service.name} service={service} />
            ))}
          </div>
        </section>
      )}
    </ContentPage>
  );
}
