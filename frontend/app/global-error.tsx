"use client";

/**
 * Root-level error boundary.
 *
 * `app/error.tsx` cannot catch a throw inside its own parent, so any failure in
 * `app/layout.tsx` — the providers, the auth session, the sidebar — bypasses
 * every custom error UI and falls through to Next.js's unstyled default page.
 * This boundary replaces the root layout entirely, which is why it renders its
 * own `<html>` and `<body>`.
 *
 * Imports are kept deliberately narrow: this file is part of the root shell, so
 * anything it pulls in is paid for on every route. `ErrorPanel` imports nothing
 * beyond React for that reason, and the logging goes straight to the console
 * instead of through the app logger.
 * `@sentry/nextjs` is already in the client bundle via `instrumentation-client.ts`,
 * so reporting the crash here adds no extra weight; root-layout crashes are
 * otherwise invisible to Sentry.
 */

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

import { track } from "@/lib/analytics/track";
import {
  ErrorDetails,
  ErrorPanel,
  ERROR_PRIMARY,
  ERROR_SECONDARY,
} from "@/components/errors/ErrorPanel";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({
  error,
  reset,
}: GlobalErrorProps): React.JSX.Element {
  useEffect(() => {
    console.error("[GlobalErrorBoundary] root layout error caught", error);
    Sentry.captureException(error);

    track("error_boundary_triggered", {
      boundary: "global",
      error_name: error.name,
      message: error.message?.slice(0, 200),
      digest: error.digest ?? null,
    });
  }, [error]);

  // `reset` re-renders the tree that threw. When the failure is in the root
  // layout that often is not enough, so a hard reload is the fallback.
  const handleReload = () => {
    if (typeof reset === "function") {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <html lang="en">
      <body className="font-sans antialiased bg-background text-foreground">
        <main className="flex min-h-screen items-center">
          <ErrorPanel
            title="JuDDGES couldn't start"
            message="The error happened before any page could render. Reloading usually fixes it. If it doesn't, contact us and say what time it happened."
            actions={
              <>
                <button type="button" onClick={handleReload} className={ERROR_PRIMARY}>
                  Reload
                </button>
                <button
                  type="button"
                  onClick={() => window.location.assign("/")}
                  className={ERROR_SECONDARY}
                >
                  Go to the home page
                </button>
              </>
            }
          >
            {process.env.NODE_ENV === "development" && <ErrorDetails error={error} />}
          </ErrorPanel>
        </main>
      </body>
    </html>
  );
}
