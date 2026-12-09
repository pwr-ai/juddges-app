/**
 * @jest-environment node
 */
const mockServer = jest.fn();
const mockEdge = jest.fn();
jest.mock("@sentry/nextjs", () => ({ captureRequestError: jest.fn(), init: jest.fn() }), { virtual: true });
jest.mock("../sentry.server.config", () => { mockServer(); return {}; });
jest.mock("../sentry.edge.config", () => { mockEdge(); return {}; });

describe("instrumentation.ts (#194)", () => {
  const saved = process.env.NEXT_RUNTIME;
  beforeEach(() => { mockServer.mockClear(); mockEdge.mockClear(); jest.resetModules(); });
  afterEach(() => {
    if (saved === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = saved;
  });

  it("AC-2b imports server config on nodejs runtime", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    const mod = await import("../instrumentation");
    await mod.register();
    expect(mockServer).toHaveBeenCalled();
    expect(mockEdge).not.toHaveBeenCalled();
  });
  it("AC-2b imports edge config on edge runtime", async () => {
    process.env.NEXT_RUNTIME = "edge";
    const mod = await import("../instrumentation");
    await mod.register();
    expect(mockEdge).toHaveBeenCalled();
    expect(mockServer).not.toHaveBeenCalled();
  });
  it("AC-2b nothing for other runtimes; onRequestError exported", async () => {
    delete process.env.NEXT_RUNTIME;
    const mod = await import("../instrumentation");
    await mod.register();
    expect(mockServer).not.toHaveBeenCalled();
    expect(mockEdge).not.toHaveBeenCalled();
    expect(mod.onRequestError).toBeDefined();
  });
});
