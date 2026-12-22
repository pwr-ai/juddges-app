/**
 * Sentry server-side initialization (loaded via instrumentation.ts).
 * No-op when SENTRY_DSN is not set.
 */

import * as Sentry from "@sentry/nextjs";

import {
  PRIVACY_OPTIONS,
  parseSampleRate,
  resolveSentryRelease,
  scrubBreadcrumbHook,
  scrubEvent,
} from "@/lib/sentry/scrub";

const dsn = process.env.SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    release: resolveSentryRelease(process.env),

    // Keep trace sampling low to avoid budget blow-up.
    tracesSampleRate: parseSampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE),

    // Capture 100% of errors (only traces are sampled).
    sampleRate: 1.0,

    ...PRIVACY_OPTIONS,

    // Tag service=frontend and strip PII (allowlist) before sending.
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumbHook,
  });
}
