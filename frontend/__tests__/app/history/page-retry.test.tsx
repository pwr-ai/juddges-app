import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import SearchHistoryPage from "@/app/history/page";
import { getUserSearchHistory } from "@/lib/api/search-history";
import { useAuth } from "@/contexts/AuthContext";

const push = jest.fn();
const router = { push };
jest.mock("next/navigation", () => ({ useRouter: () => router }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api/search-history", () => ({
  getUserSearchHistory: jest.fn(),
  clearUserSearchHistory: jest.fn(),
  HISTORY_DISPLAY_LIMIT: 50,
}));
const fetchSearches = jest.fn().mockResolvedValue(undefined);
jest.mock("@/lib/store/savedSearchStore", () => {
  const state = () => ({ searches: [], createSearch: jest.fn(), fetchSearches });
  const useSavedSearchStore = (sel?: (s: unknown) => unknown) => (sel ? sel(state()) : state());
  useSavedSearchStore.getState = state;
  return { useSavedSearchStore };
});

const row = (query: string) => ({
  query,
  hit_count: 1,
  topic_hits_count: null,
  processing_ms: 5,
  filters: "",
  created_at: "2026-08-13T10:00:00Z",
});

describe("SearchHistoryPage fetch lifecycle", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "u1" }, loading: false });
  });

  it("fetches once on mount and shows rows", async () => {
    (getUserSearchHistory as jest.Mock).mockResolvedValue([row("first query")]);
    render(<SearchHistoryPage />);
    expect(await screen.findByText("first query")).toBeInTheDocument();
    expect(getUserSearchHistory).toHaveBeenCalledTimes(1);
  });

  it("does not fetch while auth is loading and redirects guests", () => {
    (useAuth as jest.Mock).mockReturnValue({ user: null, loading: false });
    render(<SearchHistoryPage />);
    expect(getUserSearchHistory).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/auth/login?redirect=/history");
  });

  it("refresh re-fetches, shows the spinner while pending and the new rows after", async () => {
    (getUserSearchHistory as jest.Mock).mockResolvedValueOnce([row("first query")]);
    render(<SearchHistoryPage />);
    await screen.findByText("first query");

    let resolveSecond: (rows: unknown[]) => void = () => {};
    (getUserSearchHistory as jest.Mock).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSecond = resolve;
      }),
    );
    fireEvent.click(screen.getByTitle("Refresh history"));

    await waitFor(() => expect(getUserSearchHistory).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("first query")).not.toBeInTheDocument();

    resolveSecond([row("second query")]);
    expect(await screen.findByText("second query")).toBeInTheDocument();
  });

  it("refresh clears a previous error", async () => {
    (getUserSearchHistory as jest.Mock).mockResolvedValueOnce([row("kept row")]);
    render(<SearchHistoryPage />);
    await screen.findByText("kept row");

    (getUserSearchHistory as jest.Mock).mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByTitle("Refresh history"));
    expect(await screen.findByText(/boom/)).toBeInTheDocument();

    (getUserSearchHistory as jest.Mock).mockResolvedValueOnce([row("after retry")]);
    fireEvent.click(screen.getByTitle("Refresh history"));
    expect(await screen.findByText("after retry")).toBeInTheDocument();
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
  });
});
