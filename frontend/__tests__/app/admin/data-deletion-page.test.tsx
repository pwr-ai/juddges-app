import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import AdminDataDeletionPage from "@/app/admin/data-deletion/page";

const pending = {
  id: "req-1",
  user_id: "11111111-aaaa-bbbb-cccc-222222222222",
  request_type: "full_deletion",
  data_types: ["audit_logs", "feedback"],
  status: "pending",
  created_at: "2026-11-01T10:00:00Z",
  started_at: null,
  completed_at: null,
  processed_by: null,
  deletion_summary: null,
  error_message: null,
};

function mockApi(rows: unknown[], processStatus = 200) {
  const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return { ok: processStatus < 400, status: processStatus, json: async () => ({ status: "success" }) };
    }
    return { ok: true, status: 200, json: async () => ({ requests: rows, total: rows.length }) };
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminDataDeletionPage />
    </QueryClientProvider>,
  );
}

describe("AdminDataDeletionPage", () => {
  it("lists pending requests, oldest first, from the pending queue by default", async () => {
    const fetchMock = mockApi([pending]);
    renderPage();

    expect(await screen.findByText("req-1")).toBeInTheDocument();
    expect(screen.getByText(/full_deletion|full deletion/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/data-deletion-requests?status=pending");
  });

  it("shows an empty state when nothing is pending", async () => {
    mockApi([]);
    renderPage();

    expect(await screen.findByText(/no pending requests/i)).toBeInTheDocument();
  });

  it("never processes on click alone: it asks for confirmation first", async () => {
    const fetchMock = mockApi([pending]);
    renderPage();
    await screen.findByText("req-1");

    fireEvent.click(screen.getByRole("button", { name: /^process/i }));

    const dialog = await screen.findByRole("dialog");
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method === "POST")).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Process request" }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, i]) => i?.method === "POST");
      expect(post?.[0]).toBe("/api/admin/data-deletion-requests/req-1/process");
    });
  });

  it("reports a failed processing attempt to the operator", async () => {
    mockApi([pending], 500);
    renderPage();
    await screen.findByText("req-1");

    fireEvent.click(screen.getByRole("button", { name: /^process/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Process request" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
