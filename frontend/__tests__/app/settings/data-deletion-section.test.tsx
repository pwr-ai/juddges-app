import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { DataDeletionSection } from "@/app/settings/_components/data-deletion-section";

const ALL_TYPES = ["audit_logs", "analytics", "feedback", "search_queries", "user_consent"];

function mockApi(requests: unknown[] = []) {
  const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return { ok: true, json: async () => ({ status: "success", request_id: "r-new" }) };
    }
    return { ok: true, json: async () => ({ requests }) };
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const posts = (fetchMock: jest.Mock) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

async function confirmAndSubmit() {
  fireEvent.click(screen.getByRole("button", { name: "Review request" }));
  const dialog = await screen.findByRole("dialog");
  const submit = within(dialog).getByRole("button", { name: "Submit request" });
  expect(submit).toBeDisabled();
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /cannot be undone/i }));
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
}

describe("DataDeletionSection", () => {
  it("does not submit until the explicit confirm step is completed", async () => {
    const fetchMock = mockApi();
    render(<DataDeletionSection />);
    await screen.findByText(/no requests/i);

    fireEvent.click(screen.getByRole("button", { name: "Review request" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("submits a full deletion naming every data type", async () => {
    const fetchMock = mockApi();
    render(<DataDeletionSection />);
    await screen.findByText(/no requests/i);

    await confirmAndSubmit();

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    const [url, init] = posts(fetchMock)[0];
    expect(url).toBe("/api/legal/data-deletion");
    expect(JSON.parse(init.body)).toEqual({
      request_type: "full_deletion",
      data_types: ALL_TYPES,
    });
  });

  it("anonymization sends explicit types without user_consent", async () => {
    const fetchMock = mockApi();
    render(<DataDeletionSection />);
    await screen.findByText(/no requests/i);

    fireEvent.click(screen.getByRole("radio", { name: /anonymi[sz]ation/i }));
    await confirmAndSubmit();

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(posts(fetchMock)[0][1].body)).toEqual({
      request_type: "anonymization",
      data_types: ["audit_logs", "analytics", "feedback", "search_queries"],
    });
  });

  it("partial deletion needs at least one data type and sends only those chosen", async () => {
    const fetchMock = mockApi();
    render(<DataDeletionSection />);
    await screen.findByText(/no requests/i);

    fireEvent.click(screen.getByRole("radio", { name: /partial deletion/i }));
    expect(screen.getByRole("button", { name: "Review request" })).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: /feedback/i }));
    await confirmAndSubmit();

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(posts(fetchMock)[0][1].body)).toEqual({
      request_type: "partial_deletion",
      data_types: ["feedback"],
    });
  });

  it("states honestly what each option removes and retains", async () => {
    mockApi();
    render(<DataDeletionSection />);
    await screen.findByText(/no requests/i);

    expect(screen.getByText(/does not delete your account/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /anonymi[sz]ation/i }));
    expect(screen.getByText(/records are kept/i)).toBeInTheDocument();
  });

  it("shows the user's own requests with their status", async () => {
    mockApi([
      { id: "a", request_type: "full_deletion", data_types: ALL_TYPES, status: "completed",
        created_at: "2026-11-01T10:00:00Z", completed_at: "2026-11-02T10:00:00Z" },
      { id: "b", request_type: "anonymization", data_types: ["audit_logs"], status: "pending",
        created_at: "2026-11-03T10:00:00Z", completed_at: null },
      { id: "c", request_type: "partial_deletion", data_types: ["feedback"], status: "failed",
        created_at: "2026-11-04T10:00:00Z", completed_at: null },
    ]);
    render(<DataDeletionSection />);

    const list = await screen.findByRole("list", { name: /your requests/i });
    expect(within(list).getByText("Completed")).toBeInTheDocument();
    expect(within(list).getByText("Pending")).toBeInTheDocument();
    expect(within(list).getByText("Failed")).toBeInTheDocument();
  });

  it("surfaces a load failure instead of an empty list", async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    render(<DataDeletionSection />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("loads the request list exactly once on mount", async () => {
    const fetchMock = mockApi([]);
    render(<DataDeletionSection />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await screen.findByRole("button", { name: "Review request" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("re-reads the list after a successful submit and shows the new request", async () => {
    let created = false;
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        created = true;
        return { ok: true, json: async () => ({ status: "success" }) };
      }
      const requests = created
        ? [{ id: "new", request_type: "full_deletion", data_types: ALL_TYPES, status: "pending",
            created_at: "2026-11-05T10:00:00Z", completed_at: null }]
        : [];
      return { ok: true, json: async () => ({ requests }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<DataDeletionSection />);
    await screen.findByRole("button", { name: "Review request" });

    await confirmAndSubmit();

    const list = await screen.findByRole("list", { name: /your requests/i });
    expect(within(list).getByText("Pending")).toBeInTheDocument();
    expect(posts(fetchMock as unknown as jest.Mock)).toHaveLength(1);
  });

  it("ignores a list response that arrives after unmount", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    let release: () => void = () => {};
    global.fetch = jest.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, json: async () => ({ requests: [] }) });
        }),
    ) as unknown as typeof fetch;
    const { unmount } = render(<DataDeletionSection />);
    unmount();
    release();
    await Promise.resolve();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
