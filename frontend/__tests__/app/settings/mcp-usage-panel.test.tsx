import { render, screen, within } from "@testing-library/react";

import { McpUsagePanel, type McpUsage } from "@/app/settings/_components/mcp-usage-panel";

const USAGE: McpUsage = {
  plan: { code: "free", name: "Free", daily_call_limit: 100, monthly_call_limit: 1000 },
  today: { calls: 100, limit: 100, resets_at: "2026-12-16T00:00:00+00:00" },
  month: { calls: 250, limit: 1000, resets_at: "2027-01-01T00:00:00+00:00" },
  counter_source: "redis",
  window_days: 30,
  by_key: [
    { key_id: "k1", name: "laptop", prefix: "jdg_mcp_Ab3xK9pQ", revoked: false, calls: 1234, errors: 5 },
    { key_id: "k2", name: null, prefix: "jdg_mcp_Zq4mW7nR", revoked: true, calls: 2, errors: 0 },
  ],
};

function mockFetch(body: unknown, ok = true) {
  const fetchMock = jest.fn(async () => ({ ok, json: async () => body }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe("McpUsagePanel", () => {
  it("shows the plan, both windows against their limits and the per-key breakdown", async () => {
    const fetchMock = mockFetch(USAGE);
    render(<McpUsagePanel />);

    const region = await screen.findByRole("region", { name: "MCP usage" });
    expect(await within(region).findByText("Free")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/mcp-usage");

    const today = within(region).getByRole("meter", { name: "Today calls" });
    expect(today).toHaveAttribute("aria-valuenow", "100");
    expect(today).toHaveAttribute("aria-valuemax", "100");
    expect(within(region).getByRole("meter", { name: "This month calls" })).toHaveAttribute(
      "aria-valuenow",
      "250",
    );
    expect(within(region).getByText(/Limit reached/)).toBeInTheDocument();
    expect(within(region).getByText(/Resets 2026-12-16 00:00 UTC/)).toBeInTheDocument();

    const rows = within(region).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("jdg_mcp_Ab3xK9pQ…")).toBeInTheDocument();
    expect(within(rows[1]).getByText("1,234")).toBeInTheDocument();
    expect(within(rows[2]).getByText(/revoked/)).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Contact us to upgrade" })).toHaveAttribute(
      "href",
      "/contact",
    );
  });

  it("renders an unlimited plan without meters", async () => {
    mockFetch({
      ...USAGE,
      plan: { code: "enterprise", name: "Enterprise", daily_call_limit: null, monthly_call_limit: null },
      today: { ...USAGE.today, calls: 5, limit: null },
      month: { ...USAGE.month, calls: 9, limit: null },
      by_key: [],
    });
    render(<McpUsagePanel />);
    expect(await screen.findByText("Enterprise")).toBeInTheDocument();
    expect(screen.queryAllByRole("meter")).toHaveLength(0);
    expect(screen.getAllByText(/unlimited/)).toHaveLength(2);
    expect(screen.getByText("No calls in the last 30 days.")).toBeInTheDocument();
  });

  it("says when the figures come from the lagging rollup", async () => {
    mockFetch({ ...USAGE, counter_source: "rollup" });
    render(<McpUsagePanel />);
    expect(await screen.findByText(/may lag by a minute/)).toBeInTheDocument();
  });

  it("shows an error when usage cannot be loaded", async () => {
    mockFetch({ error: "nope" }, false);
    render(<McpUsagePanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load MCP usage");
  });
});
