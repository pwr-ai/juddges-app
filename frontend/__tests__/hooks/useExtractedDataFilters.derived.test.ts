/**
 * Render-time derivation in useExtractedDataFilters & friends (#605):
 * loading flags and URL resync are adjusted during render, not in effects.
 *
 * @jest-environment jsdom
 */

import { useEffect } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';

import {
  useExtractedDataFilters,
  useFacetCounts,
  useFilterOptions,
  useFilteredDocuments,
} from '@/lib/hooks/useExtractedDataFilters';

let mockParams = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
  useSearchParams: () => mockParams,
  usePathname: () => '/test',
}));

const okJson = (body: unknown) => ({ ok: true, json: async () => body });

beforeEach(() => {
  mockParams = new URLSearchParams();
  global.fetch = jest.fn().mockResolvedValue(okJson({}));
});

describe('useExtractedDataFilters URL resync', () => {
  it('seeds from the URL on first render', () => {
    mockParams = new URLSearchParams('filter_court=Supreme');
    const { result } = renderHook(() => useExtractedDataFilters({ syncToUrl: true }));
    expect(result.current.filters).toEqual({ court: 'Supreme' });
  });

  it('resyncs when filter_* params change', () => {
    mockParams = new URLSearchParams('filter_court=Supreme');
    const { result, rerender } = renderHook(() => useExtractedDataFilters({ syncToUrl: true }));
    mockParams = new URLSearchParams('filter_court=Appeal&filter_open=true');
    rerender();
    expect(result.current.filters).toEqual({ court: 'Appeal', open: true });
  });

  it('keeps local state when an unrelated param changes', () => {
    mockParams = new URLSearchParams('filter_court=Supreme');
    const { result, rerender } = renderHook(() => useExtractedDataFilters({ syncToUrl: true }));
    act(() => result.current.updateFilter('extra', 'x'));
    mockParams = new URLSearchParams('filter_court=Supreme&page=2');
    rerender();
    expect(result.current.filters).toEqual({ court: 'Supreme', extra: 'x' });
  });

  it('never resyncs when syncToUrl is off', () => {
    const { result, rerender } = renderHook(() => useExtractedDataFilters());
    mockParams = new URLSearchParams('filter_court=Supreme');
    rerender();
    expect(result.current.filters).toEqual({});
  });
});

describe('loading flags on first render', () => {
  it('useFacetCounts is loading immediately when active', async () => {
    const fields = ['court'];
    const seen: boolean[] = [];
    const { result } = renderHook(() => {
      const r = useFacetCounts({ fields });
      // committed values only (render-phase re-renders are discarded)
      useEffect(() => {
        seen.push(r.isLoading);
      });
      return r;
    });
    expect(seen[0]).toBe(true); // not false-then-true via an effect
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it('useFacetCounts is idle when disabled or without fields', () => {
    const fields = ['court'];
    expect(renderHook(() => useFacetCounts({ fields, enabled: false })).result.current.isLoading).toBe(false);
    const none: string[] = [];
    expect(renderHook(() => useFacetCounts({ fields: none })).result.current.isLoading).toBe(false);
  });

  it('useFacetCounts does not loop on a fresh array each render', async () => {
    const { result } = renderHook(() => useFacetCounts({ fields: ['court'] }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it('useFilteredDocuments is loading immediately and flips on request change', async () => {
    const filters = {};
    const seen: boolean[] = [];
    const { result, rerender } = renderHook(
      ({ offset }) => {
        const r = useFilteredDocuments({ filters, offset });
        // committed values only (render-phase re-renders are discarded)
        useEffect(() => {
          seen.push(r.isLoading);
        });
        return r;
      },
      { initialProps: { offset: 0 } }
    );
    expect(seen[0]).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    seen.length = 0;
    rerender({ offset: 50 });
    expect(seen[0]).toBe(true); // no render with stale isLoading=false
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it('useFilteredDocuments is idle when disabled', () => {
    const { result } = renderHook(() => useFilteredDocuments({ filters: {}, enabled: false }));
    expect(result.current.isLoading).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('useFilteredDocuments clears a previous error when the request changes', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    const filters = {};
    const { result, rerender } = renderHook(
      ({ offset }) => useFilteredDocuments({ filters, offset }),
      { initialProps: { offset: 0 } }
    );
    await waitFor(() => expect(result.current.error).not.toBeNull());
    rerender({ offset: 10 });
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it('useFilteredDocuments ignores a stale response after the request changed', async () => {
    let resolveFirst!: (v: unknown) => void;
    (global.fetch as jest.Mock)
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(okJson({ documents: [{ document_id: 'new' }], total_count: 1 }));
    const filters = {};
    const { result, rerender } = renderHook(
      ({ offset }) => useFilteredDocuments({ filters, offset }),
      { initialProps: { offset: 0 } }
    );
    rerender({ offset: 1 });
    await waitFor(() => expect(result.current.totalCount).toBe(1));
    await act(async () => {
      resolveFirst(okJson({ documents: [{ document_id: 'old' }], total_count: 99 }));
    });
    expect(result.current.totalCount).toBe(1);
  });
});

describe('useFilterOptions', () => {
  it('starts loading and refetch flips loading before the await', async () => {
    const { result } = renderHook(() => useFilterOptions());
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.refetch();
    });
    expect(result.current.isLoading).toBe(true);
    await act(async () => {
      await pending;
    });
    expect(result.current.isLoading).toBe(false);
  });
});
