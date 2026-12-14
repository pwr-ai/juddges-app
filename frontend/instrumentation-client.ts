/**
 * Browser Sentry entrypoint (Next 15+/Turbopack). Replaces the legacy
 * `sentry.client.config.ts`, which Turbopack ignores. No-op without a DSN.
 */
import * as Sentry from "@sentry/nextjs";

import { initBrowserSentry } from "@/lib/sentry/client-init";

initBrowserSentry(window, document);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
