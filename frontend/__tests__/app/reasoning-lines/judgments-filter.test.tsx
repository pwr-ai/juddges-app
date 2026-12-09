import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

let mockSearch = "";
const mockListReasoningLines = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ isAdmin: false, user: { id: "u1" } }),
}));

jest.mock("@/contexts/LanguageContext", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values
        ? `${key}:${Object.entries(values)
            .map(([k, v]) => `${k}=${v}`)
            .join(",")}`
        : key,
  }),
}));

jest.mock("@/components/ui/slider", () => ({
  Slider: () => <input aria-label="slider" type="range" />,
}));

jest.mock("@/components/reasoning-lines/ReasoningDAG", () => ({
  ReasoningDAG: () => <div>Reasoning DAG</div>,
}));

jest.mock("@/lib/api/reasoning-lines", () => ({
  discoverReasoningLines: jest.fn(),
  createReasoningLine: jest.fn(),
  listReasoningLines: (...args: unknown[]) => mockListReasoningLines(...args),
  getReasoningLineDAG: jest.fn().mockResolvedValue({ nodes: [], edges: [], statistics: {} }),
  detectEvents: jest.fn(),
  searchReasoningLines: jest.fn().mockResolvedValue([]),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const ReasoningLinesPage = require("@/app/reasoning-lines/page").default;

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ReasoningLinesPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockListReasoningLines.mockReset();
  mockListReasoningLines.mockResolvedValue([]);
  mockSearch = "";
});

describe("reasoning-lines page ?judgments= filter (#728)", () => {
  it("AC-4: opens on the saved tab and lists lines for the given ids", async () => {
    mockSearch = `judgments=${encodeURIComponent(`${A},${B}`)}`;
    renderPage();

    await waitFor(() =>
      expect(mockListReasoningLines).toHaveBeenCalledWith("active", 50, 0, [A, B]),
    );
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(
      "reasoningLines.tabSaved",
    );
  });

  it("AC-4: shows the filter banner with N and a Clear filter link", async () => {
    mockSearch = `judgments=${encodeURIComponent(`${A},${B}`)}`;
    renderPage();

    expect(
      await screen.findByText("continueActions.reasoningFilterBanner:count=2"),
    ).toBeInTheDocument();
    const clear = screen.getByRole("link", {
      name: "continueActions.reasoningFilterClear",
    });
    expect(clear).toHaveAttribute("href", "/reasoning-lines");
  });

  it("AC-4: shows the filter-specific empty state on an empty result", async () => {
    mockSearch = `judgments=${A}`;
    renderPage();

    expect(
      await screen.findByText("continueActions.reasoningFilterEmpty"),
    ).toBeInTheDocument();
  });

  it("AC-4: without the param the discover tab is active and no filtered call is made", async () => {
    renderPage();

    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(
      "reasoningLines.tabDiscover",
    );
    expect(
      screen.queryByText(/continueActions\.reasoningFilterBanner/),
    ).not.toBeInTheDocument();
    expect(mockListReasoningLines).not.toHaveBeenCalled();
  });
});
