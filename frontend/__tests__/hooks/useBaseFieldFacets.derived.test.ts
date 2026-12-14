import { act, renderHook } from "@testing-library/react";
import { useBaseFieldFacets } from "@/hooks/useBaseFieldFacets";

jest.mock("@/lib/api/search", () => ({ fetchBaseFieldFacets: jest.fn() }));
import { fetchBaseFieldFacets } from "@/lib/api/search";

const fetchMock = fetchBaseFieldFacets as jest.MockedFunction<typeof fetchBaseFieldFacets>;

describe("useBaseFieldFacets derivation", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it("returns {} immediately when disabled, even after counts were loaded", async () => {
    fetchMock.mockResolvedValue({ f_dis: { a: 1 } });
    const { result, rerender } = renderHook(
      ({ enabled }) => useBaseFieldFacets(["f_dis"], { enabled }),
      { initialProps: { enabled: true } },
    );
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    expect(result.current.facetCounts).toEqual({ f_dis: { a: 1 } });

    rerender({ enabled: false });
    expect(result.current.facetCounts).toEqual({});
  });

  it("ignores a stale response after the fields changed", async () => {
    let resolveOld!: (v: Record<string, Record<string, number>>) => void;
    fetchMock.mockImplementation((fields) =>
      fields[0] === "f_old"
        ? new Promise((r) => {
            resolveOld = r;
          })
        : Promise.resolve({ f_new: { b: 2 } }),
    );
    const { result, rerender } = renderHook(({ f }) => useBaseFieldFacets(f), {
      initialProps: { f: ["f_old"] },
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    // old request is in flight; change fields and let the new one land
    rerender({ f: ["f_new"] });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    expect(result.current.facetCounts).toEqual({ f_new: { b: 2 } });

    await act(async () => {
      resolveOld({ f_old: { a: 1 } });
    });
    expect(result.current.facetCounts).toEqual({ f_new: { b: 2 } });
  });
});
