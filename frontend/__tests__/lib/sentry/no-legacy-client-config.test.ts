/**
 * @jest-environment node
 */
import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../../..");

describe("Sentry client config under Turbopack (#194)", () => {
  it("AC-2 legacy sentry.client.config.ts is gone (Turbopack ignores it)", () => {
    expect(fs.existsSync(path.join(root, "sentry.client.config.ts"))).toBe(false);
  });
  it("AC-2 instrumentation-client.ts and instrumentation.ts exist", () => {
    expect(fs.existsSync(path.join(root, "instrumentation-client.ts"))).toBe(true);
    expect(fs.existsSync(path.join(root, "instrumentation.ts"))).toBe(true);
  });
});
