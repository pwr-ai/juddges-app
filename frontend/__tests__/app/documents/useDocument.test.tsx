/**
 * @jest-environment jsdom
 */

import { act, renderHook, waitFor } from "@testing-library/react";

const mockStartDwell = jest.fn(() => jest.fn());
const mockTrack = jest.fn();

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));
jest.mock("@/lib/api", () => ({
  summarizeDocuments: jest.fn(),
  extractKeyPoints: jest.fn(),
}));
jest.mock("@/lib/logger", () => ({
  logger: { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/analytics/track", () => ({
  track: (...args: unknown[]) => mockTrack(...args),
}));
jest.mock("@/lib/analytics/dwell", () => ({
  startDwell: (...args: unknown[]) => mockStartDwell(...(args as [])),
}));

import { useDocument } from "@/app/documents/[id]/_components/useDocument";
import type { DocumentMetadata } from "@/app/documents/[id]/_components/types";

const METADATA = { document_id: "doc-a", title: "A" } as unknown as DocumentMetadata;

type Handler = (url: string) => Promise<Partial<Response>> | Partial<Response>;

function installFetch(handler: Handler) {
  global.fetch = jest.fn().mockImplementation(async (url: string) => handler(String(url)));
}

const ok = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

function urls(): string[] {
  return (global.fetch as jest.Mock).mock.calls.map(([url]) => String(url));
}

describe("useDocument fetch lifecycle", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads similar docs and html on mount without refreshing metadata or showing a spinner", async () => {
    installFetch((url) => {
      if (url.includes("/similar")) return ok({ similar_documents: [] });
      if (url.endsWith("/html")) return ok("<p>body</p>");
      return ok({});
    });

    const { result } = renderHook(() => useDocument("doc-a", METADATA));

    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.htmlString).toBe("<p>body</p>"));
    expect(result.current.loading).toBe(false);
    expect(urls().some((url) => url.endsWith("/metadata"))).toBe(false);
    expect(mockTrack).toHaveBeenCalledWith("judgment_viewed", { document_id: "doc-a" });
    expect(mockStartDwell).toHaveBeenCalledWith("doc-a");
  });

  it("surfaces a fetch failure as an error and clears the spinner", async () => {
    installFetch(() => {
      throw new Error("network down");
    });

    const { result } = renderHook(() => useDocument("doc-a", METADATA));

    await waitFor(() => expect(result.current.error).toBe("network down"));
    expect(result.current.loading).toBe(false);
  });

  it("clears the previous error and refetches when the document id changes", async () => {
    let failing = true;
    installFetch((url) => {
      if (failing) throw new Error("network down");
      if (url.includes("/similar")) return ok({ similar_documents: [] });
      return ok("<p>second</p>");
    });

    const { result, rerender } = renderHook(({ id }) => useDocument(id, METADATA), {
      initialProps: { id: "doc-a" },
    });
    await waitFor(() => expect(result.current.error).toBe("network down"));

    failing = false;
    rerender({ id: "doc-b" });

    await waitFor(() => expect(result.current.htmlString).toBe("<p>second</p>"));
    expect(result.current.error).toBeNull();
    expect(urls().filter((url) => url.endsWith("/doc-b/similar?top_k=3"))).toHaveLength(1);
    expect(mockTrack).toHaveBeenLastCalledWith("judgment_viewed", { document_id: "doc-b" });
  });

  it("shows the spinner only for an explicit metadata refresh", async () => {
    let releaseMetadata!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseMetadata = resolve;
    });
    installFetch(async (url) => {
      if (url.endsWith("/metadata")) {
        await gate;
        return ok({ document_id: "doc-a", title: "Refreshed" });
      }
      if (url.includes("/similar")) return ok({ similar_documents: [] });
      return ok("<p>body</p>");
    });

    const { result } = renderHook(() => useDocument("doc-a", METADATA));
    await waitFor(() => expect(result.current.htmlString).toBe("<p>body</p>"));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.fetchDocumentData();
    });
    expect(result.current.loading).toBe(true);

    releaseMetadata();
    await act(async () => {
      await pending;
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.metadata).toMatchObject({ title: "Refreshed" });
  });
});
