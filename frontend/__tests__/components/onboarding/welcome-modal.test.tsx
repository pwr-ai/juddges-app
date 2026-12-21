/**
 * Tests for the WelcomeModal onboarding tour.
 *
 * @jest-environment jsdom
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

import { WelcomeModal } from "@/components/onboarding/welcome-modal";

describe("WelcomeModal", () => {
  it("opens on the first step with the welcome content", () => {
    render(<WelcomeModal open onOpenChange={jest.fn()} />);

    expect(
      screen.getByRole("heading", { name: "Case law from Poland and England & Wales" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 7/)).toBeInTheDocument();
  });

  it("covers the features required by issue #111", async () => {
    const user = userEvent.setup();
    render(<WelcomeModal open onOpenChange={jest.fn()} />);

    const titlesInOrder = [
      "Search",
      "Chat",
      "Collections",
      "Schema extraction",
      "Find your way around", // sidebar navigation
      "Using AI output in practice",
    ];

    for (const title of titlesInOrder) {
      await user.click(screen.getByRole("button", { name: /next/i }));
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
  });

  it("calls onComplete on the final step", async () => {
    const user = userEvent.setup();
    const onComplete = jest.fn();
    render(<WelcomeModal open onOpenChange={jest.fn()} onComplete={onComplete} />);

    // 6 Next clicks reach the last (7th) step, where the button becomes "Start".
    for (let i = 0; i < 6; i++) {
      await user.click(screen.getByRole("button", { name: /next/i }));
    }
    await user.click(screen.getByRole("button", { name: /^start$/i }));

    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe("WelcomeModal layout", () => {
  it("lays every step out in one grid cell so the footer keeps its position", () => {
    render(<WelcomeModal open onOpenChange={jest.fn()} />);

    const headings = screen.getAllByRole("heading", { hidden: true });
    expect(headings).toHaveLength(7);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });
});
