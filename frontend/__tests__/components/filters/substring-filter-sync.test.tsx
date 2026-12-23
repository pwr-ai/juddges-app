/**
 * Pins how the debounced substring control (`SubstringFilter` in
 * components/filters/extracted-search-filters.tsx) syncs its local text with
 * the `value` prop: a changed prop replaces the local text, an unchanged prop
 * leaves in-progress typing alone.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ExtractedFilterDrawer } from "@/components/filters/extracted-search-filters";
import type { BaseSchemaFilters } from "@/types/base-schema-filter";

function ui(filters: BaseSchemaFilters) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <ExtractedFilterDrawer filters={filters} onChange={() => {}} activeCount={0} />
    </QueryClientProvider>
  );
}

function openCaseName() {
  fireEvent.click(screen.getByRole("button", { name: /Filters/i }));
  fireEvent.click(screen.getByRole("button", { name: /Case name/i }));
  return screen.getByRole("textbox", { name: "Case name" }) as HTMLInputElement;
}

describe("SubstringFilter local/prop sync", () => {
  it("shows the initial prop value", () => {
    render(ui({ case_name: "alpha" }));
    expect(openCaseName().value).toBe("alpha");
  });

  it("replaces local text when the prop value changes", () => {
    const { rerender } = render(ui({ case_name: "alpha" }));
    const input = openCaseName();
    fireEvent.change(input, { target: { value: "typed" } });
    expect(input.value).toBe("typed");

    rerender(ui({ case_name: "beta" }));
    expect(input.value).toBe("beta");
  });

  it("clears local text when the prop value is removed", () => {
    const { rerender } = render(ui({ case_name: "alpha" }));
    const input = openCaseName();
    rerender(ui({}));
    expect(input.value).toBe("");
  });

  it("keeps in-progress typing across a re-render with the same value", () => {
    const { rerender } = render(ui({ case_name: "alpha" }));
    const input = openCaseName();
    fireEvent.change(input, { target: { value: "alphabet" } });

    rerender(ui({ case_name: "alpha" }));
    expect(input.value).toBe("alphabet");
  });
});
