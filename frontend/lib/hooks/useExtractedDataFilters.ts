"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";

import type {
  FilterFieldConfig,
  FacetCount,
  ExtractedDataFilters,
} from "@/components/filters/ExtractedDataFilters";
import { logger } from "@/lib/logger";

const toError = (err: unknown): Error =>
  err instanceof Error ? err : new Error("Unknown error");

async function requestFilterOptions(): Promise<FilterFieldConfig[]> {
  const response = await fetch("/api/extractions/base-schema/filter-options");
  if (!response.ok) {
    throw new Error("Failed to fetch filter options");
  }
  const data = await response.json();
  return data.fields || [];
}

async function requestFacetCounts(
  fields: string[]
): Promise<Record<string, FacetCount[]>> {
  // Fetch counts for all fields in parallel
  const results = await Promise.all(
    fields.map(async (field) => {
      const response = await fetch(
        `/api/extractions/base-schema/facets/${encodeURIComponent(field)}`
      );
      if (!response.ok) {
        logger.warn(`Failed to fetch facet counts for ${field}`);
        return { field, counts: [] };
      }
      const data = await response.json();
      return { field, counts: data.counts || [] };
    })
  );

  const countsMap: Record<string, FacetCount[]> = {};
  results.forEach(({ field, counts }) => {
    countsMap[field] = counts;
  });
  return countsMap;
}

async function requestFilteredDocuments(body: {
  filters: ExtractedDataFilters;
  text_query?: string;
  limit: number;
  offset: number;
}): Promise<any> {
  const response = await fetch("/api/extractions/base-schema/filter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error("Failed to filter documents");
  }

  return response.json();
}

interface UseExtractedDataFiltersOptions {
  syncToUrl?: boolean;
  initialFilters?: ExtractedDataFilters;
}

interface UseExtractedDataFiltersReturn {
  filters: ExtractedDataFilters;
  setFilters: (filters: ExtractedDataFilters) => void;
  updateFilter: (field: string, value: any) => void;
  removeFilter: (field: string) => void;
  clearFilters: () => void;
  activeFilterCount: number;
  isFiltering: boolean;
}

/**
 * Hook for managing extracted data filter state with optional URL sync.
 */
export function useExtractedDataFilters(
  options: UseExtractedDataFiltersOptions = {}
): UseExtractedDataFiltersReturn {
  const { syncToUrl = false, initialFilters = {} } = options;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Parse filters from URL if syncing
  const getFiltersFromUrl = useCallback((): ExtractedDataFilters => {
    if (!syncToUrl) return initialFilters;

    const filters: ExtractedDataFilters = {};
    searchParams.forEach((value, key) => {
      if (key.startsWith("filter_")) {
        const field = key.replace("filter_", "");
        // Handle array values (comma-separated)
        if (value.includes(",")) {
          filters[field] = value.split(",");
        } else if (value === "true" || value === "false") {
          filters[field] = value === "true";
        } else {
          filters[field] = value;
        }
      }
    });
    return Object.keys(filters).length > 0 ? filters : initialFilters;
  }, [searchParams, syncToUrl, initialFilters]);

  const [filters, setFiltersState] = useState<ExtractedDataFilters>(
    getFiltersFromUrl
  );

  // Update URL when filters change
  const updateUrl = useCallback(
    (newFilters: ExtractedDataFilters) => {
      if (!syncToUrl) return;

      const params = new URLSearchParams(searchParams.toString());

      // Remove old filter params
      Array.from(params.keys())
        .filter((key) => key.startsWith("filter_"))
        .forEach((key) => params.delete(key));

      // Add new filter params
      Object.entries(newFilters).forEach(([field, value]) => {
        if (value !== undefined) {
          const key = `filter_${field}`;
          if (Array.isArray(value)) {
            params.set(key, value.join(","));
          } else {
            params.set(key, String(value));
          }
        }
      });

      const newUrl = params.toString()
        ? `${pathname}?${params.toString()}`
        : pathname;
      router.replace(newUrl, { scroll: false });
    },
    [pathname, router, searchParams, syncToUrl]
  );

  const setFilters = useCallback(
    (newFilters: ExtractedDataFilters) => {
      setFiltersState(newFilters);
      updateUrl(newFilters);
    },
    [updateUrl]
  );

  const updateFilter = useCallback(
    (field: string, value: any) => {
      setFiltersState((prev) => {
        const newFilters = { ...prev };
        if (value === undefined) {
          delete newFilters[field];
        } else {
          newFilters[field] = value;
        }
        // Sync to URL if enabled
        updateUrl(newFilters);
        return newFilters;
      });
    },
    [updateUrl]
  );

  const removeFilter = useCallback(
    (field: string) => {
      updateFilter(field, undefined);
    },
    [updateFilter]
  );

  const clearFilters = useCallback(() => {
    setFilters({});
  }, [setFilters]);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v !== undefined).length,
    [filters]
  );

  const isFiltering = activeFilterCount > 0;

  // Re-sync from the URL when its filter params change (or syncing is toggled).
  // Adjusted during render, keyed on the serialized filter_* params, so other
  // search params changing does not clobber local state.
  const urlKey = syncToUrl
    ? Array.from(searchParams.entries())
        .filter(([key]) => key.startsWith("filter_"))
        .map(([key, value]) => `${key}=${value}`)
        .join("&")
    : null;
  const [prevUrlKey, setPrevUrlKey] = useState(urlKey);
  if (prevUrlKey !== urlKey) {
    setPrevUrlKey(urlKey);
    if (syncToUrl) {
      const urlFilters = getFiltersFromUrl();
      if (Object.keys(urlFilters).length > 0) {
        setFiltersState(urlFilters);
      }
    }
  }

  return {
    filters,
    setFilters,
    updateFilter,
    removeFilter,
    clearFilters,
    activeFilterCount,
    isFiltering,
  };
}

interface UseFilterOptionsReturn {
  filterConfigs: FilterFieldConfig[];
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

/**
 * Hook for fetching filter field configurations from the API.
 */
export function useFilterOptions(): UseFilterOptionsReturn {
  const [filterConfigs, setFilterConfigs] = useState<FilterFieldConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Imperative refetch (event handler): flip flags, then await.
  const fetchOptions = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setFilterConfigs(await requestFilterOptions());
    } catch (err) {
      setError(toError(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load: loading/error already hold their initial values, so state is
  // only written in the promise continuation.
  useEffect(() => {
    let cancelled = false;
    requestFilterOptions()
      .then((fields) => {
        if (!cancelled) setFilterConfigs(fields);
      })
      .catch((err) => {
        if (!cancelled) setError(toError(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    filterConfigs,
    isLoading,
    error,
    refetch: fetchOptions,
  };
}

interface UseFacetCountsOptions {
  fields: string[];
  enabled?: boolean;
}

interface UseFacetCountsReturn {
  facetCounts: Record<string, FacetCount[]>;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

/**
 * Hook for fetching facet counts for multiple fields.
 */
export function useFacetCounts(
  options: UseFacetCountsOptions
): UseFacetCountsReturn {
  const { fields, enabled = true } = options;
  const [facetCounts, setFacetCounts] = useState<Record<string, FacetCount[]>>(
    {}
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  // Flip loading on / clear the error during render when the request changes,
  // instead of in the fetch effect.
  // Keyed on content, so callers passing a fresh array each render do not loop.
  const active = enabled && fields.length > 0;
  const requestKey = JSON.stringify([fields, enabled]);
  const [prevRequestKey, setPrevRequestKey] = useState<string | null>(null);
  if (prevRequestKey !== requestKey) {
    setPrevRequestKey(requestKey);
    setIsLoading(active);
    setError(null);
  }

  const fetchCounts = useCallback(async () => {
    if (!enabled || fields.length === 0) return;

    setIsLoading(true);
    setError(null);

    try {
      setFacetCounts(await requestFacetCounts(fields));
    } catch (err) {
      setError(toError(err));
    } finally {
      setIsLoading(false);
    }
  }, [fields, enabled]);

  useEffect(() => {
    if (!enabled || fields.length === 0) return;
    let cancelled = false;
    requestFacetCounts(fields)
      .then((counts) => {
        if (!cancelled) setFacetCounts(counts);
      })
      .catch((err) => {
        if (!cancelled) setError(toError(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fields, enabled]);

  return {
    facetCounts,
    isLoading,
    error,
    refetch: fetchCounts,
  };
}

interface UseFilteredDocumentsOptions {
  filters: ExtractedDataFilters;
  textQuery?: string;
  limit?: number;
  offset?: number;
  enabled?: boolean;
}

interface FilteredDocument {
  document_id: string;
  supabase_document_id: number;
  title: string;
  date_issued: string;
  extracted_data: Record<string, any>;
  jurisdiction: string;
}

interface UseFilteredDocumentsReturn {
  documents: FilteredDocument[];
  totalCount: number;
  hasMore: boolean;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

/**
 * Hook for fetching documents filtered by extracted data.
 */
export function useFilteredDocuments(
  options: UseFilteredDocumentsOptions
): UseFilteredDocumentsReturn {
  const {
    filters,
    textQuery,
    limit = 50,
    offset = 0,
    enabled = true,
  } = options;

  const [documents, setDocuments] = useState<FilteredDocument[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  // Flip loading on / clear the error during render when the request changes,
  // instead of in the fetch effect.
  // Keyed on content, so callers passing a fresh filters object each render do
  // not loop.
  const requestKey = JSON.stringify([filters, textQuery, limit, offset, enabled]);
  const [prevRequestKey, setPrevRequestKey] = useState<string | null>(null);
  if (prevRequestKey !== requestKey) {
    setPrevRequestKey(requestKey);
    setIsLoading(enabled);
    setError(null);
  }

  const fetchDocuments = useCallback(async () => {
    if (!enabled) return;

    setIsLoading(true);
    setError(null);

    try {
      const data = await requestFilteredDocuments({
        filters,
        text_query: textQuery,
        limit,
        offset,
      });
      setDocuments(data.documents || []);
      setTotalCount(data.total_count || 0);
      setHasMore(data.has_more || false);
    } catch (err) {
      setError(toError(err));
    } finally {
      setIsLoading(false);
    }
  }, [filters, textQuery, limit, offset, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    requestFilteredDocuments({
      filters,
      text_query: textQuery,
      limit,
      offset,
    })
      .then((data) => {
        if (cancelled) return;
        setDocuments(data.documents || []);
        setTotalCount(data.total_count || 0);
        setHasMore(data.has_more || false);
      })
      .catch((err) => {
        if (!cancelled) setError(toError(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, textQuery, limit, offset, enabled]);

  return {
    documents,
    totalCount,
    hasMore,
    isLoading,
    error,
    refetch: fetchDocuments,
  };
}
