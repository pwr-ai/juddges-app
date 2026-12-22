"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Filter, Share2 } from "lucide-react";
import type { SavedSearch } from "@/types/saved-search";
import { buildSavedSearchHref } from "@/lib/search-history/restore";
import { PinToggle } from "./PinToggle";

interface PinnedSearchesProps {
  /** The caller's own saved searches (rows of `saved_searches`). */
  pinned: SavedSearch[];
  /** Other users' searches published with `is_shared`; read-only here. */
  shared: SavedSearch[];
  busyId: string | null;
  onUnpin: (saved: SavedSearch) => void;
  onOpen: (saved: SavedSearch) => void;
}

function languageChip(saved: SavedSearch): string | null {
  const langs = saved.languages ?? [];
  return langs.length ? `Jurisdiction: ${langs.map((l) => l.toUpperCase()).join(", ")}` : null;
}

function filterCount(saved: SavedSearch): number {
  const base = Object.keys(saved.search_config?.baseFilters ?? {}).length;
  const legacy = Object.values(saved.search_config?.filters ?? {}).filter((v) =>
    Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.keys(v).length > 0 : Boolean(v)
  ).length;
  return base + legacy;
}

function PinnedRow({
  saved,
  busy,
  onUnpin,
  onOpen,
}: {
  saved: SavedSearch;
  busy: boolean;
  onUnpin?: () => void;
  onOpen: () => void;
}): React.JSX.Element {
  const href = buildSavedSearchHref(saved);
  const lang = languageChip(saved);
  const filters = filterCount(saved);
  const showQuery = saved.query && saved.query.trim() !== saved.name.trim();
  return (
    <li className="group flex flex-col justify-between gap-4 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center">
      <div className="space-y-1.5 flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={href}
            onClick={onOpen}
            className="font-medium text-base text-foreground hover:text-primary hover:underline truncate max-w-xl"
          >
            {saved.name}
          </Link>
          {!onUnpin && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-muted text-ink-soft">
              <Share2 className="size-4" aria-hidden />
              Shared
            </span>
          )}
          {lang && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-muted text-ink-soft">
              <Filter className="size-4" aria-hidden />
              {lang}
            </span>
          )}
          {filters > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-muted text-ink-soft">
              <Filter className="size-4" aria-hidden />
              {filters} {filters === 1 ? "filter" : "filters"}
            </span>
          )}
        </div>
        {(showQuery || saved.description) && (
          <p className="truncate text-xs text-ink-muted">
            {showQuery ? saved.query : saved.description}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
        {onUnpin && <PinToggle label={saved.name} pressed busy={busy} onToggle={onUnpin} />}
        <Link
          href={href}
          onClick={onOpen}
          aria-label={`Open “${saved.name}” in search`}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-muted hover:bg-selection transition-colors"
        >
          <span>Open in search</span>
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

/** Pinned searches, listed above the history on /history (#228, prune plan B9). */
export function PinnedSearches({
  pinned,
  shared,
  busyId,
  onUnpin,
  onOpen,
}: PinnedSearchesProps): React.JSX.Element | null {
  if (pinned.length === 0 && shared.length === 0) return null;
  return (
    <section aria-labelledby="pinned-searches-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-soft">Kept at the top</p>
          <h2 id="pinned-searches-heading" className="mt-1 text-lg font-medium text-foreground">
            Pinned searches
          </h2>
        </div>
        <span className="text-xs tabular-nums text-ink-muted">{pinned.length} pinned</span>
      </div>
      <ul className="space-y-3">
        {pinned.map((saved) => (
          <PinnedRow
            key={saved.id}
            saved={saved}
            busy={busyId === saved.id}
            onUnpin={() => onUnpin(saved)}
            onOpen={() => onOpen(saved)}
          />
        ))}
        {shared.map((saved) => (
          <PinnedRow key={saved.id} saved={saved} busy={false} onOpen={() => onOpen(saved)} />
        ))}
      </ul>
    </section>
  );
}
