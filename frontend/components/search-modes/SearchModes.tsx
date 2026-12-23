"use client";

import { ArrowRight, Database, Languages, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/types";
import { buildSearchHref } from "@/lib/searchHref";
import { cn } from "@/lib/utils";

/**
 * The two ways of working with judgments in this app, shown on the landing
 * page, the dashboard and the help/about pages so the split is explicit:
 *
 * - `full`: the Polish-native full corpus (~2.7M judgments, Weaviate v2).
 * - `curated`: the comparative PL + EN set (Supabase), with LLM extractions.
 *
 * The ids match the `engine` query parameter of `/search`. Mode names and
 * descriptions are the same catalog strings the `/search` switch shows
 * (`search.engine*` in `lib/i18n/translations`).
 */
export type SearchModeId = "full" | "curated";

export interface SearchMode {
  id: SearchModeId;
  icon: LucideIcon;
  labelKey: TranslationKey;
  descriptionKey: TranslationKey;
  points: readonly string[];
  cta: string;
}

export const SEARCH_MODES: readonly SearchMode[] = [
  {
    id: "full",
    icon: Database,
    labelKey: "search.engineFullLabel",
    descriptionKey: "search.engineFullDescription",
    points: [
      "Common courts and administrative courts (NSA)",
      "Hybrid semantic + keyword search tuned for Polish",
      "Exhaustive case-law research, full text of every result",
    ],
    cta: "Search the full corpus",
  },
  {
    id: "curated",
    icon: Languages,
    labelKey: "search.engineCuratedLabel",
    descriptionKey: "search.engineCuratedDescription",
    points: [
      "Two jurisdictions and two languages side by side",
      "Structured extractions with the shared base schema",
      "Filters on extracted fields, collections, export, topic comparison",
    ],
    cta: "Compare jurisdictions",
  },
];

export function searchModeHref(id: SearchModeId, q?: string): string {
  return buildSearchHref({ engine: id, q });
}

interface SearchModesOverviewProps {
  /** Live size of the curated set, e.g. from the dashboard stats. */
  curatedCount?: number | null;
  /** Tighter layout for the signed-in dashboard. */
  compact?: boolean;
  className?: string;
}

export function SearchModesOverview({
  curatedCount,
  compact = false,
  className,
}: SearchModesOverviewProps) {
  const { t, locale } = useOptionalTranslation();
  return (
    <div
      className={cn("grid grid-cols-1 gap-4 md:grid-cols-2", className)}
      data-testid="search-modes-overview"
    >
      {SEARCH_MODES.map((mode) => {
        const Icon = mode.icon;
        const label = t(mode.labelKey);
        const at = label.indexOf(" · ");
        const [name, corpus] = at < 0 ? [label, null] : [label.slice(0, at), label.slice(at + 3)];
        const liveCount =
          mode.id === "curated" && curatedCount
            ? curatedCount.toLocaleString(locale === "pl" ? "pl-PL" : "en-US")
            : null;
        return (
          <section
            key={mode.id}
            aria-labelledby={`search-mode-${mode.id}`}
            className={cn(
              "flex flex-col rounded-lg border border-border bg-card",
              compact ? "p-5" : "p-6 md:p-8"
            )}
          >
            <p className="flex items-center gap-2 text-[13px] font-medium text-ink-soft">
              <Icon className="size-4 text-ink-muted" aria-hidden />
              {corpus}
            </p>
            <h3
              id={`search-mode-${mode.id}`}
              className={cn(
                "mt-2 font-medium leading-tight text-foreground",
                compact ? "text-lg" : "text-xl"
              )}
            >
              <span className="sr-only">{label}</span>
              <span aria-hidden>{name}</span>
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t(mode.descriptionKey)}</p>
            {liveCount && (
              <p className="mt-1 text-[13px] tabular-nums text-ink-muted">
                {liveCount} · Poland · England &amp; Wales
              </p>
            )}
            <ul className="mt-4 flex flex-1 list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-ink-soft marker:text-ink-muted">
              {mode.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <div className="mt-5">
              <Button asChild variant={mode.id === "full" ? "default" : "outline"} size={compact ? "sm" : "default"}>
                <Link href={searchModeHref(mode.id)}>
                  {mode.cta}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
