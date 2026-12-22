"use client";

import { useEffect, useMemo } from "react";

import { Headline } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { useCompare } from "@/lib/compare/api";
import { buildComparePermalink } from "@/lib/compare/permalink";
import { fieldsByTier } from "@/lib/compare/tiers";
import type { CompareRequest, CompareResponse } from "@/lib/compare/types";
import { applyDrawerChange, toDrawerFilters } from "@/lib/extractions/drawer-adapter";
import { countActive, useExtractedDataFilters } from "@/lib/extractions/use-extracted-data-filters";
import logger from "@/lib/logger";
import { ErrorCard, PageContainer } from "@/lib/styles/components";
import { cn } from "@/lib/utils";

import { CompareFilterBar } from "./CompareFilterBar";
import { CompareTotals } from "./CompareTotals";
import { ExportMenu } from "./ExportMenu";
import { FieldComparisonFigure } from "./FieldComparisonFigure";
import { UnavailableFields } from "./UnavailableFields";

const pageLogger = logger.child("ComparePage");

const SIDES = ["PL", "UK"] as const;

/** Exported for reuse by PairContent's extension-schema section (Task 18). */
export function TierSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} role="region" className="flex flex-col gap-4">
      <h2 id={id} className="text-base font-medium text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function IgnoredFiltersNotice({ keys }: { keys: string[] }) {
  const { t } = useTranslation();
  if (keys.length === 0) return null;
  const hasJurisdiction = keys.includes("jurisdiction");
  const others = keys.filter((k) => k !== "jurisdiction");
  return (
    <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-foreground">
      {hasJurisdiction ? t("compare.jurisdictionIgnored") : t("compare.filterKeysIgnored")}
      {others.length > 0 && <span className="ml-2 font-mono text-[13px] text-ink-soft">({others.join(", ")})</span>}
    </p>
  );
}

export interface CompareViewProps {
  data: CompareResponse;
  request: CompareRequest;
  /** Task 17 mounts the save-pair dialog behind this; no handler → no button. */
  onSavePair?: () => void;
  /**
   * Override the `?f=…&q=…` deep link `buildComparePermalink` would compute
   * from `request`. `/compare/[pairId]` (Task 18) passes `buildPairPermalink`
   * here instead — the pair has its own stable, shorter URL.
   */
  permalink?: string;
  /** Replaces the default CSV export of `request` (the pair page has its own endpoint). */
  onExport?: () => Promise<void>;
}

/**
 * Pure presentation of one `CompareResponse`: totals, export, figures by
 * coverage tier. `primary` fields lead; `partial` follow with a coverage
 * badge; `unavailable` are listed in words; `empty` (no data on either side)
 * are hidden — nothing is ever drawn as a 0 % bar.
 */
export function CompareView({
  data,
  request,
  onSavePair,
  permalink: permalinkOverride,
  onExport,
}: CompareViewProps) {
  const { t } = useTranslation();
  const { primary, partial, unavailable: allUnavailable } = fieldsByTier(data.fields);
  const nothing = (data.totals.PL ?? 0) === 0 && (data.totals.UK ?? 0) === 0;
  // One side has no matches while the other has: every field is "unavailable"
  // only because of that, so say it once instead of once per field.
  const emptySides = nothing ? [] : SIDES.filter((j) => (data.totals[j] ?? 0) === 0);
  const unavailable = allUnavailable.filter(
    (f) => f.missing_in.length === 0 || !f.missing_in.every((j) => (emptySides as readonly string[]).includes(j)),
  );
  const permalink = permalinkOverride ?? buildComparePermalink(request.filters, request.text_query ?? "");
  let figure = 0;

  return (
    <div className="flex flex-col gap-12">
      <IgnoredFiltersNotice keys={data.ignored_filter_keys} />

      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <CompareTotals totals={data.totals} />
        <div className="flex flex-wrap items-center gap-3">
          <ExportMenu request={request} permalink={permalink} onExport={onExport} />
          {onSavePair && !nothing && emptySides.length === 0 && (
            <Button onClick={onSavePair}>{t("compare.savePair")}</Button>
          )}
        </div>
      </div>

      {nothing ? (
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-medium text-foreground">{t("compare.noMatchesTitle")}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-soft">{t("compare.noMatchesBody")}</p>
        </div>
      ) : (
        <>
          {emptySides.map((j) => (
            <p key={j} role="status" className="border border-rule bg-parchment-deep px-3 py-2 text-sm text-ink">
              {t("compare.noSideMatches", { jurisdiction: j, other: j === "PL" ? "UK" : "PL" })}
            </p>
          ))}
          {primary.length > 0 && (
            <TierSection id="compare-primary" title={t("compare.sectionPrimary")}>
              <div className="grid gap-8 lg:grid-cols-2">
                {primary.map((f) => (
                  <FieldComparisonFigure key={f.field} field={f} index={++figure} />
                ))}
              </div>
            </TierSection>
          )}
          {partial.length > 0 && (
            <TierSection id="compare-partial" title={t("compare.sectionPartial")}>
              <div className="grid gap-8 lg:grid-cols-2">
                {partial.map((f) => (
                  <FieldComparisonFigure key={f.field} field={f} index={++figure} />
                ))}
              </div>
            </TierSection>
          )}
          {unavailable.length > 0 && (
            <TierSection id="compare-unavailable" title={t("compare.sectionUnavailable")}>
              <UnavailableFields fields={unavailable} />
            </TierSection>
          )}
        </>
      )}

      <p className="max-w-[68ch] border-t border-border pt-6 text-[13px] leading-5 text-ink-muted">{t("compare.dataNote")}</p>
    </div>
  );
}

/**
 * `/compare` page body. Filter state lives in the URL via the same hook and
 * codec as /search/extractions, so a `?f=…&q=…` link is portable between the
 * two pages. The comparison only runs once something is filtered — an
 * unfiltered compare would tally the whole corpus twice.
 */
export function CompareContent({ onSavePair }: { onSavePair?: (request: CompareRequest) => void } = {}) {
  const { t } = useTranslation();
  const { filters, textQuery, setFilters, setTextQuery, applyNlResult, removeFilter, clearAll } =
    useExtractedDataFilters();

  const active = countActive(filters) > 0 || textQuery.trim() !== "";
  const request = useMemo<CompareRequest>(
    () => ({ filters, text_query: textQuery.trim() || null }),
    [filters, textQuery],
  );
  const query = useCompare(request, active);

  useEffect(() => {
    if (query.error) pageLogger.error("Compare failed", query.error);
  }, [query.error]);

  const resetDrawer = () => {
    const next = { ...filters } as Record<string, unknown>;
    for (const field of Object.keys(toDrawerFilters(filters))) delete next[field];
    setFilters(next as typeof filters);
  };

  return (
    <PageContainer width="medium">
        <header className="flex max-w-2xl flex-col gap-2">
          <Headline as="h1">{t("compare.pageTitle")}</Headline>
          <p className="text-[15px] leading-6 text-ink-soft">{t("compare.pageSubtitle")}</p>
        </header>

        <CompareFilterBar
          filters={filters}
          textQuery={textQuery}
          onApply={applyNlResult}
          onTextQuery={setTextQuery}
          onRemove={removeFilter}
          onClearText={() => setTextQuery("")}
          onClearAll={clearAll}
          onDrawerChange={(field, value) => setFilters(applyDrawerChange(filters, field, value))}
          onDrawerReset={resetDrawer}
        />

        {!active && (
          <div className="flex flex-col items-center gap-1 rounded-lg border border-border bg-card px-6 py-12 text-center">
            <h2 className="text-lg font-medium text-foreground">{t("compare.emptyTitle")}</h2>
            <p className="max-w-md text-sm leading-6 text-ink-soft">{t("compare.emptyBody")}</p>
          </div>
        )}

        {active && query.isPending && (
          <p role="status" aria-busy className="text-sm text-ink-soft">
            {t("compare.loading")}
          </p>
        )}

        {active && query.isError && (
          <div role="alert">
            <ErrorCard
              title={t("common.error")}
              message={t("compare.loadError")}
              onRetry={() => {
                void query.refetch();
              }}
              retryLabel={t("common.retry")}
            />
          </div>
        )}

        {active && query.data && (
          <div aria-busy={query.isFetching} className={cn("transition-opacity duration-200", query.isFetching && "opacity-60")}>
            <CompareView
              data={query.data}
              request={request}
              onSavePair={onSavePair ? () => onSavePair(request) : undefined}
            />
          </div>
        )}
    </PageContainer>
  );
}
