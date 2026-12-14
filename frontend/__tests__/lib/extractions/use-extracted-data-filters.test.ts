/**
 * Pure-function tests for the URL <-> filter-state codec, plus a thin
 * hook-level slice for the `?nl=` (nlQuestion) wiring — the rest of the hook
 * (next/navigation-heavy) is exercised in the E2E test; here we lock down the
 * behaviour of the encoder/decoder/pruner so that round-trips through the URL
 * never lose or mangle a filter.
 *
 * @jest-environment jsdom
 */

import { act, renderHook } from "@testing-library/react";

import {
  buildFilterHref,
  buildFilterSearchParams,
  countActive,
  decodeFilters,
  encodeFilters,
  parseNlQuestion,
  pruneEmpty,
  useExtractedDataFilters,
} from "@/lib/extractions/use-extracted-data-filters";
import type { BaseSchemaFilters } from "@/types/base-schema-filter";

const mockReplace = jest.fn();
let mockSearchParams = new URLSearchParams();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => "/search/extractions",
  useSearchParams: () => mockSearchParams,
}));

describe("encodeFilters / decodeFilters", () => {
  it("round-trips an empty filter to empty string and back", () => {
    expect(encodeFilters({})).toBe("");
    expect(decodeFilters("")).toEqual({});
    expect(decodeFilters(null)).toEqual({});
    expect(decodeFilters(undefined)).toEqual({});
  });

  it("round-trips enum + numeric range + boolean composite", () => {
    const filters: BaseSchemaFilters = {
      offender_gender: ["gender_female"],
      co_def_acc_num: { min: 2 },
      did_offender_confess: true,
      appeal_court_judges_names: "Holroyde",
    };
    const blob = encodeFilters(filters);
    expect(blob).not.toBe("");
    expect(decodeFilters(blob)).toEqual(filters);
  });

  it("prunes empty arrays and empty strings before encoding", () => {
    const blob = encodeFilters({
      offender_gender: [],
      case_name: "   ",
      did_offender_confess: false,
    });
    expect(decodeFilters(blob)).toEqual({ did_offender_confess: false });
  });

  it("returns {} on malformed blob instead of throwing", () => {
    expect(decodeFilters("not-base64$$$")).toEqual({});
    expect(decodeFilters("Zm9v")).toEqual({}); // 'foo' decoded — not JSON object
  });

  it("drops malformed date bounds from a shared URL so nothing invisible is sent", () => {
    const blob = encodeFilters({
      decision_date: { from: "garbage", to: "2024-12-31" },
      date_of_appeal_court_judgment: { from: "nope", to: "also-bad" },
      extracted_at: "not-a-date" as unknown as { from?: string },
      case_name: "kept",
    } as BaseSchemaFilters);
    expect(decodeFilters(blob)).toEqual({
      decision_date: { to: "2024-12-31" },
      case_name: "kept",
    });
  });

  it("drops calendar-invalid dates instead of letting Date roll them over", () => {
    const blob = encodeFilters({
      decision_date: { from: "2025-02-29", to: "2024-02-29" },
      date_of_appeal_court_judgment: "2025-02-30" as unknown as { from?: string },
      extracted_at: "2025-13-01" as unknown as { from?: string },
    } as BaseSchemaFilters);
    expect(decodeFilters(blob)).toEqual({ decision_date: { to: "2024-02-29" } });
  });

  it("drops year 0000 (PostgreSQL DATE rejects it) from scalar and range bounds", () => {
    const blob = encodeFilters({
      decision_date: { from: "0000-01-01", to: "0001-01-01" },
      extracted_at: "0000-12-31" as unknown as { from?: string },
    } as BaseSchemaFilters);
    expect(decodeFilters(blob)).toEqual({ decision_date: { to: "0001-01-01" } });
  });

  it("keeps only the date-range keys the RPC reads, normalised to {from,to}", () => {
    const blob = encodeFilters({
      decision_date: { from: "2024-01-01", max: "2024-12-31", bogus: "2024-06-01" },
      date_of_appeal_court_judgment: { min: "2023-01-01", max: "2023-12-31" },
    } as unknown as BaseSchemaFilters);
    expect(decodeFilters(blob)).toEqual({
      decision_date: { from: "2024-01-01", to: "2024-12-31" },
      date_of_appeal_court_judgment: { from: "2023-01-01", to: "2023-12-31" },
    });
  });

  it("prefers from/to over min/max per bound and drops unknown-only ranges", () => {
    const blob = encodeFilters({
      decision_date: { from: "2024-01-01", min: "2020-01-01", to: "2024-12-31", max: "2030-01-01" },
      extracted_at: { bogus: "2024-06-01" },
    } as unknown as BaseSchemaFilters);
    expect(decodeFilters(blob)).toEqual({
      decision_date: { from: "2024-01-01", to: "2024-12-31" },
    });
  });

  it("uses URL-safe base64 (no '+' or '/')", () => {
    const filters: BaseSchemaFilters = {
      keywords: ["robbery", "knife", "domestic violence", "manslaughter"],
    };
    const blob = encodeFilters(filters);
    expect(blob).not.toMatch(/[+/=]/);
  });
});

describe("pruneEmpty", () => {
  it("drops empty arrays and whitespace strings", () => {
    expect(
      pruneEmpty({
        offender_gender: [],
        case_name: " ",
        keywords: ["a"],
        co_def_acc_num: { min: 1 },
      }),
    ).toEqual({
      keywords: ["a"],
      co_def_acc_num: { min: 1 },
    });
  });

  it("preserves boolean false (it is not 'empty')", () => {
    expect(pruneEmpty({ did_offender_confess: false })).toEqual({
      did_offender_confess: false,
    });
  });

  it("preserves zero numeric values", () => {
    expect(pruneEmpty({ num_victims: 0 })).toEqual({ num_victims: 0 });
  });

  it("drops empty range objects", () => {
    expect(pruneEmpty({ co_def_acc_num: {} })).toEqual({});
  });

  // AC-11
  it("prunes an object whose values are all undefined", () => {
    expect(pruneEmpty({ co_def_acc_num: { min: undefined, max: undefined } })).toEqual({});
    expect(
      pruneEmpty({ date_of_appeal_court_judgment: { from: undefined, to: undefined } }),
    ).toEqual({});
  });

  // AC-11
  it("keeps a range with a single bound", () => {
    expect(pruneEmpty({ co_def_acc_num: { min: 1, max: undefined } })).toEqual({
      co_def_acc_num: { min: 1, max: undefined },
    });
  });
});

describe("countActive", () => {
  it("counts only non-empty fields", () => {
    expect(
      countActive({
        offender_gender: ["gender_female"],
        keywords: [],
        case_name: "",
        did_offender_confess: true,
      }),
    ).toBe(2);
  });
});

describe("core fields round-trip through the opaque blob unchanged", () => {
  it("keeps jurisdiction and decision_date", () => {
    const filters = { jurisdiction: ["PL", "UK"] as ("PL" | "UK")[], decision_date: { from: "2015-01-01", to: "2024-12-31" } };
    expect(decodeFilters(encodeFilters(filters))).toEqual(filters);
  });
});

describe("buildFilterSearchParams / buildFilterHref (one codec for every filter-bearing page)", () => {
  it("writes f, q, page and nl only when set", () => {
    const params = buildFilterSearchParams({
      filters: { jurisdiction: ["PL"] },
      textQuery: "fraud",
      page: 2,
      nlQuestion: "kobiety skazane za oszustwo, PL, 2015–2024",
    });
    expect(params.get("f")).toBe(encodeFilters({ jurisdiction: ["PL"] }));
    expect(params.get("q")).toBe("fraud");
    expect(params.get("page")).toBe("2");
    expect(params.get("nl")).toBe("kobiety skazane za oszustwo, PL, 2015–2024");
  });

  it("omits empty values and page 1", () => {
    expect(buildFilterSearchParams({ filters: {}, textQuery: "  ", page: 1, nlQuestion: "" }).toString()).toBe("");
  });

  it("builds hrefs for /search/extractions, /compare and /documents alike", () => {
    const filters = { appellant: ["offender" as const] };
    expect(buildFilterHref("/compare", { filters, textQuery: "fraud" }, "https://juddges.com"))
      .toBe(`https://juddges.com/compare?f=${encodeFilters(filters)}&q=fraud`);
    expect(buildFilterHref("/compare", { filters: {} }, "https://juddges.com")).toBe("https://juddges.com/compare");
    expect(buildFilterHref("/documents/a%20b", { filters })).toBe(`/documents/a%20b?f=${encodeFilters(filters)}`);
  });
});

describe("useExtractedDataFilters — nlQuestion in the URL (?nl=)", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockSearchParams = new URLSearchParams();
  });

  it("reads ?nl= into nlQuestion on mount", () => {
    mockSearchParams = new URLSearchParams("nl=kobiety+skazane");
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toBe("kobiety skazane");
  });

  it("defaults nlQuestion to undefined when ?nl= is absent", () => {
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toBeUndefined();
  });

  // AC-5
  it("reads a bare ?nl= as undefined, not an empty string", () => {
    mockSearchParams = new URLSearchParams("nl=");
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toBeUndefined();
  });

  // AC-5
  it("reads a whitespace-only ?nl= as undefined", () => {
    mockSearchParams = new URLSearchParams("nl=+++");
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toBeUndefined();
  });

  // AC-5
  it("truncates an over-long ?nl= to 255 characters on read", () => {
    mockSearchParams = new URLSearchParams("nl=" + "a".repeat(300));
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toHaveLength(255);
  });

  // AC-7
  it("applyNlResult with an empty question removes nl from the URL and state, keeping q", () => {
    mockSearchParams = new URLSearchParams("nl=fraud");
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toBe("fraud");

    act(() => {
      result.current.applyNlResult({}, "tax", "");
    });

    expect(result.current.nlQuestion).toBeUndefined();
    const lastUrl = mockReplace.mock.calls.at(-1)?.[0] as string;
    expect(lastUrl).not.toContain("nl=");
    expect(lastUrl).toContain("q=tax");
  });

  it("applyNlResult round-trips the natural-language question into the URL", () => {
    const { result } = renderHook(() => useExtractedDataFilters());

    act(() => {
      result.current.applyNlResult({}, "", "fraud cases 2020");
    });

    expect(result.current.nlQuestion).toBe("fraud cases 2020");
    const lastUrl = mockReplace.mock.calls.at(-1)?.[0] as string;
    expect(lastUrl).toBe("?nl=fraud+cases+2020");
  });

  it("clearAll drops nlQuestion from state and from the URL", () => {
    mockSearchParams = new URLSearchParams("nl=fraud");
    const { result } = renderHook(() => useExtractedDataFilters());
    expect(result.current.nlQuestion).toBe("fraud");

    act(() => {
      result.current.clearAll();
    });

    expect(result.current.nlQuestion).toBeUndefined();
    const lastUrl = mockReplace.mock.calls.at(-1)?.[0] as string;
    expect(lastUrl).not.toContain("nl=");
  });

  it("writeUrl output is unchanged for states without nlQuestion", () => {
    const { result } = renderHook(() => useExtractedDataFilters());

    act(() => {
      result.current.setTextQuery("fraud");
    });

    const lastUrl = mockReplace.mock.calls.at(-1)?.[0] as string;
    expect(lastUrl).toBe("?q=fraud");
  });

  it("applies one natural-language result atomically while preserving statistics state", () => {
    mockSearchParams = new URLSearchParams("view=stats&n=100&seed=3&page=4");
    const { result } = renderHook(() => useExtractedDataFilters());

    expect(typeof result.current.applyNlResult).toBe("function");
    act(() => {
      result.current.applyNlResult(
        { jurisdiction: ["PL"], offender_gender: [] },
        "fraud",
        "Polish fraud cases",
      );
    });

    expect(result.current.filters).toEqual({ jurisdiction: ["PL"] });
    expect(result.current.textQuery).toBe("fraud");
    expect(result.current.nlQuestion).toBe("Polish fraud cases");
    expect(result.current.page).toBe(1);
    expect(result.current.view).toBe("stats");
    expect(result.current.sampleSize).toBe(100);
    expect(result.current.seed).toBe(3);
  });
});

describe("nl truncation is surrogate-safe", () => {
  const emoji = "\u{1F600}";
  const raw = "a".repeat(254) + emoji;

  it("parseNlQuestion drops a trailing lone high surrogate", () => {
    const out = parseNlQuestion(raw) as string;
    expect(out).toBe("a".repeat(254));
    expect(out).not.toMatch(/[\uD800-\uDBFF]$/);
  });

  it("buildFilterSearchParams writes the same safe value", () => {
    const params = buildFilterSearchParams({ filters: {}, nlQuestion: raw });
    expect(params.get("nl")).toBe("a".repeat(254));
  });

  it("trims whitespace left at the cut so state and URL agree", () => {
    const spaced = "a".repeat(250) + " ".repeat(10) + "b";
    const parsed = parseNlQuestion(spaced) as string;
    expect(parsed).toBe("a".repeat(250));
    const params = buildFilterSearchParams({ filters: {}, nlQuestion: spaced });
    expect(params.get("nl")).toBe(parsed);
  });
});
