"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Trash2,
  Clock,
  ArrowRight,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { Headline } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, PageContainer } from "@/lib/styles/components";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import {
  getUserSearchHistory,
  clearUserSearchHistory,
  HISTORY_DISPLAY_LIMIT,
  UserSearchHistoryItem,
} from "@/lib/api/search-history";
import { useSavedSearchStore } from "@/lib/store/savedSearchStore";
import {
  buildHistoryRerunHref,
  describeHistoryFilters,
  dedupeHistory,
  formatHistoryHitCount,
  historyLanguages,
  isAutocompleteRow,
  isNlFilterRow,
  parseHistoryFilters,
  savedSearchKey,
  savedSearchKeyOf,
} from "@/lib/search-history/restore";
import type { SavedSearch } from "@/types/saved-search";
import { PinToggle } from "./_components/PinToggle";
import { PinnedSearches } from "./_components/PinnedSearches";

export default function SearchHistoryPage(): React.JSX.Element {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [history, setHistory] = useState<UserSearchHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Busy marker for an in-flight pin/unpin: a history key or a saved-search id.
  const [busyPin, setBusyPin] = useState<string | null>(null);
  const savedSearches = useSavedSearchStore((s) => s.searches);

  // isLoading starts true, so the effect does not reset it; a manual retry
  // resets loading/error in the click handler and re-runs the effect.
  const [retryKey, setRetryKey] = useState(0);
  const retryHistory = () => {
    setIsLoading(true);
    setError(null);
    setRetryKey((key) => key + 1);
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push("/auth/login?redirect=/history");
      return;
    }
    let cancelled = false;
    const fetchHistory = async () => {
      try {
        // 500 is the backend max: autocomplete rows can fill most of the window.
        const data = await getUserSearchHistory(30, 500);
        if (cancelled) return;
        setHistory(dedupeHistory(data.filter((i) => !isAutocompleteRow(i)), HISTORY_DISPLAY_LIMIT));
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load search history.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void fetchHistory();
    // Pins are rows of saved_searches (owner-scoped RLS): any signed-in user.
    void useSavedSearchStore.getState().fetchSearches();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading, router, retryKey]);

  // GET /api/saved-searches also returns other users' is_shared rows: those
  // are listed read-only and never mark a history row as pinned.
  const ownPinned = savedSearches.filter((s) => s.user_id === user?.id);
  const sharedPinned = savedSearches.filter((s) => s.user_id !== user?.id);
  const pinnedByKey = new Map<string, SavedSearch>();
  for (const saved of ownPinned) {
    const key = savedSearchKeyOf(saved);
    if (!pinnedByKey.has(key)) pinnedByKey.set(key, saved);
  }

  const unpin = async (saved: SavedSearch, busyMarker: string) => {
    setBusyPin(busyMarker);
    try {
      const ok = await useSavedSearchStore.getState().deleteSearch(saved.id);
      if (!ok) setError("Failed to unpin search.");
    } finally {
      setBusyPin(null);
    }
  };

  const handleTogglePin = async (item: UserSearchHistoryItem) => {
    const parsed = parseHistoryFilters(item.filters);
    const languages = historyLanguages(parsed);
    const key = savedSearchKey(item.query, languages, parsed.baseFilters);
    const existing = pinnedByKey.get(key);
    if (existing) {
      await unpin(existing, key);
      return;
    }
    setBusyPin(key);
    try {
      const created = await useSavedSearchStore.getState().createSearch({
        name: item.query.trim().slice(0, 200),
        query: item.query,
        languages,
        search_config: { baseFilters: parsed.baseFilters },
        search_mode: "thinking",
      });
      if (!created) setError("Failed to pin search.");
    } finally {
      setBusyPin(null);
    }
  };

  const filterText = searchFilter.toLowerCase();
  const matchesFilter = (saved: SavedSearch) =>
    saved.name.toLowerCase().includes(filterText) ||
    saved.query.toLowerCase().includes(filterText);

  const handleClearHistory = async () => {
    setIsClearing(true);
    try {
      await clearUserSearchHistory();
      setHistory([]);
      setIsConfirmingClear(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear history.");
    } finally {
      setIsClearing(false);
    }
  };

  const filteredHistory = history.filter((item) =>
    item.query.toLowerCase().includes(searchFilter.toLowerCase())
  );

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    } catch {
      return dateStr;
    }
  };

  if (authLoading || (!user && isLoading)) {
    return (
      <PageContainer width="medium">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-6 w-96 max-w-full" />
        </div>
        <Skeleton className="h-64 rounded-lg" />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="medium">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex max-w-2xl flex-col gap-2">
          <Headline as="h1">Search history</Headline>
          <p className="text-[15px] leading-6 text-ink-soft">
            Your last {HISTORY_DISPLAY_LIMIT} executed searches. Open one to restore its filters, or pin it to keep it at the top.
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex h-9 shrink-0 items-center gap-2">
            {!isConfirmingClear ? (
              <Button variant="outline" onClick={() => setIsConfirmingClear(true)}>
                <Trash2 aria-hidden />
                Clear history
              </Button>
            ) : (
              <>
                <span className="text-sm text-ink-soft">Delete all searches?</span>
                <Button variant="ghost" onClick={() => setIsConfirmingClear(false)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={handleClearHistory} disabled={isClearing} className="min-w-24">
                  {isClearing && <RefreshCw className="animate-spin" aria-hidden />}
                  Delete
                </Button>
              </>
            )}
          </div>
        )}
      </header>

      {history.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
            <Input
              type="search"
              placeholder="Filter history"
              aria-label="Filter history"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="h-9 pl-9"
            />
          </div>

          <div className="flex items-center gap-2 text-sm tabular-nums text-ink-muted">
            <span>{filteredHistory.length} of {history.length}</span>
            <Button
              variant="ghost"
              size="icon"
              onClick={retryHistory}
              className="size-8"
              aria-label="Refresh history"
              title="Refresh history"
            >
              <RefreshCw className={cn("size-4", isLoading && "animate-spin")} />
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-card px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <PinnedSearches
        pinned={ownPinned.filter(matchesFilter)}
        shared={sharedPinned.filter(matchesFilter)}
        busyId={busyPin}
        onUnpin={(saved) => void unpin(saved, saved.id)}
        onOpen={(saved) => void useSavedSearchStore.getState().recordUsage(saved.id)}
      />

      {/* History List */}
      {isLoading ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex flex-col gap-2 border-b border-border px-5 py-4 last:border-b-0">
              <Skeleton className="h-5 w-64 max-w-full" />
              <Skeleton className="h-4 w-48" />
            </div>
          ))}
        </div>
      ) : filteredHistory.length === 0 ? (
        <div className="rounded-lg border border-border bg-card">
          <EmptyState
            icon={searchFilter ? Search : Clock}
            title={searchFilter ? "No matching searches" : "No searches yet"}
            titleAs="h2"
            description={
              searchFilter
                ? `Nothing in your history matches “${searchFilter}”.`
                : "Searches you run appear here, with their result counts."
            }
            {...(searchFilter
              ? { secondaryAction: { label: "Clear filter", onClick: () => setSearchFilter("") } }
              : { primaryAction: { label: "Go to search", onClick: () => router.push("/search") } })}
          />
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {filteredHistory.map((item, idx) => {
            const parsed = parseHistoryFilters(item.filters);
            const nl = isNlFilterRow(item);
            const rerunHref = nl ? null : buildHistoryRerunHref(item);
            const chips = nl ? [] : describeHistoryFilters(parsed);
            const hitLabel = nl ? null : formatHistoryHitCount(item.hit_count);
            const key = savedSearchKey(item.query, historyLanguages(parsed), parsed.baseFilters);
            const pinned = pinnedByKey.has(key);
            return (
              <li
                key={`${item.created_at}-${idx}`}
                className="relative flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {rerunHref ? (
                    <Link
                      href={rerunHref}
                      className="truncate text-sm font-medium leading-5 text-foreground after:absolute after:inset-0 after:content-['']"
                    >
                      {item.query}
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-medium leading-5 text-foreground">
                      {item.query}
                    </span>
                  )}
                  <p className="flex flex-wrap gap-x-3 text-[13px] leading-5 tabular-nums text-ink-muted">
                    <span>{formatDate(item.created_at)}</span>
                    {hitLabel && <span>{hitLabel}</span>}
                    {item.processing_ms !== null && item.processing_ms !== undefined && (
                      <span>{item.processing_ms} ms</span>
                    )}
                    {nl && <span title={item.filters ?? undefined}>Natural-language filter</span>}
                    {chips.map((chip) => (
                      <span key={chip} title={item.filters ?? undefined}>
                        {chip}
                      </span>
                    ))}
                  </p>
                </div>
                <div className="relative z-10 flex shrink-0 items-center gap-3">
                  {!nl && (
                    <PinToggle
                      label={item.query}
                      pressed={pinned}
                      busy={busyPin === key}
                      onToggle={() => void handleTogglePin(item)}
                    />
                  )}
                  {rerunHref && <ArrowRight className="size-4 text-ink-muted" aria-hidden />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PageContainer>
  );
}
