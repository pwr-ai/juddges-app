"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  searchV2,
  SearchV2Error,
  SESSION_EXPIRED_MESSAGE,
  type SearchV2Request,
  type SearchV2Response,
} from "@/lib/api/search-v2";
import { SearchV2Results } from "./SearchV2Results";

/** Backend 503 detail while the `WEAVIATE_V2_*` env is unset. */
const NOT_CONFIGURED_DETAIL = "search v2 not configured";

export const COURT_TYPE_OPTIONS = [
  { value: "", label: "Wszystkie sądy" },
  { value: "ordinary_court", label: "Sądy powszechne" },
  { value: "administrative_court", label: "Sądy administracyjne (NSA, WSA)" },
] as const;

/**
 * User-facing error text. Both kinds of 503 get their own copy: an unset env
 * is a config problem, while an unreachable stack or backend is an outage.
 */
export function searchV2ErrorMessage(error: Error): string {
  if (error instanceof SearchV2Error) {
    if (error.status === 401) return SESSION_EXPIRED_MESSAGE;
    if (error.status === 503) {
      return error.message === NOT_CONFIGURED_DETAIL
        ? "Pełna baza nieskonfigurowana: wyszukiwarka pełnej bazy nie jest włączona na tym serwerze."
        : "Pełna baza niedostępna: usługa chwilowo nie odpowiada. Spróbuj ponownie później.";
    }
  }
  return error.message;
}

const fieldClass =
  "h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

const labelClass = "text-[13px] font-medium text-ink-soft";

/**
 * Search over the full corpus (Weaviate v2, ~2.7M Polish judgments).
 *
 * Independent of the curated search store and result cache; the page only
 * hears about the submitted query (`onSubmitQuery`) so it can keep `?q=`.
 */
export function SearchV2Panel({
  initialQuery = "",
  onSubmitQuery,
}: {
  initialQuery?: string;
  onSubmitQuery?: (query: string) => void;
}): React.JSX.Element {
  const [query, setQuery] = useState(initialQuery);
  const [courtType, setCourtType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const mutation = useMutation<SearchV2Response, Error, SearchV2Request>({
    mutationFn: (request) => searchV2(request),
  });

  const submit = (event: React.FormEvent): void => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    const request: SearchV2Request = { query: trimmed };
    if (courtType) request.court_type = [courtType];
    if (dateFrom) request.date_from = dateFrom;
    if (dateTo) request.date_to = dateTo;
    onSubmitQuery?.(trimmed);
    mutation.mutate(request);
  };

  return (
    <section aria-label="Wyszukiwanie w pełnej bazie" className="flex w-full flex-col gap-8">
      <form onSubmit={submit} className="flex w-full flex-col gap-4" role="search">
        <div className="flex w-full gap-2">
          <label htmlFor="search-v2-query" className="sr-only">
            Zapytanie (pełna baza)
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              id="search-v2-query"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj w ~2,7 mln orzeczeń…"
              maxLength={1000}
              className="h-11 w-full rounded-md border border-input bg-card pl-9 pr-3 text-base text-foreground transition-colors placeholder:text-ink-muted focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          <Button type="submit" size="lg" disabled={mutation.isPending || !query.trim()} className="min-w-28">
            {mutation.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Szukaj
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
          <label className="col-span-2 flex flex-col gap-1.5 sm:col-span-1 sm:w-64">
            <span className={labelClass}>Rodzaj sądu</span>
            <select
              value={courtType}
              onChange={(e) => setCourtType(e.target.value)}
              className={fieldClass}
            >
              {COURT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 sm:w-44">
            <span className={labelClass}>Data od</span>
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => setDateFrom(e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1.5 sm:w-44">
            <span className={labelClass}>Data do</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              className={fieldClass}
            />
          </label>
        </div>
      </form>

      {mutation.isPending && (
        <p role="status" className="text-sm text-ink-soft">
          Przeszukuję pełną bazę…
        </p>
      )}
      {mutation.isError && (
        <p role="alert" className="rounded-md border border-destructive/30 px-3 py-2 text-sm text-destructive">
          {searchV2ErrorMessage(mutation.error)}
        </p>
      )}
      {mutation.data && !mutation.isPending && <SearchV2Results response={mutation.data} />}
    </section>
  );
}
