/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import { OnboardingSection } from "@/app/settings/_components/onboarding-section";
import { ONBOARDING_PAGE_PATH, QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";
import { useTourStore } from "@/lib/store/tourStore";

describe("OnboardingSection (#541)", () => {
  beforeEach(() => useTourStore.setState({ isOpen: false }));

  // AC-2
  it("AC-2: Show tour reopens the onboarding tour", () => {
    render(<OnboardingSection />);
    fireEvent.click(screen.getByRole("button", { name: /show tour/i }));
    expect(useTourStore.getState().isOpen).toBe(true);
  });

  // AC-2
  it("AC-2: links to the getting started page", () => {
    render(<OnboardingSection />);
    expect(screen.getByRole("link", { name: /getting started/i })).toHaveAttribute(
      "href",
      ONBOARDING_PAGE_PATH
    );
  });

  // AC-4
  it("AC-4: links to the quickstart guide", () => {
    render(<OnboardingSection />);
    expect(screen.getByRole("link", { name: /quickstart guide/i })).toHaveAttribute(
      "href",
      QUICKSTART_GUIDE_URL
    );
  });
});
