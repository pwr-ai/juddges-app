"use client";

import { cn } from "@/lib/utils";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "";

export function CompactFooter({ className }: { className?: string }) {
  const { user, loading } = useAuth();
  // /help, /changelog and /dataset-comparison are auth-gated (public-route-policy.ts): a
  // guest clicking them is bounced to /auth/login, so hide them for guests.
  // While auth is still loading they stay visible: the common case is a
  // signed-in user, for whom hiding-then-showing would shift the link row on
  // every page load. A guest only sees them during the loading window.
  const showGatedLinks = loading || Boolean(user);

  return (
    <footer
      role="contentinfo"
      aria-label="Site footer"
      className={cn(
        "w-full flex-shrink-0 border-t border-border",
        className
      )}
    >
      <div className="w-full px-6 py-4 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-ink-muted">
          {/* Left: Copyright & University */}
          <div className="flex items-center gap-2.5">
            <span>© {new Date().getFullYear()} Wrocław University of Science and Technology</span>
            {APP_VERSION && (
              <>
                <span aria-hidden className="hidden sm:inline">·</span>
                <span aria-label="Application version" className="hidden sm:inline tabular-nums">v{APP_VERSION}</span>
              </>
            )}
          </div>

          {/* Right: Navigation Links */}
          <nav aria-label="Footer" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <Link href="/about" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              About
            </Link>
            <Link href="/team" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              Team
            </Link>
            <Link href="/publications" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              Publications
            </Link>
            {showGatedLinks && (
              <Link href="/dataset-comparison" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
                Datasets
              </Link>
            )}
            {showGatedLinks && (
              <Link href="/help" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
                Help
              </Link>
            )}
            {showGatedLinks && (
              <Link href="/changelog" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
                Changelog
              </Link>
            )}
            <Link href="/contact" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              Contact
            </Link>
            <Link href="/status" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              Status
            </Link>
            <span aria-hidden className="hidden h-3 w-px bg-border sm:block" />
            <Link href="/privacy" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              Terms
            </Link>
            <Link href="/legal" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              Legal
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
