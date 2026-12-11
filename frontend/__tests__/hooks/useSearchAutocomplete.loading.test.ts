/**
 * @jest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { useSearchAutocomplete } from "@/hooks/useSearchAutocomplete";

describe("useSearchAutocomplete loading derivation", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ topic_hits: [] }) })) as any;
  });
  afterEach(() => jest.useRealTimers());

  it("is loading during the debounce window and resets below minChars", async () => {
    const { result, rerender } = renderHook(({ q }) => useSearchAutocomplete(q), {
      initialProps: { q: "ab" },
    });
    expect(result.current.isLoading).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    expect(result.current.isLoading).toBe(false);

    rerender({ q: "abc" });
    expect(result.current.isLoading).toBe(true);

    rerender({ q: "a" });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.topicHits).toEqual([]);
  });
});
