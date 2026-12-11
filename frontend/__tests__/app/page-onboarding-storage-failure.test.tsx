import { fireEvent, render, screen } from "@testing-library/react";

import HomePage from "@/app/page";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LanguageContext";
import { useDashboardResearchActivity, useDashboardStats } from "@/lib/api/dashboard";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/contexts/LanguageContext", () => ({
  ...jest.requireActual("@/contexts/LanguageContext"),
  useTranslation: jest.fn(),
}));
jest.mock("@/lib/api/dashboard", () => ({
  useDashboardResearchActivity: jest.fn(),
  useDashboardStats: jest.fn(),
}));
jest.mock("@/components/landing/LandingPage", () => ({ LandingPage: () => <div>landing</div> }));

const query = (data: unknown) => ({ data, error: null, isError: false, isLoading: false });
const TOUR = /30-minute tour/;

describe("HomePage onboarding banner without writable storage", () => {
  beforeAll(() => {
    Object.defineProperty(window, "IntersectionObserver", {
      writable: true,
      value: class {
        observe = jest.fn();
        unobserve = jest.fn();
        disconnect = jest.fn();
      },
    });
  });

  beforeEach(() => {
    window.localStorage.clear();
    jest.mocked(useAuth).mockReturnValue({ user: { id: "u" }, loading: false } as ReturnType<typeof useAuth>);
    jest.mocked(useTranslation).mockReturnValue({
      t: (key: string) => key,
      locale: "en",
    } as unknown as ReturnType<typeof useTranslation>);
    jest.mocked(useDashboardStats).mockReturnValue(
      query({ total_judgments: 1, jurisdictions: {}, computed_at: "2026-09-15T08:00:00Z" }) as never,
    );
    jest.mocked(useDashboardResearchActivity).mockReturnValue(
      query({ collectionCount: 0, documentCount: 0, recentCollections: [], recentSearches: [] }) as never,
    );
  });

  it("still hides on dismiss when localStorage.setItem throws", () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    render(<HomePage />);
    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    expect(screen.queryByText(TOUR)).not.toBeInTheDocument();
    jest.restoreAllMocks();
  });
});
