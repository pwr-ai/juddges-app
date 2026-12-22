"use client";

import { cn } from "@/lib/utils";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LanguageContext";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "";

export function CompactFooter({ className }: { className?: string }) {
  const { user, loading } = useAuth();
  const { t } = useTranslation();
  // /help is auth-gated (public-route-policy.ts): a
  // guest clicking it is bounced to /auth/login, so hide it for guests.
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
              {t('navigation.about')}
            </Link>
            <Link href="/team" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              {t('navigation.team')}
            </Link>
            <Link href="/publications" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.publications')}
            </Link>
            <Link href="/blog" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.blog')}
            </Link>
            <Link href="/onboarding" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.gettingStarted')}
            </Link>
            <Link href="/developers" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.developers')}
            </Link>
            {/* Public since B7: the comparison is a section of /use-cases. */}
            <Link href="/use-cases#dataset-comparison" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.datasets')}
            </Link>
            {showGatedLinks && (
              <Link href="/help" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
                {t('navigation.help')}
              </Link>
            )}
            {/* /changelog is public (#578), so it is shown to everyone. */}
            <Link href="/changelog" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.changelog')}
            </Link>
            <Link href="/contact" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              {t('navigation.contact')}
            </Link>
            <Link href="/status" className="hidden min-h-6 items-center transition-colors hover:text-foreground sm:inline-flex">
              {t('navigation.status')}
            </Link>
            <span aria-hidden className="hidden h-3 w-px bg-border sm:block" />
            <Link href="/privacy" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              {t('navigation.privacy')}
            </Link>
            <Link href="/terms" className="inline-flex min-h-6 items-center transition-colors hover:text-foreground">
              {t('navigation.terms')}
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
