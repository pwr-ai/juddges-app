"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

interface ActiveFilter {
  label: string;
  onClear: () => void;
}

interface ZeroResultsEmptyStateProps {
  /** The search query that produced zero results. */
  query: string;
  /** Active filters the user can clear individually. */
  activeFilters?: ActiveFilter[];
  /** Called when the user wants to clear all filters at once. */
  onClearAllFilters?: () => void;
  /** Called when the user clicks a sample query. */
  onSampleQuery?: (q: string) => void;
  /** Additional className for the root element. */
  className?: string;
}

/**
 * A purposeful empty state for zero-result searches.
 *
 * Shows:
 * - A message naming the query, in the interface language.
 * - A short-query guard (<3 chars shows a different prompt).
 * - Active filter chips so the user can quickly clear them.
 * - Hard-coded sample queries for discovery.
 */

const SAMPLE_QUERIES = [
  "zasiedzenie nieruchomości",
  "wypadek przy pracy",
  "odszkodowanie za szkodę",
  "prawo do alimentów",
  "umowa o pracę rozwiązanie",
  "odpowiedzialność karna nieletnich",
  "unfair dismissal",
  "breach of contract damages",
];

const COPY = {
  en: {
    tooShortTitle: "Type at least 3 characters",
    tooShortBody: "Search needs at least 3 characters to match judgments.",
    title: "No judgments found",
    noResultsFor: "Nothing matched",
    try: "Try shorter or more general words, or switch between Polish and English.",
    tryFilters: "Active filters narrow the results; clear them below.",
    activeFilters: "Active filters",
    removeFilter: "Remove filter",
    clearAll: "Clear all",
    samples: "Or try one of these searches",
    searchFor: "Search for",
  },
  pl: {
    tooShortTitle: "Wpisz co najmniej 3 znaki",
    tooShortBody: "Wyszukiwanie potrzebuje co najmniej 3 znaków, aby dopasować orzeczenia.",
    title: "Nie znaleziono orzeczeń",
    noResultsFor: "Brak wyników dla",
    try: "Spróbuj krótszych lub ogólniejszych słów albo zmień język wyszukiwania.",
    tryFilters: "Aktywne filtry zawężają wyniki; możesz je usunąć poniżej.",
    activeFilters: "Aktywne filtry",
    removeFilter: "Usuń filtr",
    clearAll: "Wyczyść wszystkie",
    samples: "Albo wypróbuj jedno z tych wyszukiwań",
    searchFor: "Szukaj",
  },
} as const;

export function ZeroResultsEmptyState({
  query,
  activeFilters = [],
  onClearAllFilters,
  onSampleQuery,
  className,
}: ZeroResultsEmptyStateProps): React.JSX.Element {
  const { locale } = useOptionalTranslation();
  const c = locale === "pl" ? COPY.pl : COPY.en;
  const trimmed = query.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < 3;

  if (tooShort) {
    return (
      <div
        className={cn("flex w-full flex-col items-center px-6 py-16 text-center", className)}
        role="status"
        aria-live="polite"
      >
        <h3 className="text-base font-medium text-foreground">{c.tooShortTitle}</h3>
        <p className="mt-1 max-w-sm text-sm leading-6 text-ink-soft">{c.tooShortBody}</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex w-full max-w-xl flex-col items-center gap-6 rounded-lg border border-border bg-card px-6 py-12 text-center sm:px-10",
        className
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-medium text-foreground">{c.title}</h3>
        <p className="text-sm leading-6 text-ink-soft">
          {c.noResultsFor} <span className="font-medium text-foreground">“{trimmed}”</span>. {c.try}
          {activeFilters.length > 0 && <> {c.tryFilters}</>}
        </p>
      </div>

      {activeFilters.length > 0 && (
        <div className="flex w-full flex-col gap-2">
          <p className="text-[13px] font-medium text-ink-soft">{c.activeFilters}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {activeFilters.map((filter) => (
              <button
                key={filter.label}
                onClick={filter.onClear}
                aria-label={`${c.removeFilter}: ${filter.label}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-3 text-sm text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {filter.label}
                <X className="size-4 text-ink-muted" aria-hidden="true" />
              </button>
            ))}
            {onClearAllFilters && (
              <Button variant="ghost" size="sm" onClick={onClearAllFilters}>
                {c.clearAll}
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="flex w-full flex-col gap-3 border-t border-border pt-6">
        <p className="text-[13px] font-medium text-ink-soft">{c.samples}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {SAMPLE_QUERIES.map((sq) => (
            <button
              key={sq}
              onClick={() => onSampleQuery?.(sq)}
              aria-label={`${c.searchFor}: ${sq}`}
              className="inline-flex h-8 items-center rounded-md border border-border bg-card px-3 text-sm text-foreground transition-[background-color,border-color,transform] duration-150 hover:border-input hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {sq}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
