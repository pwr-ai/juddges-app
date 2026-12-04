/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest } from "next/server";

const mockGetUser = jest.fn();
const mockGetSession = jest.fn();

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(async () => ({ auth: { getUser: mockGetUser, getSession: mockGetSession } })),
}));
jest.mock("@/lib/logger", () => ({
  __esModule: true,
  logger: { error: jest.fn(), info: jest.fn() },
  default: { child: jest.fn(() => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() })) },
}));

global.fetch = jest.fn();

import { POST } from "@/app/api/schema-generator/test/route";

const body = {
  schema: { court: { type: "string", description: "Court name" } },
  collection_id: "c1",
  document_ids: ["d1", "d2"],
};

function req(raw: string = JSON.stringify(body)) {
  return new NextRequest("http://localhost:3026/api/schema-generator/test", {
    method: "POST", body: raw, headers: { "Content-Type": "application/json" },
  });
}

function upstreamResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

describe("POST /api/schema-generator/test (via proxyToBackend)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_BASE_URL = "http://backend.test";
    process.env.BACKEND_API_KEY = "k";
    mockGetUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    mockGetSession.mockResolvedValue({ data: { session: { access_token: "jwt" } } });
  });

  it("AC-1: 401s without a session and never calls the backend", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await POST(req())).status).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("AC-1: forwards to the backend with bearer + api key and returns upstream JSON verbatim", async () => {
    const upstream = {
      results: [{ document_id: "d1", success: true, extracted_data: { court: "SN-real" }, error: null, execution_time: 12.5 }],
      statistics: { total: 1, successful: 1, failed: 0, success_rate: 100, average_time: 12.5 },
    };
    (global.fetch as jest.Mock).mockResolvedValue(upstreamResponse(upstream));
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(upstream);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe("http://backend.test/schema-generator/test");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer jwt");
    expect(init.headers["X-API-Key"]).toBe("k");
    expect(JSON.parse(init.body)).toEqual(body);
  });

  it("AC-2: defaults a missing collection_id so callers reach the real extractor", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(upstreamResponse({ results: [], statistics: {} }));
    const { collection_id: _omit, ...withoutCollection } = body;
    await POST(req(JSON.stringify(withoutCollection)));
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ ...withoutCollection, collection_id: "schema-test" });
  });

  it("AC-2: invalid JSON body is a 400 and never reaches the backend", async () => {
    const res = await POST(req("{not json"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON body" });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([400, 429])("AC-3: upstream %i passes through with the same status and body", async (status) => {
    const payload = { detail: `upstream ${status}` };
    (global.fetch as jest.Mock).mockResolvedValue(upstreamResponse(payload, status));
    const res = await POST(req());
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(payload);
  });

  it("AC-4: route source contains no mock payload generator", () => {
    const src = readFileSync(join(process.cwd(), "app/api/schema-generator/test/route.ts"), "utf8");
    expect(src).not.toMatch(/Math\.random/);
    expect(src).not.toMatch(/Sample /);
  });
});
