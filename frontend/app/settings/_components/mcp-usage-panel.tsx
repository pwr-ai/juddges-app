"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Eyebrow } from "@/components/editorial";

interface McpQuotaWindow {
  calls: number;
  limit: number | null;
  resets_at: string;
}

interface McpUsageByKey {
  key_id: string;
  name: string | null;
  prefix: string | null;
  revoked: boolean;
  calls: number;
  errors: number;
}

export interface McpUsage {
  plan: {
    code: string;
    name: string;
    daily_call_limit: number | null;
    monthly_call_limit: number | null;
  };
  today: McpQuotaWindow;
  month: McpQuotaWindow;
  counter_source: "redis" | "rollup";
  window_days: number;
  by_key: McpUsageByKey[];
}

const numberFormat = new Intl.NumberFormat("en-US");

function formatReset(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function QuotaMeter({ label, window }: { label: string; window: McpQuotaWindow }) {
  const { calls, limit } = window;
  const ratio = limit ? Math.min(calls / limit, 1) : limit === 0 ? 1 : 0;
  const reached = limit !== null && calls >= limit;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-[color:var(--ink-soft)]">{label}</span>
        <span className="font-mono text-sm tabular-nums">
          {numberFormat.format(calls)}
          <span className="text-[color:var(--ink-soft)]">
            {" / "}
            {limit === null ? "unlimited" : numberFormat.format(limit)}
          </span>
        </span>
      </div>
      {limit !== null ? (
        <div
          role="meter"
          aria-label={`${label} calls`}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={Math.min(calls, limit)}
          className="h-1.5 w-full bg-[color:var(--rule)]"
        >
          <div
            className="h-full bg-[color:var(--oxblood)]"
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>
      ) : null}
      <p className="text-xs text-[color:var(--ink-soft)]">
        {reached ? (
          <span className="font-medium text-[color:var(--oxblood)]">Limit reached · </span>
        ) : null}
        Resets {formatReset(window.resets_at)}
      </p>
    </div>
  );
}

/**
 * Compact MCP usage panel for /settings: plan, today/month against the plan
 * limits, and calls per key over the last 30 days (GET /api/mcp-usage).
 */
export function McpUsagePanel() {
  const [usage, setUsage] = useState<McpUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/mcp-usage")
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to load MCP usage");
        return (await response.json()) as McpUsage;
      })
      .then((loaded) => {
        if (!cancelled) setUsage(loaded);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load MCP usage");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section
      aria-label="MCP usage"
      className="space-y-4 border-t border-[color:var(--rule)] pt-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3>
          <Eyebrow>Usage</Eyebrow>
        </h3>
        {usage ? (
          <p className="text-sm">
            Plan <span className="font-medium">{usage.plan.name}</span>{" "}
            <span className="font-mono text-xs text-[color:var(--ink-soft)]">
              ({usage.plan.code})
            </span>
          </p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !usage ? (
        <p className="text-sm text-[color:var(--ink-soft)]">Loading usage…</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <QuotaMeter label="Today" window={usage.today} />
            <QuotaMeter label="This month" window={usage.month} />
          </div>

          {usage.by_key.length === 0 ? (
            <p className="text-sm text-[color:var(--ink-soft)]">
              No calls in the last {usage.window_days} days.
            </p>
          ) : (
            <table className="w-full text-sm">
              <caption className="pb-2 text-left text-xs text-[color:var(--ink-soft)]">
                Last {usage.window_days} days by key
              </caption>
              <thead>
                <tr className="border-b border-[color:var(--rule)] text-left text-xs text-[color:var(--ink-soft)]">
                  <th scope="col" className="py-1.5 font-normal">Key</th>
                  <th scope="col" className="py-1.5 text-right font-normal">Calls</th>
                  <th scope="col" className="py-1.5 text-right font-normal">Errors</th>
                </tr>
              </thead>
              <tbody>
                {usage.by_key.map((key) => (
                  <tr key={key.key_id} className="border-b border-[color:var(--rule)] last:border-0">
                    <td className="py-1.5">
                      <span className="font-mono">{key.prefix ? `${key.prefix}…` : "deleted key"}</span>
                      <span className="text-xs text-[color:var(--ink-soft)]">
                        {" "}
                        {key.name ?? "Unnamed"}
                        {key.revoked ? " · revoked" : ""}
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums">
                      {numberFormat.format(key.calls)}
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums">
                      {numberFormat.format(key.errors)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <p className="text-xs text-[color:var(--ink-soft)]">
            Limits are shared by all your keys; days and months are counted in UTC.
            {usage.counter_source === "rollup"
              ? " Live counters are unavailable, so these figures may lag by a minute."
              : ""}{" "}
            Need more?{" "}
            <Link href="/contact" className="text-[color:var(--oxblood)] underline underline-offset-2">
              Contact us to upgrade
            </Link>
            .
          </p>
        </>
      )}
    </section>
  );
}
