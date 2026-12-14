/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import HelpPage from "@/app/help/page";
import { QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";

jest.mock("@/lib/store/tourStore", () => ({ useTourStore: () => jest.fn() }));

describe("/help quickstart link (#541)", () => {
  // AC-4
  it("AC-4: links to the quickstart guide", () => {
    render(<HelpPage />);
    const links = screen.getAllByRole("link", { name: /quickstart guide/i });
    expect(links.some((a) => a.getAttribute("href") === QUICKSTART_GUIDE_URL)).toBe(true);
  });
});
