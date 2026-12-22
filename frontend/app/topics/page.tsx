"use client";

import { buildSearchHref } from "@/lib/searchHref";
import React, { useMemo, useState } from "react";
import Link from "next/link";

import { useAuth } from "@/contexts/AuthContext";
import {
  useMyTopicClicks,
  useTopicsMeta,
  useTrendingTopics,
  type TrendingTopic,
} from "@/lib/api/topics";
import { PageContainer } from "@/lib/styles/components";
import { PageHeader, Panel, PanelNote } from "@/components/charts/layout";
import { cn, pluralizeEn } from "@/lib/utils";

/** Build a /search link that pre-fills the query with a topic label. */
function topicSearchHref(topicId: string): string {
  return buildSearchHref({ q: topicId });
}

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

function jurisdictionLabel(value: string | null): string | null {
  if (!value) return null;
  return value.toUpperCase();
}

const topicLinkClass =
  "truncate text-sm font-medium text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

function ListSkeleton({ rows = 6 }: { rows?: number }): React.JSX.Element {
  return (
    <ul className="flex flex-col">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="flex h-14 items-center gap-3 border-b border-border last:border-0">
          <div className="h-5 w-6 animate-pulse rounded bg-muted" />
          <div className="h-5 flex-1 animate-pulse rounded bg-muted" />
          <div className="h-5 w-20 animate-pulse rounded bg-muted" />
        </li>
      ))}
    </ul>
  );
}

function Legend(): React.JSX.Element {
  return (
    <span className="flex items-center gap-4 text-xs text-ink-muted">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2 rounded-full bg-primary" />
        Poland
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2 rounded-full bg-chart-3" />
        UK
      </span>
    </span>
  );
}

/** Thin stacked PL/UK bar for the cross-lingual click split. */
function JurisdictionSplitBar({
  topic,
}: {
  topic: TrendingTopic;
}): React.JSX.Element {
  const total = Math.max(1, topic.click_count);
  const plPct = (topic.pl_count / total) * 100;
  const ukPct = (topic.uk_count / total) * 100;
  const otherPct = (topic.other_count / total) * 100;
  return (
    <div
      className="flex h-1 w-full gap-px overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={`PL ${topic.pl_count}, UK ${topic.uk_count}, other ${topic.other_count}`}
    >
      <span className="h-full bg-primary" style={{ width: `${plPct}%` }} />
      <span className="h-full bg-chart-3" style={{ width: `${ukPct}%` }} />
      <span className="h-full bg-rule-strong" style={{ width: `${otherPct}%` }} />
    </div>
  );
}

export default function TopicsPage(): React.JSX.Element {
  const { user } = useAuth();
  const isAuthenticated = Boolean(user);

  const { data: meta } = useTopicsMeta();
  const {
    data: trending,
    isLoading: trendingLoading,
    isError: trendingError,
  } = useTrendingTopics(30, 20);
  const {
    data: myClicks,
    isLoading: myClicksLoading,
    isError: myClicksError,
  } = useMyTopicClicks(isAuthenticated, 30, 50);

  // Cross-lingual comparison: pick two trending topics to compare side by side.
  const [leftTopic, setLeftTopic] = useState<string>("");
  const [rightTopic, setRightTopic] = useState<string>("");

  const trendingById = useMemo(() => {
    const map = new Map<string, TrendingTopic>();
    (trending ?? []).forEach((t) => map.set(t.topic_id, t));
    return map;
  }, [trending]);

  const left = leftTopic ? trendingById.get(leftTopic) : undefined;
  const right = rightTopic ? trendingById.get(rightTopic) : undefined;

  const metaLine = useMemo(() => {
    if (!meta || meta.total_concepts === 0) return null;
    const parts: string[] = [];
    const generated = formatDateTime(meta.generated_at);
    if (generated) parts.push(`Snapshot from ${generated}`);
    parts.push(
      `${meta.total_concepts.toLocaleString()} ${pluralizeEn(meta.total_concepts, "topic")}`,
    );
    if (meta.jurisdictions.length > 0) {
      parts.push(meta.jurisdictions.map((j) => j.toUpperCase()).join(" and "));
    }
    return parts.join(" · ");
  }, [meta]);

  return (
    <PageContainer width="standard">
      <PageHeader
        title="Topic trends"
        description="Legal topics researchers opened most in the last 30 days, split by Polish and UK judgments. Open a topic to search it, or compare two."
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Trending topics" description="Last 30 days, by clicks" action={<Legend />}>
          {trendingLoading ? (
            <ListSkeleton rows={8} />
          ) : trendingError ? (
            <PanelNote>Trending topics could not be loaded. Try again in a moment.</PanelNote>
          ) : !trending || trending.length === 0 ? (
            <PanelNote>
              No topic activity yet. Trends appear once researchers open topic chips in search.
            </PanelNote>
          ) : (
            <ol className="flex flex-col">
              {trending.map((topic, idx) => (
                <li
                  key={topic.topic_id}
                  className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border py-3 first:pt-0 last:border-0 last:pb-0"
                >
                  <span className="text-sm tabular-nums text-ink-muted">{idx + 1}</span>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <Link href={topicSearchHref(topic.topic_id)} prefetch={false} className={topicLinkClass}>
                      {topic.topic_id}
                    </Link>
                    <JurisdictionSplitBar topic={topic} />
                  </div>
                  <div className="flex items-baseline gap-3 text-right text-xs tabular-nums text-ink-muted">
                    <span title="Clicks on Polish judgments">
                      PL <span className="tabular-nums text-ink-soft">{topic.pl_count}</span>
                    </span>
                    <span title="Clicks on UK judgments">
                      UK <span className="tabular-nums text-ink-soft">{topic.uk_count}</span>
                    </span>
                    <span className="min-w-8 text-right text-sm tabular-nums font-medium text-foreground" title="Total clicks">
                      {topic.click_count}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel title="Compare two topics" description="Clicks on Polish and UK judgments">
            {!trending || trending.length === 0 ? (
              <PanelNote>Comparison needs trending topics. It opens once there is topic activity.</PanelNote>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <TopicSelect label="First topic" value={leftTopic} onChange={setLeftTopic} options={trending} />
                  <TopicSelect label="Second topic" value={rightTopic} onChange={setRightTopic} options={trending} />
                </div>

                {left && right ? (
                  <div className="grid grid-cols-2 gap-4">
                    <CompareColumn topic={left} />
                    <CompareColumn topic={right} />
                  </div>
                ) : (
                  <PanelNote>Pick two topics to compare their clicks.</PanelNote>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Your topics" description="Topics you opened recently">
            {!isAuthenticated ? (
              <PanelNote>
                <Link href="/auth/login" className="font-medium text-primary underline-offset-4 hover:underline">
                  Sign in
                </Link>{" "}
                to see the topics you opened recently.
              </PanelNote>
            ) : myClicksLoading ? (
              <ListSkeleton rows={5} />
            ) : myClicksError ? (
              <PanelNote>Your topics could not be loaded. Try again in a moment.</PanelNote>
            ) : !myClicks || myClicks.length === 0 ? (
              <PanelNote>You haven&rsquo;t opened any topics yet. Click a topic chip in search to start.</PanelNote>
            ) : (
              <ol className="flex flex-col">
                {myClicks.map((click) => {
                  const when = formatDateTime(click.last_clicked);
                  const jur = jurisdictionLabel(click.jurisdiction);
                  return (
                    <li
                      key={click.topic_id}
                      className="flex items-center justify-between gap-3 border-b border-border py-3 first:pt-0 last:border-0 last:pb-0"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Link href={topicSearchHref(click.topic_id)} prefetch={false} className={topicLinkClass}>
                          {click.topic_id}
                        </Link>
                        {when && (
                          <p className="text-xs text-ink-muted">
                            {when}
                            {jur ? ` · ${jur}` : ""}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                        <span className="tabular-nums text-ink-soft">{click.click_count}</span> {click.click_count === 1 ? "click" : "clicks"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </div>
      </div>

      {metaLine && <p className="text-sm text-ink-muted">{metaLine}</p>}
    </PageContainer>
  );
}

function TopicSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: TrendingTopic[];
}): React.JSX.Element {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-soft">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-9 w-full min-w-0 rounded-md border border-input bg-card px-2.5 text-sm text-foreground",
          "transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <option value="">Choose a topic</option>
        {options.map((t) => (
          <option key={t.topic_id} value={t.topic_id}>
            {t.topic_id}
          </option>
        ))}
      </select>
    </label>
  );
}

function CompareColumn({ topic }: { topic: TrendingTopic }): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-2 border-t border-border pt-3">
      <Link href={topicSearchHref(topic.topic_id)} prefetch={false} className={cn(topicLinkClass, "block")}>
        {topic.topic_id}
      </Link>
      <JurisdictionSplitBar topic={topic} />
      <dl className="flex flex-col gap-1 text-sm tabular-nums">
        <div className="flex items-baseline justify-between">
          <dt className="text-ink-soft">Poland</dt>
          <dd className="tabular-nums text-foreground">{topic.pl_count}</dd>
        </div>
        <div className="flex items-baseline justify-between">
          <dt className="text-ink-soft">UK</dt>
          <dd className="tabular-nums text-foreground">{topic.uk_count}</dd>
        </div>
        <div className="flex items-baseline justify-between border-t border-border pt-1">
          <dt className="text-ink-soft">Total</dt>
          <dd className="tabular-nums font-medium text-foreground">{topic.click_count}</dd>
        </div>
      </dl>
    </div>
  );
}
