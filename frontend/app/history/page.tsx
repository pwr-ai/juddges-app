"use client";

import { buildSearchHref } from "@/lib/searchHref";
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
  UserSearchHistoryItem,
} from "@/lib/api/search-history";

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

  const fetchHistory = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getUserSearchHistory(30, 100);
      setHistory(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load search history.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.push("/auth/login?redirect=/history");
      } else {
        fetchHistory();
      }
    }
  }, [user, authLoading, router]);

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
            Your recent searches, newest first. Open one to run it again.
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
              onClick={fetchHistory}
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
          {filteredHistory.map((item, idx) => (
            <li
              key={`${item.created_at}-${idx}`}
              className="relative flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link
                  href={buildSearchHref({ q: item.query })}
                  className="truncate text-sm font-medium leading-5 text-foreground after:absolute after:inset-0 after:content-['']"
                >
                  {item.query}
                </Link>
                <p className="flex flex-wrap gap-x-3 text-[13px] leading-5 tabular-nums text-ink-muted">
                  <span>{formatDate(item.created_at)}</span>
                  {item.hit_count !== null && item.hit_count !== undefined && (
                    <span>{item.hit_count} {item.hit_count === 1 ? "result" : "results"}</span>
                  )}
                  {item.processing_ms !== null && item.processing_ms !== undefined && (
                    <span>{item.processing_ms} ms</span>
                  )}
                  {item.filters && <span>Filters: {item.filters}</span>}
                </p>
              </div>
              <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
