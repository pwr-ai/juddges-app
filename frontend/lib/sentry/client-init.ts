import * as Sentry from "@sentry/nextjs";

import { PRIVACY_OPTIONS, parseSampleRate, scrubBreadcrumbHook, scrubEvent } from "./scrub";

type EnvWindow = Window & { __env?: Record<string, string | undefined> };

function readDsn(win: EnvWindow): string {
  const fromRuntime = win.__env?.NEXT_PUBLIC_SENTRY_DSN;
  // Static reference on purpose: dev-server fallback; inlined empty in release builds.
  const fallback = process.env.NEXT_PUBLIC_SENTRY_DSN;
  return (fromRuntime || fallback || "").trim();
}

function init(win: EnvWindow, dsn: string): void {
  const env = win.__env ?? {};
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    release: env.NEXT_PUBLIC_SENTRY_RELEASE?.trim() || undefined,
    tracesSampleRate: parseSampleRate(
      env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ??
        process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE
    ),
    sampleRate: 1.0,
    ...PRIVACY_OPTIONS,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumbHook,
  });
}

/**
 * Initialise the browser SDK from `window.__env` (runtime config, #578).
 * Next's client chunks are async and may evaluate before the sync
 * `/runtime-env.js` head script, so when no DSN is visible yet and the
 * document is still loading, defer to DOMContentLoaded. Inits at most once.
 * No-op without a DSN.
 */
export function initBrowserSentry(win: EnvWindow, doc: Document): void {
  let done = false;
  const run = () => {
    if (done) return;
    const dsn = readDsn(win);
    if (!dsn) return;
    done = true;
    init(win, dsn);
  };
  if (readDsn(win)) {
    run();
  } else if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", run);
  }
}
