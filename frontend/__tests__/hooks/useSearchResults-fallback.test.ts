/**
 * @jest-environment jsdom
 */

// Issue #539 — useSearchResults maps the typed search outage to a dedicated
// error state and flags db_fallback results.

import { act, renderHook } from '@testing-library/react';
import { useSearchResults } from '@/hooks/useSearchResults';
import { useSearchStore } from '@/lib/store/searchStore';

jest.mock('@/lib/store/searchStore', () => ({
  useSearchStore: jest.fn(),
}));

jest.mock('@/lib/api', () => {
  class SearchUnavailableError extends Error {
    readonly reason: string | null;
    constructor(message: string, reason: string | null) {
      super(message);
      this.reason = reason;
    }
  }
  return {
    searchChunks: jest.fn(),
    searchDocumentsMeili: jest.fn(),
    fetchDocumentsByIds: jest.fn(),
    HYBRID_SEMANTIC_RATIO: 0.75,
    GuestSearchLimitError: class GuestSearchLimitError extends Error {},
    SearchUnavailableError,
  };
});

import * as api from '@/lib/api';

const mockSearchDocumentsMeili = api.searchDocumentsMeili as jest.MockedFunction<
  typeof api.searchDocumentsMeili
>;
const mockUseSearchStore = useSearchStore as unknown as jest.Mock & {
  getState: jest.Mock;
  setState: jest.Mock;
};

describe('useSearchResults degraded search (#539)', () => {
  let storeState: Record<string, any>;

  beforeEach(() => {
    jest.clearAllMocks();
    storeState = {
      query: 'contract law',
      searchType: 'thinking',
      searchMode: 'text',
      baseFilters: {},
      selectedLanguages: new Set(['en']),
      chunksCache: {},
      loadingChunks: new Set<string>(),
      searchMetadata: [],
      paginationMetadata: null,
      isLoadingMore: false,
      cachedEstimatedTotal: null,
      error: null,
      isSearching: false,
      setIsSearching: jest.fn(),
      setError: jest.fn(),
      clearChunksCache: jest.fn(),
      setChunksForDocuments: jest.fn(),
      setSearchMetadata: jest.fn(),
      setPageSize: jest.fn(),
      clearSelection: jest.fn(),
      setPaginationMetadata: jest.fn(),
      setIsLoadingMore: jest.fn(),
      appendSearchMetadata: jest.fn(),
      resetSearch: jest.fn(),
      setGuestAllowance: jest.fn(),
    };
    mockUseSearchStore.mockImplementation(() => storeState);
    mockUseSearchStore.getState = jest.fn(() => storeState);
    mockUseSearchStore.setState = jest.fn();
  });

  it('AC-1: SearchUnavailableError with a reason sets search_unavailable:<reason>', async () => {
    mockSearchDocumentsMeili.mockRejectedValueOnce(
      new (api as any).SearchUnavailableError('down', 'untranslatable_filter')
    );
    const { result } = renderHook(() => useSearchResults());

    await act(async () => {
      await result.current.search('contract law');
    });

    expect(storeState.setError).toHaveBeenLastCalledWith('search_unavailable:untranslatable_filter');
    expect(storeState.setSearchMetadata).toHaveBeenCalledWith([], 0, false);
    expect(storeState.setIsSearching).toHaveBeenLastCalledWith(false);
  });

  it('AC-1: SearchUnavailableError without a reason sets bare search_unavailable', async () => {
    mockSearchDocumentsMeili.mockRejectedValueOnce(
      new (api as any).SearchUnavailableError('down', null)
    );
    const { result } = renderHook(() => useSearchResults());

    await act(async () => {
      await result.current.search('contract law');
    });

    expect(storeState.setError).toHaveBeenLastCalledWith('search_unavailable');
  });

  it('AC-1: a plain Error still maps to search_error', async () => {
    mockSearchDocumentsMeili.mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() => useSearchResults());

    await act(async () => {
      await result.current.search('contract law');
    });

    expect(storeState.setError).toHaveBeenLastCalledWith('search_error');
  });

  it('AC-1: a db_fallback result raises the limited-results notice flag', async () => {
    mockSearchDocumentsMeili.mockResolvedValueOnce({
      documents: [],
      query: 'contract law',
      pagination: null,
      search_mode: 'db_fallback',
    } as any);
    const { result } = renderHook(() => useSearchResults());

    await act(async () => {
      await result.current.search('contract law');
    });

    expect((result.current as any).isLimitedResults).toBe(true);
  });

  it('AC-1: a normal result keeps the limited-results notice flag off', async () => {
    mockSearchDocumentsMeili.mockResolvedValueOnce({
      documents: [],
      query: 'contract law',
      pagination: null,
      search_mode: 'hybrid',
    } as any);
    const { result } = renderHook(() => useSearchResults());

    await act(async () => {
      await result.current.search('contract law');
    });

    expect((result.current as any).isLimitedResults).toBe(false);
  });
});
