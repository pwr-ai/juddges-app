/**
 * React Query keeps the previous page as placeholder data while a filter edit
 * refetches. Save as collection must stay disabled until the new results
 * arrive, or it would show the old count while submitting the new filters
 * (#715).
 */
import { render, screen } from "@testing-library/react";
import React from "react";

const mockView = "list";
let mockFetching = false;
let mockPlaceholder = false;
let mockFetchStatus = "idle";
jest.mock("@/lib/extractions/use-extracted-data-filters", () => ({
  useExtractedDataFilters: () => ({
    filters: {}, textQuery: "", page: 1, pageSize: 25, nlQuestion: undefined,
    view: mockView, sampleSize: undefined, seed: 1, statsFields: ["appeal_outcome"],
    setFilters: jest.fn(), setTextQuery: jest.fn(), setPage: jest.fn(),
    removeFilter: jest.fn(), clearAll: jest.fn(), activeCount: 0,
    setView: jest.fn(), setSampling: jest.fn(), reshuffle: jest.fn(), setStatsFields: jest.fn(),
  }),
}));
jest.mock("@/lib/extractions/base-schema-filter-api", () => ({
  useExtractionResults: () => ({
    data: { results: [], total_count: 3 },
    isLoading: false, isFetching: mockFetching, isPlaceholderData: mockPlaceholder,
    fetchStatus: mockFetchStatus, error: null, refetch: jest.fn(),
  }),
  useExtractionFacet: () => ({ data: undefined }),
  singleJurisdiction: () => null,
}));
jest.mock("@/app/search/extractions/_components/StatisticsView", () => ({
  StatisticsView: () => <div data-testid="statistics-view" />,
}));
jest.mock("@/app/search/extractions/_components/ViewToggle", () => ({ ViewToggle: () => null }));
jest.mock("@/components/filters/extracted-search-filters", () => ({ ActiveFilterChips: () => null }));
jest.mock("@/components/search/BaseFiltersDrawer", () => ({ BaseFiltersDrawer: () => null }));
jest.mock("@/components/search/NlFilterDialog", () => ({ NlFilterDialog: () => null }));
jest.mock("@/components/search/QuickFilters", () => ({ QuickFilters: () => null }));
jest.mock("@/components/search/SaveAsCollectionDialog", () => ({
  SaveAsCollectionDialog: ({ disabled }: { disabled?: boolean }) => (
    <div data-testid="save-dialog" data-disabled={String(Boolean(disabled))} />
  ),
}));
jest.mock("@/components/search/ScopeFilters", () => ({ ScopeFilters: () => null }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Page = require("@/app/search/extractions/page").default;

describe("/search/extractions Save as collection while refetching", () => {
  beforeEach(() => {
    mockFetching = false;
    mockPlaceholder = false;
    mockFetchStatus = "idle";
  });

  it("is disabled on placeholder data even when not fetching (paused/offline)", () => {
    mockPlaceholder = true;
    mockFetchStatus = "paused";
    render(<Page />);
    expect(screen.getByTestId("save-dialog")).toHaveAttribute("data-disabled", "true");
  });

  it("is enabled once results are settled", () => {
    mockFetching = false;
    render(<Page />);
    expect(screen.getByTestId("save-dialog")).toHaveAttribute("data-disabled", "false");
  });

  it("is disabled while placeholder results are refetching", () => {
    mockFetching = true;
    render(<Page />);
    expect(screen.getByTestId("save-dialog")).toHaveAttribute("data-disabled", "true");
  });
});
