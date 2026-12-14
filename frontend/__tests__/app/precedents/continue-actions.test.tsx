import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockFindPrecedents = jest.fn();

jest.mock("@/lib/api", () => ({
  findPrecedents: (...args: unknown[]) => mockFindPrecedents(...args),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("@/contexts/LanguageContext", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values
        ? `${key}:${Object.entries(values)
            .map(([k, v]) => `${k}=${v}`)
            .join(",")}`
        : key,
  }),
}));

jest.mock("@/components/charts", () => ({
  HorizontalBarChart: (props: {
    items: { name: string; count: number }[];
    onBarClick?: (name: string) => void;
  }) => (
    <div data-testid="chart">
      {props.items.map((i) => (
        <button key={i.name} aria-label={`bar ${i.name}`} onClick={() => props.onBarClick?.(i.name)} />
      ))}
    </div>
  ),
}));

jest.mock("@/components/collections/AddToCollectionPicker", () => ({
  AddToCollectionPicker: (props: { documentIds: string[] }) => (
    <div data-testid="picker" data-ids={JSON.stringify(props.documentIds)} />
  ),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PrecedentsPage = require("@/app/precedents/page").default;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { makeCohort } = require("./cohort-fixture");

function precedent(id: string) {
  return {
    document_id: id,
    title: `Judgment ${id}`,
    document_type: "judgment",
    date_issued: "2023-01-01",
    court_name: "Court of Appeal",
    outcome: null,
    legal_bases: null,
    summary: null,
    similarity_score: 0.7,
    relevance_score: null,
    matching_factors: [],
    relevance_explanation: null,
  };
}

const RESPONSE = {
  query: "q",
  precedents: [precedent("d1"), precedent("a1")],
  total_found: 2,
  search_strategy: "semantic_similarity",
  enhanced_query: null,
  cohort: makeCohort(),
  resolved_case: null,
};

const selectLabel = (id: string) => `continueActions.selectPrecedent:title=Judgment ${id}`;
const selectedCount = (n: number) => `continueActions.selectedCount:count=${n}`;

async function search(response: Record<string, unknown> = RESPONSE) {
  mockFindPrecedents.mockResolvedValueOnce(response);
  render(<PrecedentsPage />);
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "a juvenile drug appeal with three co-defendants" },
  });
  fireEvent.click(screen.getByRole("button", { name: /search for precedents/i }));
  await waitFor(() => expect(mockFindPrecedents).toHaveBeenCalled());
}

beforeEach(() => mockFindPrecedents.mockReset());

describe("precedents page — continue actions (#728)", () => {
  it("AC-1: renders no checkboxes and no bar before a search", () => {
    render(<PrecedentsPage />);

    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByText("continueActions.addToCollection")).not.toBeInTheDocument();
  });

  it("AC-1: gives every result card a named checkbox after a search", async () => {
    await search();

    expect(await screen.findByRole("checkbox", { name: selectLabel("d1") })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: selectLabel("a1") })).toBeInTheDocument();
  });

  it("AC-1: disables both actions at 0 selected and enables them after selecting two", async () => {
    await search();
    await screen.findByRole("checkbox", { name: selectLabel("d1") });

    expect(screen.getByRole("button", { name: "continueActions.addToCollection" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "continueActions.openReasoningLines" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "continueActions.openReasoningLines" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: selectLabel("d1") }));
    fireEvent.click(screen.getByRole("checkbox", { name: selectLabel("a1") }));

    expect(screen.getByText(selectedCount(2))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "continueActions.addToCollection" })).toBeEnabled();
  });

  it("AC-2: Open reasoning lines links to /reasoning-lines?judgments=<encoded ids>", async () => {
    await search();
    fireEvent.click(await screen.findByRole("checkbox", { name: selectLabel("d1") }));
    fireEvent.click(screen.getByRole("checkbox", { name: selectLabel("a1") }));

    const link = screen.getByRole("link", { name: "continueActions.openReasoningLines" });
    expect(link).toHaveAttribute("href", "/reasoning-lines?judgments=d1%2Ca1");
  });

  it("AC-1: Add to collection opens the picker with the selected ids", async () => {
    await search();
    fireEvent.click(await screen.findByRole("checkbox", { name: selectLabel("d1") }));
    fireEvent.click(screen.getByRole("checkbox", { name: selectLabel("a1") }));

    fireEvent.click(screen.getByRole("button", { name: "continueActions.addToCollection" }));

    const picker = await screen.findByTestId("picker");
    expect(JSON.parse(picker.getAttribute("data-ids") as string)).toEqual(["d1", "a1"]);
  });

  it("AC-1: Select all visible selects only the cohort-filtered ids; selection survives clearing the filter; Clear empties", async () => {
    await search();
    await screen.findByRole("checkbox", { name: selectLabel("d1") });

    fireEvent.click(await screen.findByRole("button", { name: "dismissed: 3" }));
    await waitFor(() => expect(screen.queryByText("Judgment a1")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "continueActions.selectAllVisible" }));
    expect(screen.getByText(selectedCount(1))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "precedents.cohortClearFilter" }));
    await screen.findByRole("checkbox", { name: selectLabel("a1") });
    expect(screen.getByRole("checkbox", { name: selectLabel("d1") })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: selectLabel("a1") })).not.toBeChecked();
    expect(screen.getByText(selectedCount(1))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "continueActions.clearSelection" }));
    expect(screen.getByRole("checkbox", { name: selectLabel("d1") })).not.toBeChecked();
  });

  it("AC-1: a new search clears the selection", async () => {
    await search();
    fireEvent.click(await screen.findByRole("checkbox", { name: selectLabel("d1") }));
    expect(screen.getByText(selectedCount(1))).toBeInTheDocument();

    mockFindPrecedents.mockResolvedValueOnce(RESPONSE);
    fireEvent.click(screen.getByRole("button", { name: /search for precedents/i }));
    await waitFor(() => expect(mockFindPrecedents).toHaveBeenCalledTimes(2));

    await waitFor(() => expect(screen.queryByText(selectedCount(1))).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: selectLabel("d1") })).not.toBeChecked();
  });

  it("AC-3: does not render a Draft memo control", async () => {
    await search();
    await screen.findByRole("checkbox", { name: selectLabel("d1") });

    expect(screen.queryByText(/draft ?memo/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /draft ?memo/i })).not.toBeInTheDocument();
  });
});
