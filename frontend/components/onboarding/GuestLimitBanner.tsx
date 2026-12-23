"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  type GuestAllowance,
  isGuestLimitReached,
  shouldPromptSignUp,
} from "@/lib/guest/session";

const SIGN_UP_HREF = "/auth/sign-up";

interface GuestLimitBannerProps {
  /** Allowance reported by the last search; nullish when signed in. */
  allowance: GuestAllowance | null | undefined;
}

/**
 * Sign-up prompt for a signed-out visitor (issue #510).
 *
 * Stays out of the way until the allowance is nearly spent, then hardens into a
 * wall once it is. The counts come from the backend on every search, so this
 * component holds no state of its own.
 */
export function GuestLimitBanner({
  allowance,
}: GuestLimitBannerProps): React.JSX.Element | null {
  const limitReached = isGuestLimitReached(allowance);
  if (!limitReached && !shouldPromptSignUp(allowance)) return null;

  const remaining = allowance?.remaining ?? 0;

  return (
    <aside
      role="status"
      aria-live="polite"
      className="mb-6 flex flex-col gap-4 rounded-lg border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium text-foreground">
          {limitReached ? "Free searches used" : "Guest access"}
        </p>
        <p className="text-sm leading-6 text-foreground">
          {limitReached ? (
            <>
              You have used all of your free searches. Create a free account to
              keep searching.
            </>
          ) : (
            <>
              <span className="font-medium tabular-nums">
                {remaining} {remaining === 1 ? "search" : "searches"}
              </span>{" "}
              left as a guest.
            </>
          )}
        </p>
        <p className="text-sm text-ink-soft">
          An account adds unlimited search, saved collections and extraction.
        </p>
      </div>
      <Button
        asChild
        variant={limitReached ? "default" : "outline"}
        className="shrink-0 self-start sm:self-auto"
      >
        <Link href={SIGN_UP_HREF}>Create free account</Link>
      </Button>
    </aside>
  );
}
