"use client";

import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ContentType, TooltipContentProps } from "recharts/types/component/Tooltip";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { useDashboardStats } from "@/lib/api/dashboard";
import { PageContainer } from "@/lib/styles/components";
import { Stat } from "@/components/editorial";
import {
  PageHeader,
  Panel,
  PanelNote,
  chartFrameClassName,
  statClassName,
} from "@/components/charts/layout";
import { formatStatNumber } from "@/lib/format-stats";

// Registry values; recharts writes these into SVG attributes, where CSS variables don't resolve.
const COLOR_ACCENT = "#2E5A4B";
const COLOR_TICK = "#6B6B74";
const COLOR_GRID = "#E4E4E7";
const COLOR_AXIS = "#C8C8CE";
const COLOR_RAISED = "#F1F1F3";

// 2025 is a partial-year tail in the source dataset; flag it so users don't
// read the artificially-low bar as a real decline.
const PARTIAL_YEAR_THRESHOLD = 2025;

const AXIS_TICK = { fill: COLOR_TICK, fontSize: 11 };

function YearTooltip(props: TooltipContentProps<ValueType, NameType>): React.ReactElement | null {
  const { active, payload, label } = props;
  if (!active || !payload || payload.length === 0) return null;
  const year = typeof label === "number" ? label : Number(label);
  const value = payload[0]?.value;
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2 text-sm shadow-sm">
      <div className="text-xs text-ink-muted">
        {label}
        {year >= PARTIAL_YEAR_THRESHOLD ? ", partial year" : ""}
      </div>
      <div className="mt-0.5 flex items-baseline gap-3 text-foreground">
        <span>Judgments</span>
        <span className="tabular-nums">
          {typeof value === "number" ? value.toLocaleString() : String(value ?? "")}
        </span>
      </div>
    </div>
  );
}

const yearTooltip = YearTooltip as ContentType<ValueType, NameType>;

function ChartSkeleton({ height }: { height: number }) {
  return <div className="w-full animate-pulse rounded-md bg-muted" style={{ height }} />;
}

function StatSkeleton() {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-5">
      <div className="h-5 w-24 animate-pulse rounded bg-muted" />
      <div className="h-9 w-28 animate-pulse rounded bg-muted" />
      <div className="h-5 w-32 animate-pulse rounded bg-muted" />
    </div>
  );
}

function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <ul className="flex flex-col gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-3">
            <div className="h-5 w-40 animate-pulse rounded bg-muted" />
            <div className="h-5 w-12 animate-pulse rounded bg-muted" />
          </div>
          <div className="h-1 w-full rounded-full bg-muted" />
        </li>
      ))}
    </ul>
  );
}

interface RankedItem {
  name: string;
  count: number;
  meta?: string | null;
}

/** Ranked list with thin neutral bars, scaled to the largest item. */
function RankedBars({ items, numbered = false }: { items: RankedItem[]; numbered?: boolean }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item, idx) => (
        <li
          key={`${item.name}-${idx}`}
          className={numbered ? "grid grid-cols-[1.5rem_1fr] gap-x-2" : undefined}
        >
          {numbered && (
            <span className="text-sm leading-5 tabular-nums text-ink-muted">{idx + 1}</span>
          )}
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-sm leading-5 text-foreground" title={item.name}>
                {item.name}
              </span>
              <span className="flex shrink-0 items-baseline gap-2 text-sm leading-5">
                {item.meta && <span className="text-xs text-ink-muted">{item.meta}</span>}
                <span className="tabular-nums text-foreground">
                  {item.count.toLocaleString()}
                </span>
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-ink-muted/60"
                style={{ width: `${(item.count / max) * 100}%` }}
              />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function spanInYears(oldest: string | null, newest: string | null): number | null {
  if (!oldest || !newest) return null;
  const a = new Date(oldest).getTime();
  const b = new Date(newest).getTime();
  if (isNaN(a) || isNaN(b)) return null;
  const years = Math.max(1, Math.round((b - a) / (1000 * 60 * 60 * 24 * 365.25)));
  return years;
}

function shareOf(part: number, total: number): string | undefined {
  if (total <= 0) return undefined;
  return `${((part / total) * 100).toFixed(0)}% of all judgments`;
}

const COMPLETENESS_FIELDS: Array<{
  key:
    | "embeddings_pct"
    | "with_summary_pct"
    | "structure_extraction_pct"
    | "with_keywords_pct"
    | "with_legal_topics_pct"
    | "with_cited_legislation_pct"
    | "deep_analysis_pct";
  label: string;
}> = [
  { key: "embeddings_pct", label: "Vector embeddings" },
  { key: "with_summary_pct", label: "Summaries" },
  { key: "structure_extraction_pct", label: "Structure extracted" },
  { key: "with_keywords_pct", label: "Keywords assigned" },
  { key: "with_legal_topics_pct", label: "Legal topics tagged" },
  { key: "with_cited_legislation_pct", label: "Cited legislation parsed" },
  { key: "deep_analysis_pct", label: "Deep analysis" },
];

export default function StatisticsPage(): React.JSX.Element {
  const { data: stats, isLoading, isError, error } = useDashboardStats();

  // Pulled out of `stats` first so each useMemo can depend on a plain
  // identifier. With `[stats?.case_types]` the React Compiler infers a
  // dependency on `stats` itself, cannot reconcile that with the narrower
  // manual dependency, and responds by skipping optimisation of this whole
  // component. Destructuring keeps the narrow dependency — these still only
  // recompute when their own slice changes — while matching what the compiler
  // infers.
  const decisionsPerYear = stats?.decisions_per_year;
  const caseTypes = stats?.case_types;
  const decisionTypes = stats?.decision_types;
  const courtLevels = stats?.court_levels;
  const topCourtsRaw = stats?.top_courts;

  const yearlyData = useMemo(() => {
    if (!decisionsPerYear) return [];
    return [...decisionsPerYear]
      .sort((a, b) => a.year - b.year)
      .map((row) => ({
        year: row.year,
        count: row.count,
        partial: row.year >= PARTIAL_YEAR_THRESHOLD,
      }));
  }, [decisionsPerYear]);

  const caseTypeData = useMemo(() => {
    if (!caseTypes) return [];
    return [...caseTypes]
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [caseTypes]);

  const decisionTypeData = useMemo(() => {
    if (!decisionTypes) return [];
    return [...decisionTypes]
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }, [decisionTypes]);

  const courtLevelData = useMemo(() => {
    if (!courtLevels) return [];
    return [...courtLevels].sort((a, b) => b.count - a.count);
  }, [courtLevels]);

  const topCourts = useMemo(() => {
    if (!topCourtsRaw) return [];
    return [...topCourtsRaw].sort((a, b) => b.count - a.count).slice(0, 15);
  }, [topCourtsRaw]);

  if (isError) {
    return (
      <PageContainer width="standard">
        <PageHeader title="Statistics" />
        <Panel title="Statistics could not be loaded">
          <p className="text-sm leading-5 text-ink-soft">
            {error instanceof Error
              ? error.message
              : "The statistics service did not respond. Try again in a moment."}
          </p>
        </Panel>
      </PageContainer>
    );
  }

  const loading = isLoading || !stats;
  const totalJudgments = stats?.total_judgments ?? 0;
  const plCount = stats?.jurisdictions?.PL ?? 0;
  const ukCount = stats?.jurisdictions?.UK ?? 0;
  const dateRange = stats?.date_range;
  const oldestLabel = formatDate(dateRange?.oldest ?? null);
  const newestLabel = formatDate(dateRange?.newest ?? null);
  const span = spanInYears(dateRange?.oldest ?? null, dateRange?.newest ?? null);
  const hasPartialYear = yearlyData.some((d) => d.partial);

  return (
    <PageContainer width="standard">
      <PageHeader
        title="Statistics"
        description="What the archive holds: judgments from Polish and UK courts by year, court and type. The figures are a snapshot, refreshed every 4 hours."
      />

      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {loading ? (
          [0, 1, 2, 3].map((i) => <StatSkeleton key={i} />)
        ) : (
          <>
            <div className="rounded-lg border border-border bg-card p-5">
              <Stat static size="sm" value={totalJudgments.toLocaleString()} label="Judgments" className={statClassName} />
            </div>
            <div className="rounded-lg border border-border bg-card p-5">
              <Stat
                static
                size="sm"
                value={plCount.toLocaleString()}
                label="Poland"
                detail={shareOf(plCount, totalJudgments)}
                className={statClassName}
              />
            </div>
            <div className="rounded-lg border border-border bg-card p-5">
              <Stat
                static
                size="sm"
                value={ukCount.toLocaleString()}
                label="United Kingdom"
                detail={shareOf(ukCount, totalJudgments)}
                className={statClassName}
              />
            </div>
            <div className="rounded-lg border border-border bg-card p-5">
              {span !== null ? (
                <Stat
                  static
                  size="sm"
                  value={`${span} ${span === 1 ? "year" : "years"}`}
                  label="Coverage"
                  detail={oldestLabel && newestLabel ? `${oldestLabel} to ${newestLabel}` : undefined}
                  className={statClassName}
                />
              ) : (
                <Stat static size="sm" value={yearlyData.length} label="Years covered" className={statClassName} />
              )}
            </div>
          </>
        )}
      </section>

      <Panel
        title="Judgments per year"
        description="By decision date"
        action={
          hasPartialYear ? (
            <span className="flex items-center gap-2 text-xs text-ink-muted">
              <span aria-hidden className="inline-block h-2.5 w-3 rounded-sm border border-dashed border-rule-strong bg-muted" />
              Partial year
            </span>
          ) : undefined
        }
      >
        {loading ? (
          <ChartSkeleton height={320} />
        ) : yearlyData.length === 0 ? (
          <PanelNote>No dated judgments yet.</PanelNote>
        ) : (
          <div className={chartFrameClassName} style={{ width: "100%", height: 320 }}>
            <ResponsiveContainer>
              <BarChart data={yearlyData} margin={{ top: 8, right: 4, bottom: 0, left: -8 }}>
                <CartesianGrid stroke={COLOR_GRID} vertical={false} />
                <XAxis
                  dataKey="year"
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={{ stroke: COLOR_AXIS }}
                  minTickGap={12}
                />
                <YAxis
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v: number) => formatStatNumber(v)}
                />
                <Tooltip cursor={{ fill: COLOR_RAISED }} content={yearTooltip} />
                <Bar dataKey="count" name="Judgments" radius={[2, 2, 0, 0]} maxBarSize={40}>
                  {yearlyData.map((d, i) => (
                    <Cell
                      key={i}
                      fill={d.partial ? COLOR_RAISED : COLOR_ACCENT}
                      stroke={d.partial ? COLOR_AXIS : undefined}
                      strokeDasharray={d.partial ? "3 2" : undefined}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Case type" description="Top 10">
          {loading ? (
            <RowsSkeleton rows={6} />
          ) : caseTypeData.length === 0 ? (
            <PanelNote>No case types recorded yet.</PanelNote>
          ) : (
            <RankedBars items={caseTypeData} />
          )}
        </Panel>

        <Panel title="Court level">
          {loading ? (
            <RowsSkeleton rows={6} />
          ) : courtLevelData.length === 0 ? (
            <PanelNote>No court levels recorded yet.</PanelNote>
          ) : (
            <RankedBars items={courtLevelData.map((c) => ({ name: c.name, count: c.count, meta: c.jurisdiction }))} />
          )}
        </Panel>

        <Panel title="Decision type" description="Top 12">
          {loading ? (
            <RowsSkeleton rows={8} />
          ) : decisionTypeData.length === 0 ? (
            <PanelNote>No decision types recorded yet.</PanelNote>
          ) : (
            <RankedBars items={decisionTypeData} />
          )}
        </Panel>

        <Panel title="Data completeness" description="Share of judgments with each field">
          {loading ? (
            <RowsSkeleton rows={7} />
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {COMPLETENESS_FIELDS.map(({ key, label }) => {
                  const pct = stats.data_completeness?.[key] ?? 0;
                  return (
                    <li key={key} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm leading-5 text-foreground">{label}</span>
                        <span className="text-sm tabular-nums text-ink-soft">{pct.toFixed(1)}%</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-ink-soft"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-5 flex items-baseline justify-between gap-3 border-t border-border pt-4">
                <span className="text-sm leading-5 text-ink-soft">Average text length</span>
                <span className="text-sm text-foreground">
                  <span className="tabular-nums">
                    {Math.round(stats.data_completeness?.avg_text_length_chars ?? 0).toLocaleString()}
                  </span>{" "}
                  <span className="text-ink-muted">characters</span>
                </span>
              </div>
            </>
          )}
        </Panel>
      </div>

      <Panel title="Courts with the most judgments" description="Top 15">
        {loading ? (
          <RowsSkeleton rows={8} />
        ) : topCourts.length === 0 ? (
          <PanelNote>No courts recorded yet.</PanelNote>
        ) : (
          <div className="columns-1 gap-x-12 lg:columns-2 [&>ol>li]:break-inside-avoid [&>ol>li]:pb-3 [&>ol]:block">
            <RankedBars
              numbered
              items={topCourts.map((c) => ({ name: c.name, count: c.count, meta: c.jurisdiction }))}
            />
          </div>
        )}
      </Panel>

      {stats?.computed_at && (
        <p className="text-sm text-ink-muted">
          Snapshot computed {new Date(stats.computed_at).toLocaleString("en-GB")}, cached for 4 hours
        </p>
      )}
    </PageContainer>
  );
}
