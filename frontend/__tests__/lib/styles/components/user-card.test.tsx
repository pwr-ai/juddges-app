/**
 * @jest-environment jsdom
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import { UserCard } from "@/lib/styles/components/user-card";
import { QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";
import { useTourStore } from "@/lib/store/tourStore";

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signOut: jest.fn() }) }));
jest.mock("@/hooks/use-current-user-name", () => ({
  __esModule: true,
  default: () => "Test User",
}));
jest.mock("@/lib/styles/components/user-avatar", () => ({ UserAvatar: () => null }));

describe("UserCard help section (#541)", () => {
  beforeEach(() => useTourStore.setState({ isOpen: false }));

  // AC-2
  it("AC-2: Show tour opens the tour and closes the menu", () => {
    const onClose = jest.fn();
    render(<UserCard onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /show tour/i }));
    expect(useTourStore.getState().isOpen).toBe(true);
    expect(onClose).toHaveBeenCalled();
  });

  // AC-4
  it("AC-4: Quickstart guide links to the published guide", () => {
    render(<UserCard />);
    expect(screen.getByRole("link", { name: /quickstart guide/i })).toHaveAttribute(
      "href",
      QUICKSTART_GUIDE_URL
    );
  });
});
