"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import Link from "next/link";

import { EditorialButton } from "@/components/editorial";
import {
  ContentPage,
  ContentSection,
  PageHeader,
  Prose,
  cardClass,
  textLinkClass,
} from "@/components/landing/content-page";
import { useDashboardStats } from "@/lib/api/dashboard";
import { formatStatNumber } from "@/lib/format-stats";
import { cn } from "@/lib/utils";
import {
  selectUKDashboardStats,
  type JurisdictionDistributionItem,
  type JurisdictionYearlyItem,
} from "./uk-stats";

const COLOR_INK = "#18181B";
const COLOR_INK_SOFT = "#52525B";
const COLOR_RULE = "#E4E4E7";
const COLOR_RULE_STRONG = "#C8C8CE";
const COLOR_ACCENT = "#2E5A4B";
const COLOR_PANEL = "#F1F1F3";
const COLOR_PAPER = "#FFFFFF";

function ChartLoadingState(): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-hidden>
      {[0, 1].map((index) => (
        <div
          key={index}
          className="h-[360px] animate-pulse rounded-lg border border-border bg-muted"
        />
      ))}
    </div>
  );
}

function EmptyChart({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex h-[300px] items-center justify-center rounded-md border border-dashed border-input px-6 text-center text-sm text-ink-soft">
      {children}
    </div>
  );
}

function StatTile({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-4 sm:px-5">
      <span className="text-[13px] text-ink-soft">{label}</span>
      <span className="text-2xl font-medium tabular-nums text-foreground">
        {formatStatNumber(value)}
      </span>
      {detail && <span className="text-[13px] text-ink-muted">{detail}</span>}
    </div>
  );
}

function ChartCard({
  title,
  description,
  source,
  children,
}: {
  title: string;
  description: string;
  source: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <figure className={cn(cardClass, "flex min-w-0 flex-col gap-4 p-5")}>
      <div className="flex flex-col gap-1">
        <h3 className="text-[15px] font-medium text-foreground">{title}</h3>
        <p className="text-sm leading-6 text-ink-soft">{description}</p>
      </div>
      {children}
      <figcaption className="text-[13px] text-ink-muted">{source}</figcaption>
    </figure>
  );
}

const tooltipStyle = {
  background: COLOR_PAPER,
  border: `1px solid ${COLOR_RULE}`,
  borderRadius: 6,
  color: COLOR_INK,
  fontSize: 12,
  boxShadow: "0 4px 12px rgb(0 0 0 / 0.06)",
};

function AccessibleCourtData({
  rows,
}: {
  rows: JurisdictionDistributionItem[];
}): React.JSX.Element {
  return (
    <table className="sr-only">
      <caption>United Kingdom judgments by court</caption>
      <thead>
        <tr>
          <th scope="col">Court</th>
          <th scope="col">Judgments</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            <td>{row.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AccessibleYearlyData({
  rows,
}: {
  rows: JurisdictionYearlyItem[];
}): React.JSX.Element {
  return (
    <table className="sr-only">
      <caption>United Kingdom judgments by year</caption>
      <thead>
        <tr>
          <th scope="col">Year</th>
          <th scope="col">Judgments</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.year}>
            <th scope="row">{row.year}</th>
            <td>{row.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function formatComputedAt(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export default function UKJudgmentsAnalysisPage(): React.JSX.Element {
  const header = (
    <PageHeader
      eyebrow={
        <Link href="/use-cases" className={textLinkClass}>
          Use cases
        </Link>
      }
      title="United Kingdom judgments"
      description="How many UK judgments are indexed, which courts they come from and which years they cover. Every figure is read live from the UK-scoped dashboard statistics."
      actions={
        <EditorialButton href="/search" arrow>
          Search judgments
        </EditorialButton>
      }
    />
  );
  const query = useDashboardStats();
  const ukStats = useMemo(
    () => (query.data ? selectUKDashboardStats(query.data) : null),
    [query.data],
  );

  if (query.isLoading || !ukStats) {
    if (query.isError) {
      const message =
        query.error instanceof Error
          ? query.error.message
          : "Statistics could not be loaded.";
      return (
        <ContentPage width="wide">
          {header}
          <div
            role="alert"
            className={cn(cardClass, "flex flex-col items-start gap-3 p-6")}
          >
            <h2 className="text-[15px] font-medium text-foreground">
              UK judgment statistics could not be loaded
            </h2>
            <p className="text-sm text-ink-soft">{message}</p>
            <EditorialButton
              variant="secondary"
              size="sm"
              onClick={() => void query.refetch()}
            >
              Retry
            </EditorialButton>
          </div>
        </ContentPage>
      );
    }

    return (
      <ContentPage width="wide">
        {header}
        <div role="status" aria-live="polite" className="flex flex-col gap-4">
          <span className="sr-only">
            Loading United Kingdom judgment statistics
          </span>
          <div className="h-[88px] animate-pulse rounded-lg bg-muted" />
          <ChartLoadingState />
        </div>
      </ContentPage>
    );
  }

  const hasAnyData =
    ukStats.totalJudgments > 0 ||
    ukStats.topCourts.length > 0 ||
    ukStats.yearlyTrend.length > 0;

  if (!hasAnyData) {
    return (
      <ContentPage width="wide">
        {header}
        <div
          role="status"
          className={cn(cardClass, "flex flex-col items-start gap-2 p-6")}
        >
          <h2 className="text-[15px] font-medium text-foreground">
            No UK statistics yet
          </h2>
          <p className="text-sm text-ink-soft">
            No United Kingdom judgment statistics are available yet. This page
            fills in once UK judgments are indexed.
          </p>
        </div>
      </ContentPage>
    );
  }

  const computedAt = formatComputedAt(ukStats.computedAt);
  const firstYear = ukStats.yearlyTrend.at(0)?.year;
  const lastYear = ukStats.yearlyTrend.at(-1)?.year;
  const yearSpan =
    firstYear === undefined
      ? "No yearly series"
      : firstYear === lastYear
        ? String(firstYear)
        : `${firstYear}–${lastYear}`;
  const displayedCourts = ukStats.topCourts.slice(0, 10);
  const source = computedAt
    ? `Source: dashboard statistics, ${computedAt}`
    : "Source: dashboard statistics";

  return (
    <ContentPage width="wide">
      {header}

      <section aria-labelledby="uk-coverage-heading">
        <h2 id="uk-coverage-heading" className="sr-only">
          United Kingdom corpus coverage
        </h2>
        <div
          className={cn(cardClass, "grid grid-cols-3 divide-x divide-border")}
        >
          <div data-testid="uk-total-judgments">
            <StatTile label="UK judgments" value={ukStats.totalJudgments} />
          </div>
          <StatTile label="Courts shown" value={displayedCourts.length} />
          <StatTile
            label="Years represented"
            value={ukStats.yearlyTrend.length}
            detail={yearSpan}
          />
        </div>
      </section>

      <ContentSection
        id="uk-charts"
        title="Coverage"
        description="Counts include only records classified with the UK jurisdiction. The latest year may be incomplete."
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard
            title="Judgments by court"
            description="The ten courts with the most indexed judgments."
            source={source}
          >
            {displayedCourts.length === 0 ? (
              <EmptyChart>No court breakdown is available.</EmptyChart>
            ) : (
              <>
                <div
                  role="img"
                  aria-label="UK judgments by court"
                  className="h-[320px] w-full"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={displayedCourts}
                      layout="vertical"
                      margin={{ top: 4, right: 20, bottom: 4, left: 12 }}
                    >
                      <CartesianGrid stroke={COLOR_RULE} horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: COLOR_INK_SOFT, fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: COLOR_RULE_STRONG }}
                        tickFormatter={(value: number) =>
                          formatStatNumber(value)
                        }
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={128}
                        tick={{ fill: COLOR_INK, fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: COLOR_RULE_STRONG }}
                      />
                      <Tooltip
                        cursor={{ fill: COLOR_PANEL }}
                        contentStyle={tooltipStyle}
                      />
                      <Bar
                        dataKey="count"
                        name="Judgments"
                        fill={COLOR_ACCENT}
                        radius={[0, 2, 2, 0]}
                        maxBarSize={20}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <AccessibleCourtData rows={displayedCourts} />
              </>
            )}
          </ChartCard>

          <ChartCard
            title="Judgments by year"
            description="Indexed UK judgments per year of the decision."
            source={source}
          >
            {ukStats.yearlyTrend.length === 0 ? (
              <EmptyChart>No yearly breakdown is available.</EmptyChart>
            ) : (
              <>
                <div
                  role="img"
                  aria-label="UK judgments by year"
                  className="h-[320px] w-full"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={ukStats.yearlyTrend}
                      margin={{ top: 4, right: 12, bottom: 4, left: 0 }}
                    >
                      <CartesianGrid stroke={COLOR_RULE} vertical={false} />
                      <XAxis
                        dataKey="year"
                        tick={{ fill: COLOR_INK_SOFT, fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: COLOR_RULE_STRONG }}
                      />
                      <YAxis
                        tick={{ fill: COLOR_INK_SOFT, fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: COLOR_RULE_STRONG }}
                        tickFormatter={(value: number) =>
                          formatStatNumber(value)
                        }
                      />
                      <Tooltip
                        cursor={{ fill: COLOR_PANEL }}
                        contentStyle={tooltipStyle}
                      />
                      <Bar
                        dataKey="count"
                        name="Judgments"
                        fill={COLOR_ACCENT}
                        radius={[2, 2, 0, 0]}
                        maxBarSize={32}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <AccessibleYearlyData rows={ukStats.yearlyTrend} />
              </>
            )}
          </ChartCard>
        </div>
      </ContentSection>

      <ContentSection id="uk-reading" title="Reading these figures">
        <Prose className="max-w-3xl">
          <p>
            The court breakdown shows where the indexed material comes from. The
            yearly series shows how far back coverage goes and where it thins
            out. Check both before you draw conclusions from a search over the
            UK set.
          </p>
          <p>
            These are not illustrative numbers. They come from the dashboard
            statistics endpoint and count only records marked with the UK
            jurisdiction.
          </p>
        </Prose>
      </ContentSection>
    </ContentPage>
  );
}
