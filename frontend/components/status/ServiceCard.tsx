/**
 * Service card component for displaying individual service health
 */

import React from 'react';
import { ServiceHealth } from '@/types/health';
import { StatusBadge } from './StatusBadge';

interface ServiceCardProps {
  service: ServiceHealth;
}

export function ServiceCard({ service }: ServiceCardProps) {
  const formatTimestamp = (timestamp: string): string => {
    try {
      const date = new Date(timestamp);
      return date.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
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

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-base font-medium capitalize text-foreground">{service.name}</h3>
          <p className="text-[13px] tabular-nums text-ink-muted">
            Checked at {formatTimestamp(service.last_checked)}
          </p>
        </div>
        <StatusBadge status={service.status} size="md" />
      </div>

      {service.response_time_ms !== undefined && (
        <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
          <span className="text-ink-soft">Response time</span>
          <span className="tabular-nums text-foreground">
            {formatResponseTime(service.response_time_ms)}
          </span>
        </div>
      )}

      {service.message && (
        <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs leading-5 text-ink-soft">
          {service.message}
        </p>
      )}

      {service.error && (
        <div className="rounded-md border border-destructive/30 px-3 py-2 text-xs leading-5">
          <p className="font-medium text-destructive">Error</p>
          <p className="font-mono text-destructive">{service.error}</p>
        </div>
      )}
    </div>
  );
}
