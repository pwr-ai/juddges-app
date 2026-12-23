"use client";

import { useMemo, useState } from "react";

import { useTranslation } from "@/contexts/LanguageContext";
import { aggregateFieldLabel } from "@/lib/extractions/aggregate-fields";
import { formatEnumOptionLabel } from "@/lib/extractions/base-schema-filter-config";
import type { PrecedentCohortItem } from "@/lib/api/advanced";
import {
  COHORT_GROUP_FIELDS,
  type CohortFilter,
  type CohortGroupField,
  cohortHeadline,
  groupCohort,
} from "@/lib/precedents/cohort-grouping";
import { FieldCard } from "@/app/search/extractions/_components/FieldCard";

export interface CohortInsightsProps {
  cohort: PrecedentCohortItem[];
  filter: CohortFilter | null;
  /** How many of the ranked precedents survive the active filter. */
  filteredRankedCount: number;
  /** How many ranked precedents there are before any cohort filter applies. */
  totalRankedCount: number;
  onFilterChange: (filter: CohortFilter | null) => void;
}

/**
 * "In similar cases…" — the Explore chart over a similarity cohort instead of a
 * filter cohort (spec §7.2). Grouping is client-side; the backend only supplies
 * the raw candidates.
 */
export function CohortInsights({
  cohort,
  filter,
  filteredRankedCount,
  totalRankedCount,
  onFilterChange,
}: CohortInsightsProps) {
  const { t } = useTranslation();
  const [field, setField] = useState<CohortGroupField>(COHORT_GROUP_FIELDS[0]);

  const aggregate = useMemo(() => groupCohort(cohort, field), [cohort, field]);
  const headline = useMemo(() => cohortHeadline(cohort, field), [cohort, field]);

  if (cohort.length === 0) return null;

  return (
    <section
      className="rounded-lg border border-border bg-card p-4"
      aria-label={t("precedents.cohortTitle")}
      data-testid="cohort-insights"
    >
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-medium text-foreground">
          {t("precedents.cohortTitle")}
        </h2>
        <label className="flex items-center gap-2 text-[13px] text-ink-soft">
          {t("precedents.cohortGroupBy")}
          <select
            aria-label={t("precedents.cohortGroupBy")}
            value={field}
            onChange={(e) => {
              setField(e.target.value as CohortGroupField);
              onFilterChange(null);
            }}
            className="h-8 rounded-md border border-input bg-card px-2 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {COHORT_GROUP_FIELDS.map((f) => (
              <option key={f} value={f}>
                {aggregateFieldLabel(f)}
              </option>
            ))}
          </select>
        </label>
      </header>

      {headline ? (
        <p className="mb-3 text-[15px] leading-6 text-foreground" aria-live="polite">
          {t("precedents.cohortHeadline", {
            count: headline.count,
            total: cohort.length,
            value: formatEnumOptionLabel(field, headline.value),
          })}
        </p>
      ) : (
        <p className="mb-3 text-sm text-ink-soft">{t("precedents.cohortEmpty")}</p>
      )}

      <FieldCard
        field={field}
        aggregate={aggregate}
        sampleN={cohort.length}
        yAxis="count"
        onBarClick={(clickedField, value) =>
          onFilterChange({ field: clickedField as CohortGroupField, value })
        }
      />

      {filter && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-[13px] tabular-nums text-ink-soft">
            {t("precedents.cohortFilterActive", {
              value: formatEnumOptionLabel(filter.field, filter.value),
              count: filteredRankedCount,
              total: totalRankedCount,
            })}
          </span>
          <button
            type="button"
            onClick={() => onFilterChange(null)}
            className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            {t("precedents.cohortClearFilter")}
          </button>
        </div>
      )}

      {filter && filteredRankedCount === 0 && (
        <p className="mt-2 text-sm text-ink-soft">{t("precedents.cohortNoRanked")}</p>
      )}
    </section>
  );
}
