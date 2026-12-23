"use client";

import React from "react";
import { EditorialButton } from "@/components/editorial";
import { SEARCH_MODES, searchModeHref } from "@/components/search-modes/SearchModes";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

/**
 * The two search modes as quiet cards for the landing page and the signed-in
 * home. Same data and links as `SearchModesOverview`, Registry styling.
 */
export function SearchModeCards({
  curatedCount,
  compact = false,
  className,
}: {
  curatedCount?: number | null;
  compact?: boolean;
  className?: string;
}): React.JSX.Element {
  const { t, locale } = useOptionalTranslation();
  return (
    <div
      className={cn("grid grid-cols-1 gap-4 md:grid-cols-2", className)}
      data-testid="search-modes-overview"
    >
      {SEARCH_MODES.map((mode) => {
        const label = t(mode.labelKey);
        const at = label.indexOf(" · ");
        const [name, corpus] = at < 0 ? [label, null] : [label.slice(0, at), label.slice(at + 3)];
        const liveCount =
          mode.id === "curated" && curatedCount
            ? curatedCount.toLocaleString(locale === "pl" ? "pl-PL" : "en-GB")
            : null;
        return (
          <section
            key={mode.id}
            aria-labelledby={`search-mode-${mode.id}`}
            className={cn(
              "flex flex-col gap-4 rounded-lg border border-border bg-card",
              compact ? "p-5" : "p-6",
            )}
          >
            <div className="flex flex-col gap-1">
              <h3 id={`search-mode-${mode.id}`} className="text-lg font-medium leading-7 text-foreground">
                <span className="sr-only">{label}</span>
                <span aria-hidden>{name}</span>
              </h3>
              {corpus && <p aria-hidden className="text-[13px] leading-5 text-ink-muted">{corpus}</p>}
            </div>
            <p className="text-[15px] leading-6 text-ink-soft">
              {t(mode.descriptionKey)}
              {liveCount && (
                <span className="tabular-nums text-ink-muted"> {liveCount} judgments indexed now.</span>
              )}
            </p>
            {!compact && (
              <ul className="flex flex-1 flex-col">
                {mode.points.map((point) => (
                  <li key={point} className="border-t border-border py-2.5 text-sm text-foreground">
                    {point}
                  </li>
                ))}
              </ul>
            )}
            <EditorialButton
              href={searchModeHref(mode.id)}
              variant="secondary"
              size="sm"
              arrow
              className={cn("self-start", compact && "mt-auto")}
            >
              {mode.cta}
            </EditorialButton>
          </section>
        );
      })}
    </div>
  );
}
