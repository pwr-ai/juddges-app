/**
 * Plain error panel for full-page errors (404, route errors, the root error
 * boundary). Imports nothing beyond React so the root shell can use it
 * without pulling in the component library.
 */
import React from "react";

export const ERROR_PRIMARY =
  "inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-primary/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none";
export const ERROR_SECONDARY =
  "inline-flex h-10 items-center justify-center gap-2 rounded-md border border-input bg-card px-4 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none";

export function ErrorPanel({
  code,
  title,
  message,
  actions,
  children,
  fill = true,
  as: Heading = "h1",
}: {
  /** Short status line above the title, such as "404" */
  code?: string;
  title: string;
  message: React.ReactNode;
  actions?: React.ReactNode;
  /** Extra detail under the actions, such as a dev-only stack trace */
  children?: React.ReactNode;
  /** Centre in the available height; off for inline boundaries */
  fill?: boolean;
  /** h2 when the panel sits inside a page that already has a title */
  as?: "h1" | "h2";
}): React.JSX.Element {
  return (
    <div
      className={
        fill
          ? "flex min-h-[60vh] w-full items-center px-4 py-12 sm:px-6 lg:px-8"
          : "w-full px-4 py-8 sm:px-6"
      }
    >
      <div className="w-full max-w-lg">
        {code && <p className="mb-3 font-mono text-sm text-ink-muted">{code}</p>}
        <Heading
          className={
            Heading === "h1"
              ? "font-display text-3xl font-normal leading-9 tracking-tight text-foreground"
              : "font-sans text-lg font-medium leading-7 tracking-normal text-foreground"
          }
        >
          {title}
        </Heading>
        <div className="mt-3 text-base leading-7 text-ink-soft">{message}</div>
        {actions && <div className="mt-8 flex flex-wrap gap-2">{actions}</div>}
        {children && <div className="mt-8">{children}</div>}
      </div>
    </div>
  );
}

/** Development-only error detail block. */
export function ErrorDetails({
  error,
  label = "Error details",
}: {
  error: Error & { digest?: string };
  label?: string;
}): React.JSX.Element {
  return (
    <details className="rounded-md border border-border bg-card text-sm">
      <summary className="flex min-h-10 cursor-pointer items-center px-3 text-ink-soft hover:text-foreground">
        {label}
      </summary>
      <div className="space-y-2 border-t border-border p-3">
        <p className="break-all font-mono text-xs text-destructive">{error.message}</p>
        {error.digest && (
          <p className="font-mono text-xs text-ink-muted">Error ID {error.digest}</p>
        )}
        {error.stack && (
          <pre className="max-h-48 overflow-auto font-mono text-xs leading-5 text-ink-muted">
            {error.stack}
          </pre>
        )}
      </div>
    </details>
  );
}
