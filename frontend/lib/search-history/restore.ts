/**
 * Pure helpers that turn a stored `search_analytics` history row back into
 * something the curated /search page can restore.
 *
 * `parseHistoryFilters` is the inverse of `buildMeilisearchFilter`
 * (hooks/useSearchResults.ts); a round-trip test guards the two against drift.
 * This module deliberately does NOT import that hook (heavy deps).
 */
import type { BaseFilters, BaseFilterValue } from "@/lib/store/searchStore";
import type { UserSearchHistoryItem } from "@/lib/api/search-history";
import type { SavedSearch, SavedSearchConfig } from "@/types/saved-search";
import { BASE_FILTER_FIELDS } from "@/lib/extractions/filter-fields-map";
import { FILTER_FIELD_BY_NAME } from "@/lib/extractions/base-schema-filter-config";
import { buildSearchHref } from "@/lib/searchHref";
import { ENGINE_PARAM } from "@/lib/search/engine";

/** Mirrors PAGE_SIZE in hooks/useSearchResults.ts (asserted equal in tests). */
export const CURATED_PAGE_SIZE = 10;

const ALL_LANGUAGES = ["pl", "uk"];

export interface ParsedHistoryFilters {
  languages: string[];
  baseFilters: BaseFilters;
  unparsed: string[];
}

const MEILI_TO_FIELD: Record<string, string> = Object.fromEntries(
  Object.entries(BASE_FILTER_FIELDS).map(([field, meili]) => [meili, field])
);

/** Split on top-level " AND " (outside parentheses and double-quoted strings). */
function splitTopLevel(input: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuote = false;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuote) {
      if (ch === "\\") i++;
      else if (ch === '"') inQuote = false;
      continue;
    }
    if (ch === '"') inQuote = true;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (depth === 0 && input.startsWith(sep, i)) {
      parts.push(input.slice(start, i));
      i += sep.length - 1;
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Returns the inner text of a fully balanced "(...)" clause, else null. */
function unwrap(part: string): string | null {
  if (!part.startsWith("(") || !part.endsWith(")")) return null;
  let depth = 0;
  let inQuote = false;
  for (let i = 0; i < part.length; i++) {
    const ch = part[i];
    if (inQuote) {
      if (ch === "\\") i++;
      else if (ch === '"') inQuote = false;
      continue;
    }
    if (ch === '"') inQuote = true;
    else if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0 && i < part.length - 1) return null;
    }
  }
  return depth === 0 && !inQuote ? part.slice(1, -1) : null;
}

function parseJurisdiction(inner: string): string[] | null {
  const langs: string[] = [];
  for (const piece of inner.split(" OR ")) {
    const m = /^jurisdiction = "(PL|UK)"$/.exec(piece.trim());
    if (!m) return null;
    langs.push(m[1].toLowerCase());
  }
  return langs;
}

function parseBaseClause(
  inner: string
): { field: string; value: BaseFilterValue } | null {
  const lead = /^(\S+) (IN |= |>= |<= )/.exec(inner);
  if (!lead) return null;
  const field = MEILI_TO_FIELD[lead[1]];
  const control = field ? FILTER_FIELD_BY_NAME[field]?.control : undefined;
  if (!field || !control) return null;

  if (lead[2] === "IN ") {
    if (control !== "enum_multi" && control !== "tag_array") return null;
    try {
      const values: unknown = JSON.parse(inner.slice(lead[0].length));
      if (!Array.isArray(values) || !values.every((v) => typeof v === "string")) {
        return null;
      }
      return { field, value: { kind: control, values } };
    } catch {
      return null;
    }
  }

  if (lead[2] === "= ") {
    if (control !== "boolean_tri") return null;
    const raw = inner.slice(lead[0].length);
    if (raw !== "true" && raw !== "false") return null;
    return { field, value: { kind: "boolean_tri", value: raw === "true" } };
  }

  if (control !== "numeric_range" && control !== "date_range") return null;
  const range: { min?: number; max?: number } = {};
  for (const piece of splitTopLevel(inner, " AND ")) {
    const m = /^(\S+) (>=|<=) (-?\d+(?:\.\d+)?)$/.exec(piece);
    if (!m || m[1] !== lead[1]) return null;
    range[m[2] === ">=" ? "min" : "max"] = Number(m[3]);
  }
  return { field, value: { kind: control, range } };
}

/** Never throws; anything not understood lands in `unparsed`. */
export function parseHistoryFilters(
  filters: string | null | undefined
): ParsedHistoryFilters {
  const result: ParsedHistoryFilters = { languages: [], baseFilters: {}, unparsed: [] };
  const text = (filters ?? "").trim();
  if (!text) return result;

  for (const part of splitTopLevel(text, " AND ")) {
    const inner = unwrap(part);
    if (inner === null) {
      result.unparsed.push(part);
      continue;
    }
    const langs = parseJurisdiction(inner);
    if (langs) {
      for (const l of langs) if (!result.languages.includes(l)) result.languages.push(l);
      continue;
    }
    const base = parseBaseClause(inner);
    if (base) result.baseFilters[base.field] = base.value;
    else result.unparsed.push(part);
  }
  return result;
}

/** Natural-language filter telemetry (JSON filters), not a /search execution. */
export function isNlFilterRow(item: UserSearchHistoryItem): boolean {
  return (item.filters ?? "").trim().startsWith("{");
}

/** Keystroke-level autocomplete rows: only that writer sets topic_hits_count. */
export function isAutocompleteRow(
  item: UserSearchHistoryItem
): boolean {
  return item.topic_hits_count !== null && item.topic_hits_count !== undefined;
}

/** Languages a re-run (or pin) should use; no jurisdiction clause == all. */
export function historyLanguages(parsed: ParsedHistoryFilters): string[] {
  return parsed.languages.length ? parsed.languages : [...ALL_LANGUAGES];
}

export function buildHistoryRerunHref(item: UserSearchHistoryItem): string {
  const parsed = parseHistoryFilters(item.filters);
  // Always emit lang + extracted: the search store persists both, and an
  // omitted param would replay the user's stale filters.
  return buildSearchHref({
    [ENGINE_PARAM]: "curated",
    q: item.query,
    lang: historyLanguages(parsed).join(","),
    extracted: JSON.stringify(parsed.baseFilters),
  });
}

/** Stored hit_count is one page's hits, so a full page means "at least". */
export function formatHistoryHitCount(
  hitCount: number | null | undefined
): string | null {
  if (hitCount === null || hitCount === undefined) return null;
  if (hitCount >= CURATED_PAGE_SIZE) return `${hitCount}+ results`;
  return `${hitCount} ${hitCount === 1 ? "result" : "results"}`;
}

/** Keep the most recent row per normalised (query, filters); order preserved. */
export function dedupeHistory<T extends UserSearchHistoryItem>(
  items: T[],
  max = 50
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = JSON.stringify([item.query.trim().toLowerCase(), item.filters ?? ""]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

export function describeHistoryFilters(parsed: ParsedHistoryFilters): string[] {
  const chips: string[] = [];
  if (parsed.languages.length) {
    chips.push(`Jurisdiction: ${parsed.languages.map((l) => l.toUpperCase()).join(", ")}`);
  }
  for (const field of Object.keys(parsed.baseFilters)) {
    chips.push(FILTER_FIELD_BY_NAME[field]?.label ?? field);
  }
  if (parsed.unparsed.length) chips.push(`+${parsed.unparsed.length} other`);
  return chips;
}

function sortedBaseFilters(bf: BaseFilters): string {
  return JSON.stringify(bf, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v
  );
}

/** Identity of a (query, languages, baseFilters) triple for "already pinned". */
export function savedSearchKey(
  query: string,
  languages: string[],
  baseFilters: BaseFilters | undefined
): string {
  return JSON.stringify([
    query,
    [...languages].sort(),
    sortedBaseFilters(baseFilters ?? {}),
  ]);
}

/** Identity of a saved search, comparable with a history row's savedSearchKey. */
export function savedSearchKeyOf(saved: SavedSearch): string {
  return savedSearchKey(saved.query, saved.languages ?? [], saved.search_config?.baseFilters);
}

/**
 * /search href that replays a saved (pinned) search. Moved verbatim from the
 * removed /saved-searches page so searches saved through SaveSearchDialog
 * (legacy `filters.*` params, `mode`) replay exactly as they did there.
 */
export function buildSavedSearchHref(saved: SavedSearch): string {
  const config: SavedSearchConfig = saved.search_config ?? {};
  const languages = saved.languages ?? [];
  const params = new URLSearchParams();
  // Saved searches are made on the curated engine (its results view holds
  // the save dialog), so they replay there, not on the full corpus (#867).
  params.set(ENGINE_PARAM, "curated");
  if (saved.query) params.set("q", saved.query);
  if (saved.search_mode) params.set("mode", saved.search_mode);
  if (languages.length > 0) params.set("lang", languages.join(","));
  if (config.baseFilters && Object.keys(config.baseFilters).length > 0) {
    params.set("extracted", JSON.stringify(config.baseFilters));
  }
  const f = config.filters;
  if (f) {
    if (f.keywords?.length) params.set("keywords", f.keywords.join(","));
    if (f.legalConcepts?.length) params.set("legalConcepts", f.legalConcepts.join(","));
    if (f.issuingBodies?.length) params.set("issuingBodies", f.issuingBodies.join(","));
    if (f.dateFrom) params.set("dateFrom", f.dateFrom);
    if (f.dateTo) params.set("dateTo", f.dateTo);
    if (f.jurisdictions?.length) params.set("jurisdictions", f.jurisdictions.join(","));
    if (f.courtLevels?.length) params.set("courtLevels", f.courtLevels.join(","));
    if (f.legalDomains?.length) params.set("legalDomains", f.legalDomains.join(","));
  }
  return `/search?${params.toString()}`;
}
