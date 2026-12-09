/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import { JudgmentFeedback } from "@/components/feedback/judgment-feedback";

jest.mock("@/lib/styles/components/item-feedback", () => ({
  ItemFeedback: ({ itemId, itemType }: { itemId: string; itemType: string }) => (
    <div data-testid="item-feedback" data-id={itemId} data-type={itemType}>
      <button aria-label="This was helpful" />
      <button aria-label="This wasn't helpful" />
    </div>
  ),
}));

describe("JudgmentFeedback (#541)", () => {
  // AC-3
  it("AC-3: signed-in users see the label and both thumbs for the judgment", () => {
    render(<JudgmentFeedback judgmentId="j-1" signedIn />);
    expect(screen.getByText("Was this judgment useful?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "This was helpful" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "This wasn't helpful" })).toBeInTheDocument();
    const fb = screen.getByTestId("item-feedback");
    expect(fb).toHaveAttribute("data-id", "j-1");
    expect(fb).toHaveAttribute("data-type", "document");
  });

  // AC-3
  it("AC-3: renders nothing when not signed in", () => {
    const { container } = render(<JudgmentFeedback judgmentId="j-1" signedIn={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});
