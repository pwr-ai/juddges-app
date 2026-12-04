/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

import { ItemFeedback } from "@/lib/styles/components/item-feedback";

const from = jest.fn();
const insert = jest.fn(async () => ({ error: null }));
const selectCalls: string[] = [];

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/logger", () => {
  const child = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };
  const log = { ...child, child: jest.fn(() => child) };
  return { __esModule: true, default: log, logger: log };
});
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from: (table: string) => {
      from(table);
      const chain: any = {
        select: (cols: string) => {
          selectCalls.push(`${table}:${cols}`);
          return chain;
        },
        eq: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        insert: (payload: unknown) => (insert as jest.Mock)(table, payload),
        then: (res: any) => res({ data: [], error: null }),
      };
      return chain;
    },
  }),
}));

async function submit(itemType: "message" | "document", itemId: string) {
  const user = userEvent.setup();
  render(<ItemFeedback itemId={itemId} itemType={itemType} />);
  await user.click(screen.getByRole("button", { name: "This was helpful" }));
  await user.type(screen.getByLabelText("Feedback comment"), "great");
  await user.click(screen.getByRole("button", { name: /submit feedback/i }));
  await waitFor(() => expect(insert).toHaveBeenCalled());
}

describe("ItemFeedback persistence (#541)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    selectCalls.length = 0;
  });

  // AC-3
  it("AC-3: document feedback inserts into document_feedback with the migration columns", async () => {
    await submit("document", "/doc/39FBE5DB09");
    const [table, payload] = (insert as jest.Mock).mock.calls[0] as [string, Record<string, unknown>];
    expect(table).toBe("document_feedback");
    expect(Object.keys(payload).sort()).toEqual(
      ["comment", "created_at", "document_id", "feedback_type", "id", "updated_at", "user_id"].sort()
    );
    expect(payload).toMatchObject({
      document_id: "/doc/39FBE5DB09",
      user_id: "user-1",
      feedback_type: "liked",
      comment: "great",
    });
  });

  // AC-3
  it("AC-3: message feedback inserts into message_feedback", async () => {
    await submit("message", "msg-1");
    const [table, payload] = (insert as jest.Mock).mock.calls[0] as [string, Record<string, unknown>];
    expect(table).toBe("message_feedback");
    expect(payload).toHaveProperty("message_id", "msg-1");
  });

  // AC-3
  it("AC-3: does not probe nonexistent item tables or run a count health check", async () => {
    await submit("document", "d1");
    const tables = from.mock.calls.map((c) => c[0]);
    expect(tables).not.toContain("documents");
    expect(tables).not.toContain("messages");
    expect(selectCalls.some((s) => s.endsWith(":count"))).toBe(false);
  });

  // AC-3
  it("AC-3: comment textarea is capped at 2000 characters", async () => {
    const user = userEvent.setup();
    render(<ItemFeedback itemId="d1" itemType="document" />);
    await user.click(screen.getByRole("button", { name: "This was helpful" }));
    expect(screen.getByLabelText("Feedback comment")).toHaveAttribute("maxlength", "2000");
  });
});
