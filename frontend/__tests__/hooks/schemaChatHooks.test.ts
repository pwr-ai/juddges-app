import { act, renderHook, waitFor } from "@testing-library/react";

jest.mock("sonner", () => ({
  toast: { loading: jest.fn(), error: jest.fn(), success: jest.fn() },
}));
jest.mock("@/lib/schema-editor/service", () => ({
  schemaService: { loadSchema: jest.fn(), listSchemas: jest.fn() },
}));

import { useSchemaLoad } from "@/hooks/schema-chat/useSchemaLoad";
import { useSchemaMetadataOps } from "@/hooks/schema-chat/useSchemaMetadataOps";
import { schemaService } from "@/lib/schema-editor/service";

const svc = schemaService as unknown as { loadSchema: jest.Mock; listSchemas: jest.Mock };

describe("useSchemaLoad URL load", () => {
  const base = () => ({
    user: { id: "u1" },
    sessionId: "s1",
    isDirty: false,
    searchParams: new URLSearchParams("schemaId=abc"),
    pathname: "/schema-chat",
    router: { replace: jest.fn() },
    isInitializing: false,
    initializeSession: jest.fn(),
    setFields: jest.fn(),
    updateMetadata: jest.fn(),
    onSchemaLoaded: jest.fn(),
    onSchemaReset: jest.fn(),
  });

  beforeEach(() => {
    svc.loadSchema.mockReset();
    svc.listSchemas.mockReset().mockResolvedValue([]);
    svc.loadSchema.mockResolvedValue({
      success: true,
      fields: [],
      schema: { id: "abc", name: "N", userId: "u1", updatedAt: "t" },
    });
  });

  it("loads the URL schema exactly once across re-renders", async () => {
    const params = base();
    const { rerender } = renderHook((p) => useSchemaLoad(p), { initialProps: params });
    await waitFor(() => expect(params.onSchemaLoaded).toHaveBeenCalledTimes(1));
    rerender({ ...params, searchParams: new URLSearchParams("schemaId=abc") });
    rerender({ ...params, sessionId: "s1" });
    await act(async () => {});
    expect(svc.loadSchema).toHaveBeenCalledTimes(1);
    expect(svc.loadSchema).toHaveBeenCalledWith("abc");
  });

  it("asks for confirmation instead of loading when dirty", async () => {
    const params = { ...base(), isDirty: true };
    const { result } = renderHook(() => useSchemaLoad(params));
    await act(async () => {});
    expect(svc.loadSchema).not.toHaveBeenCalled();
    expect(result.current.showLoadSchemaDialog).toBe(true);
    expect(result.current.pendingLoadSchemaId).toBe("abc");
  });
});

describe("useSchemaMetadataOps temp fields", () => {
  const params = (schemaName: string) => ({
    user: { id: "u1" },
    schemaId: null,
    fields: [],
    metadata: { description: `${schemaName}-desc` } as any,
    isSaving: false,
    sessionId: "s1",
    pathname: "/x",
    searchParams: new URLSearchParams(),
    router: { replace: jest.fn() },
    schemaName,
    setIsSaving: jest.fn(),
    setFields: jest.fn(),
    updateMetadata: jest.fn(),
    initializeSession: jest.fn(),
  });

  it("follows schemaName while not editing and is kept while editing", () => {
    const { result, rerender } = renderHook((p) => useSchemaMetadataOps(p), {
      initialProps: params("one"),
    });
    expect(result.current.tempSchemaName).toBe("one");
    rerender(params("two"));
    expect(result.current.tempSchemaName).toBe("two");
    expect(result.current.tempSchemaDescription).toBe("two-desc");

    act(() => {
      result.current.setIsEditingSchemaName(true);
      result.current.setTempSchemaName("typed");
    });
    rerender(params("three"));
    expect(result.current.tempSchemaName).toBe("typed");
  });
});
