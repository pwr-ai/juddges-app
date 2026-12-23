import { fireEvent, render, screen } from "@testing-library/react";

import { ExtractionInstructionsPanel } from "@/components/schema-studio/ExtractionInstructionsPanel";

function panel(value: string, onChange: (v: string) => void = () => {}) {
  return <ExtractionInstructionsPanel value={value} onChange={onChange} debounceMs={10_000} />;
}

describe("ExtractionInstructionsPanel local/prop sync", () => {
  it("shows the prop value in the textarea", () => {
    render(panel("first"));
    expect(screen.getByRole("textbox")).toHaveValue("first");
  });

  it("replaces local text when the prop changes", () => {
    const { rerender } = render(panel("first"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "typing" } });
    rerender(panel("second"));
    expect(screen.getByRole("textbox")).toHaveValue("second");
  });

  it("keeps typed text across a re-render with the same prop value", () => {
    const { rerender } = render(panel("first"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "typing" } });
    rerender(panel("first", () => {}));
    expect(screen.getByRole("textbox")).toHaveValue("typing");
  });
});
