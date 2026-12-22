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
import { ONBOARDING_PAGE_PATH, QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

async function goToLastStep(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 6; i++) {
    await user.click(screen.getByRole("button", { name: /next/i }));
  }
}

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

  beforeEach(() => push.mockClear());

  // AC-2
  it("AC-2: resets to step 1 when closed and reopened", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<WelcomeModal open onOpenChange={jest.fn()} />);
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByRole("button", { name: /next/i }));
    }
    expect(screen.getByText(/Step 3 of 7/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /skip tour/i }));
    rerender(<WelcomeModal open={false} onOpenChange={jest.fn()} />);
    rerender(<WelcomeModal open onOpenChange={jest.fn()} />);
    expect(screen.getByText(/Step 1 of 7/)).toBeInTheDocument();
  });

  // AC-2
  it("AC-2: last step links to the walkthrough page and the quickstart guide", async () => {
    const user = userEvent.setup();
    render(<WelcomeModal open onOpenChange={jest.fn()} />);
    await goToLastStep(user);
    expect(screen.getByRole("link", { name: /full walkthrough/i })).toHaveAttribute(
      "href",
      ONBOARDING_PAGE_PATH
    );
    const guide = screen.getByRole("link", { name: /quickstart guide/i });
    expect(guide).toHaveAttribute("href", QUICKSTART_GUIDE_URL);
    expect(guide).toHaveAttribute("target", "_blank");
    expect(guide).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  // AC-1
  it("AC-1: Get Started pushes finishHref when provided", async () => {
    const user = userEvent.setup();
    render(<WelcomeModal open onOpenChange={jest.fn()} finishHref="/onboarding" />);
    await goToLastStep(user);
    await user.click(screen.getByRole("button", { name: /^start$/i }));
    expect(push).toHaveBeenCalledWith("/onboarding");
  });

  // AC-1
  it("AC-1: Get Started does not navigate without finishHref, Skip never navigates", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<WelcomeModal open onOpenChange={jest.fn()} />);
    await goToLastStep(user);
    await user.click(screen.getByRole("button", { name: /^start$/i }));
    expect(push).not.toHaveBeenCalled();
    unmount();

    render(<WelcomeModal open onOpenChange={jest.fn()} finishHref="/onboarding" />);
    await user.click(screen.getByRole("button", { name: /skip tour/i }));
    expect(push).not.toHaveBeenCalled();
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
