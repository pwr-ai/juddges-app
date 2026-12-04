import { downloadPairCsv } from "@/lib/compare/api";
import { downloadBlob } from "@/lib/file-export";

jest.mock("@/lib/file-export", () => ({ downloadBlob: jest.fn() }));

describe("downloadPairCsv", () => {
  const blob = { size: 3 } as unknown as Blob;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-disposition": 'attachment; filename="compare_pair_2026-12-04.csv"' }),
      blob: () => Promise.resolve(blob),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("AC-11: GETs the pair export route and saves the blob under the server filename", async () => {
    await downloadPairCsv("p1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/compare/pairs/p1/export");
    expect(init?.method ?? "GET").toBe("GET");
    expect(downloadBlob).toHaveBeenCalledWith(blob, "compare_pair_2026-12-04.csv");
  });

  it("AC-11: encodes the pair id", async () => {
    await downloadPairCsv("p/1");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/compare/pairs/p%2F1/export");
  });

  it("AC-11: throws on a non-ok response without saving anything", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, headers: new Headers() });
    await expect(downloadPairCsv("p1")).rejects.toThrow("HTTP 404");
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
