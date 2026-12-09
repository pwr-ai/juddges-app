/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";

const mockGetUser = jest.fn();
const mockGetSession = jest.fn();

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(async () => ({ auth: { getUser: mockGetUser, getSession: mockGetSession } })),
}));
jest.mock("@/lib/logger", () => ({
  __esModule: true,
  default: { child: jest.fn(() => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() })) },
}));

global.fetch = jest.fn();

// AC-11 (#730): the route module does not exist yet.
import { GET } from "@/app/api/compare/pairs/[pairId]/export/route";

function req() {
  return new NextRequest("http://localhost:3026/api/compare/pairs/p1/export");
}

describe("GET /api/compare/pairs/[pairId]/export (via proxyToBackend)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_BASE_URL = "http://backend.test";
    process.env.BACKEND_API_KEY = "k";
    mockGetUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    mockGetSession.mockResolvedValue({ data: { session: { access_token: "jwt" } } });
  });

  it("AC-11: 401s without a session and never calls the backend", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await GET(req(), { params: Promise.resolve({ pairId: "p1" }) });
    expect(res.status).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("AC-11: proxies GET with the encoded id and forwards the CSV headers", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response("﻿field,value\n", {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="compare_pair_2026-12-04.csv"',
          "x-rows-count": "3",
        },
      }),
    );
    const res = await GET(req(), { params: Promise.resolve({ pairId: "p/1" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toContain("compare_pair_2026-12-04.csv");
    expect(res.headers.get("x-rows-count")).toBe("3");
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe("http://backend.test/compare/pairs/p%2F1/export");
    expect(init.method ?? "GET").toBe("GET");
  });
});
