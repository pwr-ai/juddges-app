/**
 * @jest-environment node
 */
import { sentryBuildOptions } from "@/lib/sentry/build-options";

const full = {
  NODE_ENV: "production",
  SENTRY_AUTH_TOKEN: "t",
  SENTRY_ORG: "org",
  SENTRY_PROJECT: "proj",
  SENTRY_RELEASE: "prod-v1.2.3",
};

describe("sentryBuildOptions (#194 source-map upload gating)", () => {
  it("AC-2 null outside production", () => {
    expect(sentryBuildOptions({ ...full, NODE_ENV: "development" })).toBeNull();
  });
  it.each(["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"])(
    "AC-2 null in production when %s missing",
    (k) => {
      expect(sentryBuildOptions({ ...full, [k]: "" })).toBeNull();
    }
  );
  it("AC-2 returns upload options when fully configured", () => {
    const o = sentryBuildOptions(full) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(o).toMatchObject({
      org: "org",
      project: "proj",
      authToken: "t",
      silent: true,
      telemetry: false,
    });
    expect(o.sourcemaps.deleteSourcemapsAfterUpload).toBe(true);
    expect(o.release.name).toBe("prod-v1.2.3");
  });
});
