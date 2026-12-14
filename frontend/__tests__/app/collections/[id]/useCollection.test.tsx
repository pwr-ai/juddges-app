/**
 * @jest-environment jsdom
 */

import { act, renderHook, waitFor } from "@testing-library/react";

const mockGetCollection = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/lib/api/collections", () => ({
  getCollection: (...args: unknown[]) => mockGetCollection(...args),
  updateCollection: jest.fn(),
  addDocumentToCollection: jest.fn(),
  removeDocumentFromCollection: jest.fn(),
  deleteCollection: jest.fn(),
  addDocumentsToCollection: jest.fn(),
  loadAllCollectionDocuments: jest.fn(),
}));
jest.mock("@/lib/logger", () => ({
  child: () => ({
    info: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/styles/components", () => ({
  showSuccessToast: jest.fn(),
}));

import { useCollection } from "@/app/collections/[id]/_components/useCollection";

const COLLECTION = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  user_id: "user-1",
  name: "Hydrated collection",
  description: "Already loaded",
  created_at: "2026-08-05T00:00:00Z",
  updated_at: "2026-08-05T00:00:00Z",
  documents: [],
  document_count: 37,
};

describe("useCollection hydration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("preserves hydrated counts and skips the immediate detail refetch", async () => {
    const { result } = renderHook(() =>
      useCollection(COLLECTION.id, COLLECTION)
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.totalDocumentCount).toBe(37);
      expect(result.current.allDocumentsLoaded).toBe(false);
    });
    expect(result.current.collection).toEqual(COLLECTION);
    expect(mockGetCollection).not.toHaveBeenCalled();
  });
});

const OTHER_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function collectionWith(id: string, name: string, documents: string[]) {
  return {
    ...COLLECTION,
    id,
    name,
    description: `${name} description`,
    // Typed number[] but ids are strings at runtime (the hook calls String()).
    documents: documents as unknown as number[],
    document_count: documents.length,
  };
}

function documentResponse(documentId: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ document: { document_id: documentId, title: documentId } }),
  };
}

describe("useCollection loading and reset", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockImplementation(async (url: string) =>
      documentResponse(String(url).split("/").pop() as string)
    );
  });

  it("starts loading, fetches the first page once and stops loading", async () => {
    const loaded = collectionWith(COLLECTION.id, "Fetched", []);
    mockGetCollection.mockResolvedValue(loaded);

    const { result } = renderHook(() => useCollection(COLLECTION.id));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.collection).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockGetCollection).toHaveBeenCalledTimes(1);
    expect(mockGetCollection).toHaveBeenCalledWith(COLLECTION.id, { limit: 20 });
    expect(result.current.collection).toEqual(loaded);
    expect(result.current.editName).toBe("Fetched");
  });

  it("stops loading and keeps no collection when the fetch fails", async () => {
    mockGetCollection.mockRejectedValue(new Error("boom"));

    const { result } = renderHook(() => useCollection(COLLECTION.id));

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.collection).toBeNull();
  });

  it("flags hydrated documents as loading until each document resolves", async () => {
    const hydrated = collectionWith(COLLECTION.id, "Hydrated", ["d1", "d2"]);

    const { result } = renderHook(() => useCollection(COLLECTION.id, hydrated));

    await waitFor(() => expect(result.current.loadingDocuments.size).toBe(0));
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch).toHaveBeenCalledWith("/api/documents/d1");
    expect(global.fetch).toHaveBeenCalledWith("/api/documents/d2");
    expect([...result.current.documents.keys()].sort()).toEqual(["d1", "d2"]);
    expect(mockGetCollection).not.toHaveBeenCalled();
  });

  it("resets to the new hydrated collection when the id changes", async () => {
    const first = collectionWith(COLLECTION.id, "First", ["d1"]);
    const second = collectionWith(OTHER_ID, "Second", ["d9"]);

    const { result, rerender } = renderHook(
      ({ id, initial }) => useCollection(id, initial),
      { initialProps: { id: COLLECTION.id, initial: first } }
    );
    await waitFor(() => expect(result.current.documents.has("d1")).toBe(true));
    act(() => {
      result.current.setSearchQuery("x");
      result.current.setCurrentPage(3);
      result.current.setIsTipDismissed(true);
    });

    rerender({ id: OTHER_ID, initial: second });

    expect(result.current.collection).toEqual(second);
    expect(result.current.editName).toBe("Second");
    expect(result.current.searchQuery).toBe("");
    expect(result.current.currentPage).toBe(1);
    expect(result.current.isTipDismissed).toBe(false);
    expect(result.current.totalDocumentCount).toBe(1);
    await waitFor(() => expect(result.current.documents.has("d9")).toBe(true));
    expect(result.current.documents.has("d1")).toBe(false);
    expect(mockGetCollection).not.toHaveBeenCalled();
  });

  it("goes back to loading and refetches when the id changes without hydration", async () => {
    mockGetCollection.mockImplementation(async (id: string) =>
      collectionWith(id, `Name ${id.slice(0, 1)}`, [])
    );

    const { result, rerender } = renderHook(({ id }) => useCollection(id), {
      initialProps: { id: COLLECTION.id },
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ id: OTHER_ID });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.collection).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockGetCollection).toHaveBeenCalledTimes(2);
    expect(mockGetCollection).toHaveBeenLastCalledWith(OTHER_ID, { limit: 20 });
    expect(result.current.collection?.id).toBe(OTHER_ID);
  });

  it("returns to page 1 when the search query changes", async () => {
    const hydrated = collectionWith(COLLECTION.id, "Hydrated", []);
    const { result } = renderHook(() => useCollection(COLLECTION.id, hydrated));

    act(() => result.current.setCurrentPage(3));
    expect(result.current.currentPage).toBe(3);

    act(() => result.current.setSearchQuery("tax"));
    expect(result.current.currentPage).toBe(1);

    act(() => result.current.setCurrentPage(2));
    expect(result.current.currentPage).toBe(2);
    act(() => result.current.setSearchQuery("tax"));
    expect(result.current.currentPage).toBe(2);
  });
});
