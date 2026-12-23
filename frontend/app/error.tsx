"use client";

import { useEffect } from "react";
import Link from "next/link";
import logger from "@/lib/logger";
import {
  ErrorDetails,
  ErrorPanel,
  ERROR_PRIMARY,
  ERROR_SECONDARY,
} from "@/components/errors/ErrorPanel";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: ErrorProps): React.JSX.Element {
  const errorLogger = logger.child("AppErrorBoundary");

  useEffect(() => {
    errorLogger.error("Application error caught", error, {
      digest: error.digest,
      message: error.message,
      stack: error.stack,
    });
  }, [error, errorLogger]);

  // Ensure reset is a function before passing it
  const handleRetry = reset && typeof reset === 'function' ? reset : () => {
    window.location.reload();
  };

  return (
    <ErrorPanel
      title="This page didn't load"
      message="Something failed while rendering it. Try again; if it keeps failing, reload the page."
      actions={
        <>
          <button type="button" onClick={handleRetry} className={ERROR_PRIMARY}>
            Try again
          </button>
          <Link href="/" className={ERROR_SECONDARY}>
            Go to the home page
          </Link>
        </>
      }
    >
      {process.env.NODE_ENV === "development" && <ErrorDetails error={error} />}
    </ErrorPanel>
  );
}
