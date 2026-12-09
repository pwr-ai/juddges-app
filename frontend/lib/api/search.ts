import { SearchChunk, SearchDocument } from "@/types/search";
import {
  type GuestAllowance,
  readGuestAllowance,
} from "@/lib/guest/session";
import { apiLogger } from './client';
import { logger } from "@/lib/logger";

export interface SearchChunksInput {
  query: string;
  limit_docs?: number;
  alpha?: number;
  languages?: string[];
  segment_types?: string[];
  fetch_full_documents?: boolean;
  limit_chunks?: number;
  mode?: "rabbit" | "thinking";
  /** Offset for pagination (0-indexed). Default 0. */
  offset?: number;
  /** Whether to include estimated total count. Set to false for load-more requests. Default true. */
  include_count?: boolean;
}

/** Pagination metadata for progressive loading */
export interface PaginationMetadata {
  /** Current offset (0-indexed) */
  offset: number;
  /** Number of results per page */
  limit: number;
  /** Total results loaded so far */
  loaded_count: number;
  /** Estimated total matching documents (filter-based, approximate) */
  estimated_total: number | null;
  /** True if more results are available beyond current page */
  has_more: boolean;
  /** Offset for next page, or null if no more results */
  next_offset: number | null;
}

export interface SearchChunksResponse {
  chunks: SearchChunk[];
  documents?: SearchDocument[] | null;
  total_chunks: number;
  unique_documents: number;
  query_time_ms?: number | null;
  timing_breakdown?: Record<string, number> | null;
  /** Pagination metadata for progressive loading (infinite scroll support) */
  pagination?: PaginationMetadata | null;
}

export async function searchDocuments(
  query: string,
  maxDocuments: number,
  options?: {
    languages?: string[];
    mode?: "rabbit" | "thinking";
    page?: number;
    pageSize?: number;
    maxThreshold?: number;
  }
): Promise<import("@/types/search").SearchResult> {
  const requestBody = {
    question: query,
    maxDocuments: maxDocuments,
    maxThreshold: options?.maxThreshold || null,
    languages: options?.languages || null,
    mode: options?.mode || "rabbit",
    page: options?.page || 1,
    pageSize: options?.pageSize || 20,
  };

  const response = await fetch(`/api/documents`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    // Log the actual error for developers but show a user-friendly message
    const errorData = await response.json().catch(() => ({ error: 'Failed to fetch search results' }));
    logger.error('Search API error:', response.status, errorData);
    throw new Error('Search request failed. Please try again.');
  }

  return await response.json();
}

export interface MeilisearchDocumentHit {
  id: string;
  title?: string | null;
  summary?: string | null;
  case_number?: string | null;
  jurisdiction?: string | null;
  court_name?: string | null;
  court_level?: string | null;
  decision_date?: string | null;
  publication_date?: string | null;
  case_type?: string | null;
  decision_type?: string | null;
  outcome?: string | null;
  keywords?: string[] | null;
  legal_topics?: string[] | null;
  cited_legislation?: string[] | null;
  judges_flat?: string | null;
  source_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  _formatted?: {
    title?: string;
    summary?: string;
  };
}

/**
 * Semantic share of the "hybrid" search mode (0 = keyword, 1 = vector).
 * At 0.5 Meilisearch's keyword score dominated and the top hits matched pure
 * keyword search; 0.75 lets BGE-M3 similarity reorder them and surface
 * cross-lingual matches while exact keyword hits still rank.
 */
export const HYBRID_SEMANTIC_RATIO = 0.75;

export interface SearchDocumentsMeiliInput {
  query: string;
  limit?: number;
  offset?: number;
  filters?: string;
  /**
   * Hybrid mix for Meilisearch hybrid search. 0 = pure keyword (default,
   * used by the "text" mode). The "hybrid" mode in the UI sends
   * HYBRID_SEMANTIC_RATIO.
   */
  semanticRatio?: number;
}

export interface SearchDocumentsResponse {
  documents: MeilisearchDocumentHit[];
  query: string;
  query_time_ms: number | null;
  pagination: PaginationMetadata;
  total_count: number | null;
  /** Ranking path; `db_fallback` means Meilisearch was down (limited results). */
  search_mode?: "hybrid" | "keyword" | "keyword_fallback" | "db_fallback";
  /** Free-search allowance for a signed-out visitor; null when signed in. */
  guestAllowance?: GuestAllowance | null;
}

/**
 * Raised when a signed-out visitor has spent their free searches (issue #510).
 * Carries the sign-up target so the UI can prompt rather than show a generic
 * failure.
 */
export class GuestSearchLimitError extends Error {
  readonly upgradeUrl: string;
  /** The allowance that was spent, as reported by the backend. */
  readonly limit: number;

  constructor(message: string, upgradeUrl: string, limit: number) {
    super(message);
    this.name = 'GuestSearchLimitError';
    this.upgradeUrl = upgradeUrl;
    this.limit = limit;
  }
}

/**
 * Raised when document search is down and no fallback could answer (#539).
 * `reason` is a short backend token, e.g. `untranslatable_filter`.
 */
export class SearchUnavailableError extends Error {
  readonly reason: string | null;

  constructor(message: string, reason: string | null) {
    super(message);
    this.name = 'SearchUnavailableError';
    this.reason = reason;
  }
}

export async function searchDocumentsMeili(
  input: SearchDocumentsMeiliInput
): Promise<SearchDocumentsResponse> {
  const params = new URLSearchParams();
  params.set("q", input.query);
  if (typeof input.limit === "number") {
    params.set("limit", String(input.limit));
  }
  if (typeof input.offset === "number") {
    params.set("offset", String(input.offset));
  }
  if (input.filters) {
    params.set("filters", input.filters);
  }
  if (typeof input.semanticRatio === "number" && input.semanticRatio > 0) {
    params.set("semantic_ratio", String(input.semanticRatio));
  }

  apiLogger.info("searchDocumentsMeili called", {
    query: input.query,
    limit: input.limit,
    offset: input.offset,
    hasFilters: Boolean(input.filters),
    semanticRatio: input.semanticRatio,
  });

  const response = await fetch(`/api/search/documents?${params.toString()}`, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });

  if (!response.ok) {
    const errorData = await response
      .json()
      .catch(() => ({ error: "Failed to fetch search results" }));
    apiLogger.error("Meilisearch document search failed", response.status, errorData);
    if (response.status === 429 && errorData?.error === "GUEST_SEARCH_LIMIT_REACHED") {
      throw new GuestSearchLimitError(
        typeof errorData.message === "string"
          ? errorData.message
          : "You have used all of your free searches.",
        typeof errorData.upgrade_url === "string"
          ? errorData.upgrade_url
          : "/auth/sign-up",
        Number.isInteger(errorData.limit) ? errorData.limit : 0
      );
    }
    if (
      response.status === 503 &&
      (errorData?.error === "SEARCH_UNAVAILABLE" || errorData?.code === "SEARCH_UNAVAILABLE")
    ) {
      throw new SearchUnavailableError(
        typeof errorData.message === "string"
          ? errorData.message
          : "Search is temporarily unavailable.",
        typeof errorData.details?.reason === "string" ? errorData.details.reason : null
      );
    }
    throw new Error("Document search failed. Please try again.");
  }

  const payload = (await response.json()) as SearchDocumentsResponse;
  return { ...payload, guestAllowance: readGuestAllowance(response.headers) };
}

export async function searchChunks(
  input: SearchChunksInput
): Promise<SearchChunksResponse> {
  apiLogger.info('searchChunks called', {
    query: input.query,
    limit_docs: input.limit_docs,
    alpha: input.alpha,
    languages: input.languages,
    segment_types: input.segment_types,
    fetch_full_documents: input.fetch_full_documents,
    limit_chunks: input.limit_chunks,
    offset: input.offset,
    include_count: input.include_count,
  });

  // Use unified /search endpoint (enhanced mode is default)
  const response = await fetch(`/api/documents/search`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Failed to search chunks' }));
    apiLogger.error('Search chunks API error:', response.status, errorData);
    throw new Error('Chunk search failed. Please try again.');
  }

  const result = await response.json();
  apiLogger.info('searchChunks response', {
    chunkCount: result.chunks?.length,
    totalChunks: result.total_chunks,
    uniqueDocuments: result.unique_documents,
    queryTimeMs: result.query_time_ms,
    pagination: result.pagination ? {
      offset: result.pagination.offset,
      loaded_count: result.pagination.loaded_count,
      estimated_total: result.pagination.estimated_total,
      has_more: result.pagination.has_more,
    } : null,
  });

  return result;
}

/**
 * Fetch Meilisearch facet counts for the given registry-field names.
 *
 * Calls `/api/search/documents` (Next.js proxy → backend) with the `facets[]`
 * convention introduced in Task 5. Strips the `base_` prefix on the response
 * so callers index by registry-field name (e.g. `appeal_outcome`, not
 * `base_appeal_outcome`).
 *
 * Returns an empty object when the request fails — callers degrade
 * gracefully into "no suggestions" rather than surfacing the error.
 */
export async function fetchBaseFieldFacets(
  fields: string[],
  query?: string,
): Promise<Record<string, Record<string, number>>> {
  if (fields.length === 0) return {};
  const params = new URLSearchParams();
  params.set("q", "");
  for (const f of fields) params.append("facets", `base_${f}`);
  if (query) params.set("facet_query", query);
  params.set("limit", "0");

  try {
    const response = await fetch(`/api/search/documents?${params.toString()}`);
    if (!response.ok) return {};
    const body = await response.json();
    const out: Record<string, Record<string, number>> = {};
    const dist = body?.facetDistribution ?? {};
    for (const [k, v] of Object.entries(dist)) {
      const key = k.startsWith("base_") ? k.slice("base_".length) : k;
      out[key] = v as Record<string, number>;
    }
    return out;
  } catch {
    return {};
  }
}
