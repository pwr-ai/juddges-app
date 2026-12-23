"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ContentType } from "recharts/types/component/Tooltip";
import type {
  NameType,
  ValueType,
} from "recharts/types/component/DefaultTooltipContent";
import { ArrowDownRight, ArrowUpRight, Loader2, Minus } from "lucide-react";
import { PageContainer } from "@/lib/styles/components";
import { Stat } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import {
  PageHeader,
  Panel,
  PanelNote,
  chartFrameClassName,
  statClassName,
} from "@/components/charts/layout";
import {
  useTopicModeling,
  DEFAULT_TOPIC_MODELING_REQUEST,
  TREND_META,
  type Topic,
  type TopicTrend,
} from "@/lib/api/topic-modeling";
import { cleanDocumentIdForUrl } from "@/lib/document-utils";

// Registry values; recharts writes these into SVG attributes, where CSS variables don't resolve.
const COLOR_ACCENT = "#2E5A4B";
const COLOR_TICK = "#6B6B74";
const COLOR_GRID = "#E4E4E7";
const COLOR_AXIS = "#C8C8CE";

const TREND_ICON: Record<TopicTrend, React.ElementType> = {
  emerging: ArrowUpRight,
  declining: ArrowDownRight,
  stable: Minus,
};

function TrendLabel({ trend }: { trend: TopicTrend }): React.JSX.Element {
  const Icon = TREND_ICON[trend];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-xs text-ink-soft"
      title={TREND_META[trend].description}
    >
      <Icon className="size-4 text-ink-muted" aria-hidden />
      {TREND_META[trend].label}
    </span>
  );
}

const renderTopicTooltip: ContentType<ValueType, NameType> =
  function TopicTooltipRender(props): React.ReactElement | null {
    const { active, payload, label } = props;
    if (!active || !payload || payload.length === 0) return null;
    const point = payload[0];
    return (
      <div className="rounded-md border border-border bg-card px-3 py-2 text-sm shadow-sm">
        <div className="text-xs text-ink-muted">{String(label)}</div>
        <div className="mt-0.5 flex items-baseline gap-3 text-foreground">
          <span>Prevalence</span>
          <span className="tabular-nums">
            {typeof point.value === "number"
              ? point.value.toFixed(3)
              : String(point.value)}
          </span>
        </div>
      </div>
    );
  };

function TopicCard({
  topic,
  rank,
  onOpenDocument,
}: {
  topic: Topic;
  rank: number;
  onOpenDocument: (documentId: string) => void;
}): React.JSX.Element {
  const chartData = useMemo(
    () =>
      topic.time_series.map((period) => ({
        period: period.period_label,
        weight: period.topic_weight,
      })),
    [topic.time_series],
  );

  const maxKeywordWeight = topic.keywords[0]?.weight ?? 1;

  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-card p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-ink-muted">Topic {rank}</span>
          <h2 className="text-base font-medium leading-6 text-foreground">{topic.label}</h2>
        </div>
        <TrendLabel trend={topic.trend} />
      </header>

      <ul aria-label="Keywords" className="flex flex-wrap gap-1.5">
        {topic.keywords.map((kw) => {
          const intensity = maxKeywordWeight ? kw.weight / maxKeywordWeight : 0;
          return (
            <li
              key={kw.word}
              className="inline-flex h-6 items-center rounded-sm border border-border px-2 text-xs"
              style={{ color: `color-mix(in srgb, var(--foreground) ${Math.round(55 + intensity * 45)}%, transparent)` }}
              title={`Weight ${kw.weight.toFixed(4)}`}
            >
              {kw.word}
            </li>
          );
        })}
      </ul>

      {chartData.length > 1 && (
        <div className={`h-28 w-full ${chartFrameClassName}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid stroke={COLOR_GRID} vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 10, fill: COLOR_TICK }}
                axisLine={{ stroke: COLOR_AXIS }}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis hide />
              <Tooltip content={renderTopicTooltip} cursor={{ stroke: COLOR_AXIS }} />
              <Area
                type="monotone"
                dataKey="weight"
                stroke={COLOR_ACCENT}
                strokeWidth={1.5}
                fill={COLOR_ACCENT}
                fillOpacity={0.08}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex flex-col gap-1 border-t border-border pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[13px] font-medium text-ink-soft">Representative judgments</h3>
          <span className="text-xs tabular-nums text-ink-muted">
            {topic.document_count} {topic.document_count === 1 ? "judgment" : "judgments"}
          </span>
        </div>
        {topic.top_documents.length === 0 ? (
          <PanelNote>No judgment is relevant enough to show here.</PanelNote>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {topic.top_documents.slice(0, 5).map((doc) => (
              <li key={doc.document_id}>
                <button
                  type="button"
                  onClick={() => onOpenDocument(doc.document_id)}
                  className="flex h-8 w-full items-center justify-between gap-3 rounded-md px-2 text-left transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate text-sm text-foreground">{doc.title || doc.document_id}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-muted" title="Relevance">
                    {Math.round(doc.relevance * 100)}%
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

function TopicGridSkeleton(): React.JSX.Element {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] gap-4" aria-busy="true">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
          <div className="h-6 w-2/3 animate-pulse rounded bg-muted" />
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 6 }).map((__, j) => (
              <div key={j} className="h-6 w-16 animate-pulse rounded-sm bg-muted" />
            ))}
          </div>
          <div className="h-28 w-full animate-pulse rounded-md bg-muted" />
        </div>
      ))}
    </div>
  );
}

export default function TopicModelingPage(): React.JSX.Element {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);

  const { data, isFetching, isError, error, refetch } = useTopicModeling(
    DEFAULT_TOPIC_MODELING_REQUEST,
    { enabled },
  );

  const handleAnalyze = (): void => {
    if (!enabled) {
      setEnabled(true);
    } else {
      void refetch();
    }
  };

  const handleOpenDocument = (documentId: string): void => {
    const cleanId = cleanDocumentIdForUrl(documentId);
    router.push(`/documents/${cleanId}?from=topic-modeling`);
  };

  const topics = data?.topics ?? [];
  const stats = data?.statistics;

  return (
    <PageContainer width="standard">
      <PageHeader
        title="Topic modeling"
        description="Finds recurring themes in the indexed judgments with NMF over TF-IDF features. Each topic lists its keywords, how often it appears over time and its most representative judgments. Use it to explore, not as a fixed taxonomy."
        action={
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <Button onClick={handleAnalyze} disabled={isFetching} className="min-w-40">
              {isFetching && <Loader2 className="animate-spin" aria-hidden />}
              {isFetching ? "Analyzing" : data ? "Run again" : "Run analysis"}
            </Button>
            <span className="text-xs text-ink-muted">Up to 10 runs an hour</span>
          </div>
        }
      />

      {stats && (
        <section aria-label="Run summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Topics", value: stats.num_topics.toLocaleString() },
            { label: "Judgments analyzed", value: stats.total_documents.toLocaleString() },
            { label: "Dated, used for trends", value: stats.documents_with_dates.toLocaleString() },
            { label: "Average coherence", value: `${Math.round(stats.avg_topic_coherence * 100)}%` },
          ].map((s) => (
            <div key={s.label} className="rounded-lg border border-border bg-card p-5">
              <Stat static size="sm" value={s.value} label={s.label} className={statClassName} />
            </div>
          ))}
        </section>
      )}

      {isError && (
        <Panel title="Topics could not be analyzed">
          <p className="text-sm leading-5 text-ink-soft">
            {error instanceof Error
              ? error.message
              : "The topic analysis did not finish. Try again in a moment."}
          </p>
          <div className="mt-4">
            <Button variant="outline" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        </Panel>
      )}

      {!enabled && !data && !isError && (
        <div className="rounded-lg border border-border bg-card px-6 py-12 text-center sm:px-12">
          <p className="mx-auto max-w-xl text-[15px] leading-6 text-ink-soft">
            Run an analysis to find the recurring themes across the judgments.
          </p>
        </div>
      )}

      {isFetching && !data && <TopicGridSkeleton />}

      {!isFetching && enabled && !isError && topics.length === 0 && data && (
        <div className="rounded-lg border border-border bg-card px-6 py-12 text-center sm:px-12">
          <p className="mx-auto max-w-xl text-[15px] leading-6 text-ink-soft">
            No topics could be found in the current sample of judgments.
          </p>
        </div>
      )}

      {topics.length > 0 && (
        <section aria-label="Topics" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-4">
          {topics.map((topic, index) => (
            <TopicCard
              key={topic.topic_id}
              topic={topic}
              rank={index + 1}
              onOpenDocument={handleOpenDocument}
            />
          ))}
        </section>
      )}

      {stats && (
        <p className="text-sm text-ink-muted">
          Computed in {Math.round(stats.processing_time_ms).toLocaleString()} ms
          {stats.date_range_start && stats.date_range_end
            ? ` · ${stats.date_range_start} to ${stats.date_range_end}`
            : ""}
        </p>
      )}
    </PageContainer>
  );
}
