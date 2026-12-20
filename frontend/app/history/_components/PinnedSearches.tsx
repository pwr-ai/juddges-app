"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Filter, Share2 } from "lucide-react";
import { Eyebrow } from "@/components/editorial";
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
    <li className="group p-4 bg-card border border-rule border-l-2 border-l-oxblood rounded-none flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1.5 flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={href}
            onClick={onOpen}
            className="font-medium text-base text-foreground hover:text-oxblood hover:underline truncate max-w-xl"
          >
            {saved.name}
          </Link>
          {!onUnpin && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-muted text-muted-foreground rounded-none">
              <Share2 className="h-3 w-3" aria-hidden />
              Shared
            </span>
          )}
          {lang && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-muted text-muted-foreground rounded-none">
              <Filter className="h-3 w-3" aria-hidden />
              {lang}
            </span>
          )}
          {filters > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-muted text-muted-foreground rounded-none">
              <Filter className="h-3 w-3" aria-hidden />
              {filters} {filters === 1 ? "filter" : "filters"}
            </span>
          )}
        </div>
        {(showQuery || saved.description) && (
          <p className="text-xs text-muted-foreground truncate">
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
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-muted hover:bg-oxblood hover:text-white rounded-none transition-colors"
        >
          <span>Open in search</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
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
          <Eyebrow tone="oxblood" as="p">
            Kept at the top
          </Eyebrow>
          <h2 id="pinned-searches-heading" className="font-display text-lg text-foreground mt-1">
            Pinned searches
          </h2>
        </div>
        <span className="text-xs text-muted-foreground">{pinned.length} pinned</span>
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
