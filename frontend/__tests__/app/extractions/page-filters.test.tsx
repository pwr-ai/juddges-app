import { render, screen, waitFor, fireEvent } from "@testing-library/react";

import ExtractionsPage from "@/app/extractions/page";

let mockParams = new URLSearchParams();


jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => mockParams,
}));
const authValue = { user: { id: "u1" }, loading: false };
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => authValue,
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/lib/logger", () => {
  const log = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
  return { __esModule: true, logger: log, default: { ...log, child: () => log } };
});

const jobs = Array.from({ length: 30 }, (_, i) => ({
  job_id: `job-${String(i).padStart(2, "0")}`,
  schema_name: i % 2 === 0 ? "Alpha schema" : "Beta schema",
  status: i % 3 === 0 ? "FAILED" : "COMPLETED",
  created_at: new Date(2026, 0, 1 + i).toISOString(),
}));

describe("ExtractionsPage page reset", () => {
  beforeEach(() => {
    mockParams = new URLSearchParams();
    window.history.replaceState({}, "", "/extractions");
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ jobs }),
    }) as unknown as typeof fetch;
  });

  it("goes back to page 1 when the search query changes", async () => {
    render(<ExtractionsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Page 2" }));
    await waitFor(() => expect(window.location.search).toContain("page=2"));

    fireEvent.change(screen.getByPlaceholderText(/Search schema, collection or job ID/), {
      target: { value: "Alpha" },
    });

    await waitFor(() => expect(window.location.search).not.toContain("page="));
    expect(window.location.search).toContain("q=Alpha");
  });

  it("goes back to page 1 when the status filter changes", async () => {
    render(<ExtractionsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Page 2" }));
    await waitFor(() => expect(window.location.search).toContain("page=2"));

    fireEvent.click(screen.getByRole("button", { name: /^Completed/ }));

    await waitFor(() => expect(window.location.search).toContain("status=completed"));
    expect(window.location.search).not.toContain("page=");
  });

  it("keeps the page when a filter is set to its current value", async () => {
    render(<ExtractionsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Page 2" }));
    await waitFor(() => expect(window.location.search).toContain("page=2"));

    fireEvent.click(screen.getByRole("button", { name: /^All/ }));

    expect(window.location.search).toContain("page=2");
  });

  it("opens on the page given in the URL", async () => {
    mockParams = new URLSearchParams("page=2");
    render(<ExtractionsPage />);
    const page2 = await screen.findByRole("button", { name: "Page 2" });
    expect(page2).toHaveAttribute("aria-current", "page");
    expect(window.location.search).toContain("page=2");
  });

  it("clamps a stale ?page=99 to the last, non-empty page", async () => {
    mockParams = new URLSearchParams("page=99");
    render(<ExtractionsPage />);
    const page3 = await screen.findByRole("button", { name: "Page 3" });
    expect(page3).toHaveAttribute("aria-current", "page");
    // 30 jobs, 12 per page: the last page holds 6 cards.
    expect(screen.getAllByLabelText(/^Extraction: /)).toHaveLength(6);
    await waitFor(() => expect(window.location.search).toContain("page=3"));
  });

  it("treats ?page=abc as page 1", async () => {
    mockParams = new URLSearchParams("page=abc");
    render(<ExtractionsPage />);
    const page1 = await screen.findByRole("button", { name: "Page 1" });
    expect(page1).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByLabelText(/^Extraction: /)).toHaveLength(12);
    expect(window.location.search).not.toContain("page=");
  });
});
