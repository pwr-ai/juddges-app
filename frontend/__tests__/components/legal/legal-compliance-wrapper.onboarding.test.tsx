/**
 * #541: first-login onboarding gating in LegalComplianceWrapper.
 *
 * @jest-environment jsdom
 */
import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

import { LegalComplianceWrapper } from "@/components/legal/legal-compliance-wrapper";
import { useTourStore } from "@/lib/store/tourStore";

let metadata: Record<string, unknown> = {};
const updateUser = jest.fn(async () => ({ data: {}, error: null }));
const push = jest.fn();

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false }),
}));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { user_metadata: metadata } } }),
      updateUser: (...args: unknown[]) => (updateUser as jest.Mock)(...args),
    },
  }),
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));
jest.mock("@/lib/logger", () => {
  const child = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };
  const log = { ...child, child: jest.fn(() => child) };
  return { __esModule: true, default: log, logger: log };
});

const ACCEPTED = { professional_acknowledgment_accepted: true };

async function renderWrapper() {
  render(
    <LegalComplianceWrapper>
      <div>page</div>
    </LegalComplianceWrapper>
  );
  await act(async () => {});
}

describe("LegalComplianceWrapper onboarding (#541)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    metadata = {};
    useTourStore.setState({ isOpen: false });
  });

  // AC-1
  it("AC-1: shows the acknowledgment, not the welcome tour, before acknowledgment", async () => {
    await renderWrapper();
    expect(await screen.findByRole("dialog", { name: /professional/i })).toBeInTheDocument();
    expect(screen.queryByText(/Step 1 of 7/)).not.toBeInTheDocument();
  });

  // AC-1
  it("AC-1: opens the welcome tour for an acknowledged user who has not onboarded", async () => {
    metadata = { ...ACCEPTED };
    await renderWrapper();
    expect(await screen.findByText(/Step 1 of 7/)).toBeInTheDocument();
  });

  // AC-1
  it("AC-1: shows no tour when onboarding_completed is true", async () => {
    metadata = { ...ACCEPTED, onboarding_completed: true };
    await renderWrapper();
    expect(screen.queryByText(/Step 1 of 7/)).not.toBeInTheDocument();
  });

  // AC-1
  it("AC-1: Skip persists onboarding_completed exactly once", async () => {
    metadata = { ...ACCEPTED };
    const user = userEvent.setup();
    await renderWrapper();
    await user.click(await screen.findByRole("button", { name: /skip tour/i }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ onboarding_completed: true }),
      })
    );
    expect(push).not.toHaveBeenCalled();
  });

  // AC-1
  it("AC-1: closing with Escape persists onboarding_completed", async () => {
    metadata = { ...ACCEPTED };
    const user = userEvent.setup();
    await renderWrapper();
    await screen.findByText(/Step 1 of 7/);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ onboarding_completed: true }),
      })
    );
  });

  // AC-1
  it("AC-1: closing with the X button persists onboarding_completed", async () => {
    metadata = { ...ACCEPTED };
    const user = userEvent.setup();
    await renderWrapper();
    await screen.findByText(/Step 1 of 7/);
    await user.click(screen.getByRole("button", { name: /^close$/i }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
  });

  // AC-1
  it("AC-1: finishing the first-run tour navigates to /onboarding", async () => {
    metadata = { ...ACCEPTED };
    const user = userEvent.setup();
    await renderWrapper();
    await screen.findByText(/Step 1 of 7/);
    for (let i = 0; i < 6; i++) {
      await user.click(screen.getByRole("button", { name: /next/i }));
    }
    await user.click(screen.getByRole("button", { name: /get started/i }));
    expect(push).toHaveBeenCalledWith("/onboarding");
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
  });

  // AC-2
  it("AC-2: replaying the tour for an onboarded user neither persists nor navigates", async () => {
    metadata = { ...ACCEPTED, onboarding_completed: true };
    const user = userEvent.setup();
    await renderWrapper();
    act(() => useTourStore.getState().openTour());
    expect(await screen.findByText(/Step 1 of 7/)).toBeInTheDocument();
    for (let i = 0; i < 6; i++) {
      await user.click(screen.getByRole("button", { name: /next/i }));
    }
    await user.click(screen.getByRole("button", { name: /get started/i }));
    expect(updateUser).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
