/**
 * Next.js instrumentation hook: loads the server/edge Sentry config. Without
 * this file `sentry.server.config.ts` / `sentry.edge.config.ts` are never
 * imported under Turbopack.
 */
import * as Sentry from "@sentry/nextjs";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  } else if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
