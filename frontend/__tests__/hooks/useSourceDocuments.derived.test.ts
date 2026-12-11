import { renderHook, waitFor, act } from '@testing-library/react';

import { useSourceDocuments } from '@/hooks/useSourceDocuments';

const okResponse = (ids: string[]) =>
  new Response(
    JSON.stringify({ documents: ids.map((id) => ({ document_id: id, title: `T-${id}` })) }),
    { status: 200 },
  );

describe('useSourceDocuments request-change derivation', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('is loading right after an ids change and drops data of the old ids', async () => {
    global.fetch = jest.fn(async (_u, init) => {
      const body = JSON.parse((init as RequestInit).body as string);
      return okResponse(body.document_ids);
    }) as unknown as typeof global.fetch;

    const { result, rerender } = renderHook(
      ({ ids }) => useSourceDocuments({ documentIds: ids }),
      { initialProps: { ids: ['d1'] } },
    );
    await waitFor(() => expect(result.current.data?.[0].title).toBe('T-d1'));
    expect(result.current.isLoading).toBe(false);

    rerender({ ids: ['d2'] });
    // Same render pass as the change: no stale d1 data, loading already true.
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();

    await waitFor(() => expect(result.current.data?.[0].title).toBe('T-d2'));
    expect(result.current.isLoading).toBe(false);
  });

  it('serves a cache hit without fetching', async () => {
    const fetchMock = jest.fn(async () => okResponse(['c1']));
    global.fetch = fetchMock as unknown as typeof global.fetch;

    const first = renderHook(() => useSourceDocuments({ documentIds: ['c1'] }));
    await waitFor(() => expect(first.result.current.data).toBeDefined());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = renderHook(() => useSourceDocuments({ documentIds: ['c1'] }));
    expect(second.result.current.data?.[0].title).toBe('T-c1');
    expect(second.result.current.isLoading).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // refetch bypasses the cache
    act(() => second.result.current.refetch());
    expect(second.result.current.isLoading).toBe(true);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('returns an empty list, not loading, when disabled', () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof global.fetch;
    const { result } = renderHook(() => useSourceDocuments({ documentIds: ['x'], enabled: false }));
    expect(result.current.data).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
