import { scrubEvent } from "@/lib/sentry/scrub";
import { initBrowserSentry } from "@/lib/sentry/client-init";

const mockInit = jest.fn();
jest.mock("@sentry/nextjs", () => ({
  init: (...a: unknown[]) => mockInit(...a),
  captureRouterTransitionStart: jest.fn(),
}));

type Win = Window & { __env?: Record<string, string> };

describe("initBrowserSentry (#194)", () => {
  beforeEach(() => mockInit.mockClear());

  it("AC-2b no DSN anywhere -> no init", () => {
    const win = { __env: {} } as unknown as Win;
    initBrowserSentry(win, { readyState: "complete", addEventListener: jest.fn() } as unknown as Document);
    expect(mockInit).not.toHaveBeenCalled();
  });

  it("AC-2b DSN in window.__env -> init once with scrubbing, release, rate", () => {
    const win = {
      __env: {
        NEXT_PUBLIC_SENTRY_DSN: "https://p@example.invalid/1",
        NEXT_PUBLIC_SENTRY_RELEASE: "prod-v1.2.3",
        NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: "0.3",
      },
    } as unknown as Win;
    initBrowserSentry(win, { readyState: "complete", addEventListener: jest.fn() } as unknown as Document);
    expect(mockInit).toHaveBeenCalledTimes(1);
    const opts = mockInit.mock.calls[0][0];
    expect(opts.dsn).toBe("https://p@example.invalid/1");
    expect(opts.sendDefaultPii).toBe(false);
    expect(opts.beforeSend).toBe(scrubEvent);
    expect(opts.release).toBe("prod-v1.2.3");
    expect(opts.tracesSampleRate).toBe(0.3);
  });

  it("AC-2b defers to DOMContentLoaded when DSN not yet visible, inits once", () => {
    const win = { __env: {} } as unknown as Win;
    const listeners: Array<() => void> = [];
    const doc = {
      readyState: "loading",
      addEventListener: (_: string, cb: () => void) => listeners.push(cb),
    } as unknown as Document;
    initBrowserSentry(win, doc);
    expect(mockInit).not.toHaveBeenCalled();
    win.__env = { NEXT_PUBLIC_SENTRY_DSN: "https://p@example.invalid/1" };
    listeners.forEach((l) => l());
    listeners.forEach((l) => l());
    expect(mockInit).toHaveBeenCalledTimes(1);
    expect(mockInit.mock.calls[0][0].dsn).toBe("https://p@example.invalid/1");
  });
});
