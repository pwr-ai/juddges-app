/**
 * @jest-environment node
 */
import { parseSampleRate, resolveSentryRelease } from "@/lib/sentry/scrub";

describe("resolveSentryRelease (#194)", () => {
  it("AC-4 SENTRY_RELEASE wins", () => {
    expect(
      resolveSentryRelease({ SENTRY_RELEASE: "c", APP_VERSION: "1.0.0", GIT_SHA: "a" })
    ).toBe("c");
  });
  it("AC-4 APP_VERSION becomes prod-v tag, no double prefix", () => {
    expect(resolveSentryRelease({ APP_VERSION: "1.5.30" })).toBe("prod-v1.5.30");
    expect(resolveSentryRelease({ APP_VERSION: "prod-v1.5.30" })).toBe("prod-v1.5.30");
  });
  it("AC-4 unknown/empty APP_VERSION falls to GIT_SHA; nothing -> empty/undefined", () => {
    expect(resolveSentryRelease({ APP_VERSION: "unknown", GIT_SHA: "abc" })).toBe("abc");
    expect(resolveSentryRelease({ APP_VERSION: " ", GIT_SHA: "abc" })).toBe("abc");
    expect(resolveSentryRelease({})).toBeFalsy();
  });
  it("AC-4 blank SENTRY_RELEASE falls through", () => {
    expect(resolveSentryRelease({ SENTRY_RELEASE: "  ", APP_VERSION: "2.0.0" })).toBe(
      "prod-v2.0.0"
    );
  });
});

describe("parseSampleRate (#194)", () => {
  it("AC-5 parses valid, falls back to 0.1 otherwise", () => {
    expect(parseSampleRate("0.25")).toBe(0.25);
    expect(parseSampleRate("abc")).toBe(0.1);
    expect(parseSampleRate("2")).toBe(0.1);
    expect(parseSampleRate(undefined)).toBe(0.1);
  });
});
