/**
 * @jest-environment node
 */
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

import { proxyToBackend } from "@/app/api/utils/backend-proxy";

const ORIGINAL_KEY = process.env.BACKEND_API_KEY;
const ORIGINAL_BASE = process.env.API_BASE_URL;

describe("proxyToBackend", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_BASE_URL = "http://backend.test";
    process.env.BACKEND_API_KEY = "k";
    mockGetUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    mockGetSession.mockResolvedValue({ data: { session: { access_token: "jwt" } } });
  });

  afterAll(() => {
    if (ORIGINAL_KEY === undefined) delete process.env.BACKEND_API_KEY;
    else process.env.BACKEND_API_KEY = ORIGINAL_KEY;
    if (ORIGINAL_BASE === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = ORIGINAL_BASE;
  });

  // AC-7
  it("fails fast with 500 and no fetch when BACKEND_API_KEY is unset", async () => {
    delete process.env.BACKEND_API_KEY;
    const res = await proxyToBackend({ path: "/x" });
    expect(res.status).toBe(500);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  // AC-7
  it("fails fast when BACKEND_API_KEY is empty or whitespace", async () => {
    for (const value of ["", "   "]) {
      process.env.BACKEND_API_KEY = value;
      const res = await proxyToBackend({ path: "/x" });
      expect(res.status).toBe(500);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  // AC-7
  it("returns an empty 204 body for upstream 204", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(new Response(null, { status: 204 }));
    const res = await proxyToBackend({ path: "/x", method: "DELETE" });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  // AC-7
  it("passes a non-JSON upstream error body through with its content-type", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response("Bad Gateway", { status: 502, headers: { "content-type": "text/plain" } }),
    );
    const res = await proxyToBackend({ path: "/x" });
    expect(res.status).toBe(502);
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(await res.text()).toBe("Bad Gateway");
  });

  // AC-7
  it("returns 500 JSON when fetch rejects", async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error("ECONNREFUSED"));
    const res = await proxyToBackend({ path: "/x" });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain("ECONNREFUSED");
  });
});
