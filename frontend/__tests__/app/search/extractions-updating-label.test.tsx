/**
 * #720: the list view's "(updating…)" suffix and the results bar layout.
 */
import { render, screen } from "@testing-library/react";
import React from "react";

jest.mock("@/lib/extractions/use-extracted-data-filters", () => ({
  useExtractedDataFilters: () => ({
    filters: {}, textQuery: "", page: 1, pageSize: 25, nlQuestion: undefined,
    view: "list", sampleSize: undefined, seed: 1, statsFields: ["appeal_outcome"],
    setFilters: jest.fn(), setTextQuery: jest.fn(), setPage: jest.fn(),
    removeFilter: jest.fn(), clearAll: jest.fn(), activeCount: 0,
    setView: jest.fn(), setSampling: jest.fn(), reshuffle: jest.fn(), setStatsFields: jest.fn(),
  }),
}));
jest.mock("@/lib/extractions/base-schema-filter-api", () => ({
  useExtractionResults: () => ({ data: { documents: [], total_count: 7 }, isLoading: false, isFetching: true, error: null, refetch: jest.fn() }),
  useExtractionFacet: () => ({ data: undefined }),
  singleJurisdiction: () => null,
}));
jest.mock("@/app/search/extractions/_components/StatisticsView", () => ({ StatisticsView: () => null }));
jest.mock("@/app/search/extractions/_components/ViewToggle", () => ({ ViewToggle: () => <div data-testid="view-toggle" /> }));
jest.mock("@/components/filters/extracted-search-filters", () => ({ ActiveFilterChips: () => null }));
jest.mock("@/components/search/BaseFiltersDrawer", () => ({ BaseFiltersDrawer: () => null }));
jest.mock("@/components/search/NlFilterDialog", () => ({ NlFilterDialog: () => null }));
jest.mock("@/components/search/QuickFilters", () => ({ QuickFilters: () => null }));
jest.mock("@/components/search/SaveAsCollectionDialog", () => ({ SaveAsCollectionDialog: () => null }));
jest.mock("@/components/search/ScopeFilters", () => ({ ScopeFilters: () => null }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Page = require("@/app/search/extractions/page").default;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LanguageProvider } = require("@/contexts/LanguageContext");

describe("/search/extractions results bar (#720)", () => {
  // AC-4
  it("uses the en dictionary for the updating suffix without a provider", () => {
    render(<Page />);
    expect(screen.getByText(/7 judgments/)).toHaveTextContent("(updating…)");
  });

  // AC-4
  it("uses the pl dictionary inside a pl LanguageProvider", () => {
    render(<LanguageProvider initialLocale="pl"><Page /></LanguageProvider>);
    expect(screen.getByText(/7 judgment/)).toHaveTextContent("(aktualizacja…)");
  });

  // AC-5
  it("lets the sticky results bar wrap on narrow screens", () => {
    render(<Page />);
    const bar = screen.getByTestId("results-bar");
    expect(bar).toHaveClass("flex-wrap");
    expect(bar).toContainElement(screen.getByTestId("view-toggle"));
  });
});
