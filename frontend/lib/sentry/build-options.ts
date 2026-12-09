import { resolveSentryRelease } from "./scrub";

type Env = Record<string, string | undefined>;

/**
 * Options for `withSentryConfig`, or `null` when source maps must not be
 * uploaded: not a production build, or token/org/project not all set (#194).
 */
export function sentryBuildOptions(env: Env) {
  const authToken = (env.SENTRY_AUTH_TOKEN ?? "").trim();
  const org = (env.SENTRY_ORG ?? "").trim();
  const project = (env.SENTRY_PROJECT ?? "").trim();
  if (env.NODE_ENV !== "production" || !authToken || !org || !project) return null;
  return {
    org,
    project,
    authToken,
    release: { name: resolveSentryRelease(env) },
    sourcemaps: { deleteSourcemapsAfterUpload: true },
    silent: true,
    telemetry: false,
  };
}
