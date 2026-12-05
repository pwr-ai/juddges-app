import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";

const mockGetCollections = jest.fn();
const mockCreateCollection = jest.fn();
const mockAddDocuments = jest.fn();
const mockToastSuccess = jest.fn();

jest.mock("@/lib/api/collections", () => ({
  getCollections: (...a: unknown[]) => mockGetCollections(...a),
  createCollection: (...a: unknown[]) => mockCreateCollection(...a),
  addDocumentsToCollection: (...a: unknown[]) => mockAddDocuments(...a),
}));

jest.mock("sonner", () => ({
  toast: {
    success: (...a: unknown[]) => mockToastSuccess(...a),
    error: jest.fn(),
  },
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

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AddToCollectionPicker } = require("@/components/collections/AddToCollectionPicker");

const IDS = ["doc-a", "doc-b"];
const addLabel = "continueActions.pickerAdd:count=2";

function collection(id: string, name: string) {
  return { id, name, user_id: "u", created_at: "", updated_at: "", documents: [] };
}

function result(added: string[], failed: { document_id: string; error: string }[] = []) {
  return { message: "ok", added, failed, total_requested: IDS.length };
}

beforeEach(() => {
  mockGetCollections.mockReset();
  mockCreateCollection.mockReset();
  mockAddDocuments.mockReset();
  mockToastSuccess.mockReset();
});

describe("AddToCollectionPicker (#728)", () => {
  it("AC-1: lists collections and batch-adds the ids once to the chosen one", async () => {
    mockGetCollections.mockResolvedValue([collection("c1", "Tax set"), collection("c2", "Other")]);
    mockAddDocuments.mockResolvedValue(result(IDS));
    const onDone = jest.fn();
    render(<AddToCollectionPicker documentIds={IDS} onDone={onDone} />);

    fireEvent.click(await screen.findByText("Tax set"));
    expect(screen.getByText("Other")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("c1", 2));
    expect(mockAddDocuments).toHaveBeenCalledTimes(1);
    expect(mockAddDocuments).toHaveBeenCalledWith("c1", IDS);
    expect(mockToastSuccess).toHaveBeenCalled();
  });

  it("AC-1: with zero collections it still offers create-new, then adds to the new one", async () => {
    mockGetCollections.mockResolvedValue([]);
    mockCreateCollection.mockResolvedValue({ id: "new-1", name: "Fresh" });
    mockAddDocuments.mockResolvedValue(result(IDS));
    const onDone = jest.fn();
    render(<AddToCollectionPicker documentIds={IDS} onDone={onDone} />);

    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Fresh" } });
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("new-1", 2));
    expect(mockCreateCollection).toHaveBeenCalledWith(expect.objectContaining({ name: "Fresh" }));
    expect(mockAddDocuments).toHaveBeenCalledWith("new-1", IDS);
  });

  it("AC-1: shows an error and does not call onDone when the API rejects", async () => {
    mockGetCollections.mockResolvedValue([collection("c1", "Tax set")]);
    mockAddDocuments.mockRejectedValue(new Error("401"));
    const onDone = jest.fn();
    render(<AddToCollectionPicker documentIds={IDS} onDone={onDone} />);

    fireEvent.click(await screen.findByText("Tax set"));
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("AC-1: disables submit while in flight so a double click posts once", async () => {
    mockGetCollections.mockResolvedValue([collection("c1", "Tax set")]);
    let resolve!: (v: unknown) => void;
    mockAddDocuments.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AddToCollectionPicker documentIds={IDS} />);

    fireEvent.click(await screen.findByText("Tax set"));
    const submit = screen.getByRole("button", { name: addLabel });
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());
    fireEvent.click(submit);

    expect(mockAddDocuments).toHaveBeenCalledTimes(1);
    resolve(result(IDS));
  });

  it("AC-1: reports the number actually added (added.length), not requested", async () => {
    mockGetCollections.mockResolvedValue([collection("c1", "Tax set")]);
    mockAddDocuments.mockResolvedValue(result(["doc-a"], [{ document_id: "doc-b", error: "x" }]));
    const onDone = jest.fn();
    render(<AddToCollectionPicker documentIds={IDS} onDone={onDone} />);

    fireEvent.click(await screen.findByText("Tax set"));
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("c1", 1));
  });
  it("AC-1: after create succeeds but add fails, a retry reuses the created collection", async () => {
    mockGetCollections.mockResolvedValue([]);
    mockCreateCollection.mockResolvedValue({ id: "new-1", name: "Fresh" });
    mockAddDocuments.mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce(result(IDS));
    const onDone = jest.fn();
    render(<AddToCollectionPicker documentIds={IDS} onDone={onDone} />);

    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Fresh" } });
    fireEvent.click(screen.getByRole("button", { name: addLabel }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("new-1", 2));
    expect(mockCreateCollection).toHaveBeenCalledTimes(1);
    expect(mockAddDocuments).toHaveBeenCalledTimes(2);
    expect(mockAddDocuments).toHaveBeenLastCalledWith("new-1", IDS);
  });

  it("AC-1: success toast carries a View collection action and the failed count", async () => {
    mockGetCollections.mockResolvedValue([collection("c1", "Tax set")]);
    mockAddDocuments.mockResolvedValue(result(["doc-a"], [{ document_id: "doc-b", error: "x" }]));
    render(<AddToCollectionPicker documentIds={IDS} />);

    fireEvent.click(await screen.findByText("Tax set"));
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
    const [message, opts] = mockToastSuccess.mock.calls[0];
    expect(message).toBe("continueActions.pickerAdded:count=1,name=Tax set");
    expect(opts.description).toBe("continueActions.pickerFailedSome:count=1");
    expect(opts.action.label).toBe("continueActions.pickerViewCollection");
  });
  it("AC-1: invoking the View collection action navigates to /collections/<id>", async () => {
    mockGetCollections.mockResolvedValue([collection("c1", "Tax set")]);
    mockAddDocuments.mockResolvedValue(result(IDS));
    const push = jest.fn();
    render(
      <AppRouterContext.Provider value={{ push } as never}>
        <AddToCollectionPicker documentIds={IDS} />
      </AppRouterContext.Provider>,
    );

    fireEvent.click(await screen.findByText("Tax set"));
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
    mockToastSuccess.mock.calls[0][1].action.onClick();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/collections/c1");
  });

  it("AC-1: View collection targets the newly created collection id", async () => {
    mockGetCollections.mockResolvedValue([]);
    mockCreateCollection.mockResolvedValue({ id: "new-1", name: "Fresh" });
    mockAddDocuments.mockResolvedValue(result(IDS));
    const push = jest.fn();
    render(
      <AppRouterContext.Provider value={{ push } as never}>
        <AddToCollectionPicker documentIds={IDS} />
      </AppRouterContext.Provider>,
    );

    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Fresh" } });
    fireEvent.click(screen.getByRole("button", { name: addLabel }));

    await waitFor(() => expect(mockToastSuccess).toHaveBeenCalled());
    mockToastSuccess.mock.calls[0][1].action.onClick();
    expect(push).toHaveBeenCalledWith("/collections/new-1");
  });
});
