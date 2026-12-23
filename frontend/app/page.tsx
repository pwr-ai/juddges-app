"use client";

import { buildSearchHref } from "@/lib/searchHref";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LanguageContext";
import {
  useDashboardResearchActivity,
  useDashboardStats,
} from "@/lib/api/dashboard";
import { formatLastUpdated } from "@/lib/date-utils";
import { Check, Copy, Database, FileJson, FolderOpen, Network, Search, X } from "lucide-react";
import { PageContainer } from "@/lib/styles/components";
import { formatStatNumber } from "@/lib/format-stats";
import { LandingPage } from "@/components/landing/LandingPage";
import { SearchModeCards } from "@/components/landing/SearchModeCards";
import { EditorialButton } from "@/components/editorial";
import { cn } from "@/lib/utils";
import React from "react";

const BIBTEX = `@software{juddges_app_2026,
  title   = {Juddges App},
  author  = {Augustyniak, Łukasz and Binkowski, Jakub and Sawczyn, Albert and Tagowski, Kamil and Bernaczyk, Michał and Kamiński, Krzysztof and Kajdanowicz, Tomasz},
  year    = {2026},
  version = {0.1.0},
  doi     = {10.5281/zenodo.19911856},
  url     = {https://github.com/pwr-ai/juddges-app},
  license = {Apache-2.0}
}`;

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

const rowLinkClass = cn(
  "group -mx-2 flex min-h-12 items-center justify-between gap-4 rounded-md px-2 py-2.5 transition-colors hover:bg-muted active:bg-muted",
  focusRing,
);

function Card({
  title,
  action,
  className,
  children,
  labelledBy,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  labelledBy?: string;
}): React.JSX.Element {
  return (
    <section
      aria-labelledby={labelledBy}
      className={cn("flex flex-col gap-4 rounded-lg border border-border bg-card p-5 sm:p-6", className)}
    >
      {(title || action) && (
        <div className="flex min-h-8 items-center justify-between gap-4">
          {title && (
            <h3 id={labelledBy} className="text-base font-medium leading-6 text-foreground">
              {title}
            </h3>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function ViewAllAction({ href, label }: { href: string; label: string }): React.JSX.Element {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm text-ink-soft transition-colors hover:bg-muted hover:text-foreground active:bg-muted",
        focusRing,
      )}
    >
      {label}
      <span aria-hidden>→</span>
    </Link>
  );
}

const ONBOARDING_KEY = "onboarding-dismissed";
const onboardingListeners = new Set<() => void>();
// Set on dismiss so the banner still hides when localStorage rejects the write.
let dismissedThisSession = false;

function subscribeOnboarding(onChange: () => void): () => void {
  onboardingListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    onboardingListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getOnboardingVisible(): boolean {
  if (dismissedThisSession) return false;
  try {
    return window.localStorage.getItem(ONBOARDING_KEY) !== "true";
  } catch {
    // Ignore — storage may be unavailable.
    return false;
  }
}

// Server render and hydration render hidden; the client then reads storage.
function getOnboardingServerVisible(): boolean {
  return false;
}

function OnboardingBanner(): React.JSX.Element | null {
  const visible = React.useSyncExternalStore(
    subscribeOnboarding,
    getOnboardingVisible,
    getOnboardingServerVisible,
  );

  const dismiss = React.useCallback(() => {
    try {
      window.localStorage.setItem(ONBOARDING_KEY, "true");
    } catch {
      // Ignore.
    }
    dismissedThisSession = true;
    onboardingListeners.forEach((listener) => listener());
  }, []);

  if (!visible) return null;

  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-card py-2 pl-4 pr-2">
      <p className="min-w-0 text-sm text-ink-soft">
        <span className="font-medium text-foreground">New here?</span> Take the
        30-minute tour for legal researchers.
      </p>
      <div className="flex shrink-0 items-center gap-1">
        <Link
          href="/onboarding"
          className={cn(
            "inline-flex h-8 items-center rounded-md px-3 text-sm font-medium text-primary transition-colors hover:bg-selection active:bg-selection",
            focusRing,
          )}
        >
          Start tour
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss onboarding banner"
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-md text-ink-muted transition-[color,background-color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.96]",
            focusRing,
          )}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function CitationCopyAction(): React.JSX.Element {
  const [state, setState] = React.useState<"idle" | "copied" | "failed">("idle");
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = React.useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    try {
      await navigator.clipboard.writeText(BIBTEX);
      setState("copied");
    } catch {
      setState("failed");
    }
    timerRef.current = setTimeout(() => setState("idle"), 2000);
  }, []);

  const label =
    state === "copied"
      ? "Citation copied"
      : state === "failed"
        ? "Copy failed"
        : "Copy JUDDGES citation";

  return (
    <li>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={label}
        className={cn(rowLinkClass, "w-[calc(100%+1rem)] text-left")}
      >
        <span className="flex items-center gap-3 text-sm font-medium text-foreground">
          {state === "copied" ? (
            <Check className="size-4 text-ink-muted" aria-hidden />
          ) : (
            <Copy className="size-4 text-ink-muted" aria-hidden />
          )}
          <span aria-live="polite">{label}</span>
        </span>
        <span className="text-[13px] text-ink-muted">BibTeX</span>
      </button>
    </li>
  );
}

function ResourceLink({
  href,
  icon: Icon,
  children,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <li>
      <Link href={href} className={rowLinkClass}>
        <span className="flex items-center gap-3 text-sm font-medium text-foreground">
          <Icon className="size-4 text-ink-muted" aria-hidden />
          {children}
        </span>
        <span aria-hidden className="text-ink-muted transition-colors group-hover:text-foreground">→</span>
      </Link>
    </li>
  );
}

function ActivityEmpty({ title, text }: { title: string; text: string }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1 rounded-md bg-muted px-4 py-3">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="text-sm text-ink-soft">{text}</p>
    </div>
  );
}

function RowSkeleton(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5 py-2.5" aria-hidden>
      <div className="h-5 w-3/5 animate-pulse rounded-sm bg-muted" />
      <div className="h-4 w-2/5 animate-pulse rounded-sm bg-muted" />
    </div>
  );
}

export default function HomePage(): React.JSX.Element {
  const { user, loading: authLoading } = useAuth();
  const { t, locale } = useTranslation();

  // Use React Query hooks for data fetching with automatic caching
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    error: statsErrorDetails,
  } = useDashboardStats();


  const {
    data: researchActivity,
    isLoading: activityLoading,
    isError: activityError,
  } = useDashboardResearchActivity(authLoading ? undefined : user?.id);

  // For unauthenticated users, show the premium landing page
  if (!authLoading && !user) {
    // Map DashboardStats to LandingStats interface
    const landingStats = stats
      ? {
          total_documents: stats.total_judgments,
          judgments: stats.total_judgments,
          judgments_pl: stats.jurisdictions?.PL ?? 0,
          judgments_uk: stats.jurisdictions?.UK ?? 0,
          last_updated: stats.computed_at,
        }
      : null;

    return (
      <LandingPage
        stats={landingStats}
        statsLoading={statsLoading}
        statsError={statsError}
      />
    );
  }

  // -- Derived figures for the featured stats card ---------------------------
  const totalJudgments = stats?.total_judgments ?? 0;
  const plCount = stats?.jurisdictions?.PL ?? 0;
  const ukCount = stats?.jurisdictions?.UK ?? 0;
  const jurisdictionCount = [plCount, ukCount].filter((n) => n > 0).length;
  const lastUpdated = stats ? formatLastUpdated(stats.computed_at) : null;
  const dateLocale = locale === "pl" ? "pl-PL" : "en-GB";
  const formatActivityDate = (value: string): string => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(dateLocale, {
      day: "numeric",
      month: "short",
    }).format(date);
  };

  return (
    <PageContainer width="standard" className="py-8">
      <div className="flex flex-col gap-6">
        <OnboardingBanner />

        <section className="flex flex-col gap-5 rounded-lg border border-border bg-card p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
          <div className="flex max-w-2xl flex-col gap-2">
            <p className="text-[13px] font-medium leading-5 text-ink-soft">Research workspace</p>
            <h2 className="text-2xl font-medium leading-8 text-foreground sm:text-[28px] sm:leading-9">
              Move from a legal question to structured, reviewable evidence
            </h2>
            <p className="text-[15px] leading-6 text-ink-soft">
              Search the full Polish corpus, or compare Polish and English
              judgments in the curated set. Organise the relevant decisions, then
              extract comparable facts with a shared coding schema.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <EditorialButton href="/search?engine=full" size="md" arrow>
              Search judgments
            </EditorialButton>
            <EditorialButton href="/collections" variant="secondary" size="md">
              Open collections
            </EditorialButton>
          </div>
        </section>

        <SearchModeCards compact curatedCount={totalJudgments || null} />

        <Card title="Plan, search, then analyze" labelledBy="workflow-heading">
          <ol className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border">
            {[
              {
                step: "Step 1 · Plan",
                title: "Build an evidence set",
                text: "Create a research collection for the question, jurisdiction and judgments you need to compare.",
                links: [{ href: "/collections", label: "Open collections", icon: FolderOpen }],
              },
              {
                step: "Step 2 · Search",
                title: "Find and review judgments",
                text: "Combine semantic and full-text search, refine the result set and save the decisions you rely on.",
                links: [{ href: "/search", label: "Search judgments", icon: Search }],
              },
              {
                step: "Step 3 · Analyze",
                title: "Extract comparable facts",
                text: "Choose a coding schema, run extraction on the collection and inspect the structured results.",
                links: [
                  { href: "/schemas", label: "Choose schema" },
                  { href: "/extract", label: "Run extraction" },
                ],
              },
            ].map((item, index) => (
              <li
                key={item.step}
                className={cn(
                  "flex flex-col gap-2",
                  index > 0 && "border-t border-border pt-6 md:border-t-0 md:pt-0",
                  index === 0 ? "md:pr-6" : index === 1 ? "md:px-6" : "md:pl-6",
                )}
              >
                <p className="text-[13px] tabular-nums text-ink-muted">{item.step}</p>
                <h4 className="text-[15px] font-medium text-foreground">{item.title}</h4>
                <p className="flex-1 text-sm leading-5 text-ink-soft">{item.text}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.links.map((link) => {
                    const Icon = "icon" in link ? link.icon : null;
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        className={cn(
                          "inline-flex h-8 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-[background-color,border-color,transform] duration-150 hover:border-input hover:bg-muted active:scale-[0.98]",
                          focusRing,
                        )}
                      >
                        {Icon && <Icon className="size-4 text-ink-muted" aria-hidden />}
                        {link.label}
                      </Link>
                    );
                  })}
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card title="Continue your research" labelledBy="continue-heading">
          <div className="grid gap-6 md:grid-cols-2 md:gap-0 md:divide-x md:divide-border">
            <section className="flex flex-col gap-2 md:pr-6" aria-labelledby="recent-searches-heading">
              <div className="flex min-h-8 items-center justify-between gap-4">
                <h4 id="recent-searches-heading" className="text-sm font-medium text-ink-soft">
                  Recent searches
                </h4>
                <ViewAllAction href="/history" label="View history" />
              </div>
              {activityLoading ? (
                <div className="flex flex-col divide-y divide-border">
                  <RowSkeleton />
                  <RowSkeleton />
                  <RowSkeleton />
                </div>
              ) : activityError || researchActivity?.searchesUnavailable ? (
                <ActivityEmpty
                  title="Search history is temporarily unavailable"
                  text="You can still start a new search."
                />
              ) : researchActivity?.recentSearches.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {researchActivity.recentSearches.map((search, index) => (
                    <li key={`${search.created_at}-${index}`}>
                      <Link href={buildSearchHref({ q: search.query })} className={rowLinkClass}>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm font-medium text-foreground">{search.query}</span>
                          <span className="text-[13px] tabular-nums text-ink-muted">
                            {search.hit_count == null
                              ? "Previous query"
                              : `${formatStatNumber(search.hit_count)} results`}
                            <span aria-hidden className="mx-1.5">·</span>
                            {formatActivityDate(search.created_at)}
                          </span>
                        </span>
                        <span aria-hidden className="text-ink-muted transition-colors group-hover:text-foreground">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <ActivityEmpty
                  title="No searches yet"
                  text="Start with a legal question. Your recent queries will appear here."
                />
              )}
            </section>

            <section
              className="flex flex-col gap-2 border-t border-border pt-6 md:border-t-0 md:pl-6 md:pt-0"
              aria-labelledby="recent-collections-heading"
            >
              <div className="flex min-h-8 items-center justify-between gap-4">
                <h4 id="recent-collections-heading" className="text-sm font-medium text-ink-soft">
                  Latest collections
                  {researchActivity && !researchActivity.collectionsUnavailable && (
                    <span className="ml-2 font-normal tabular-nums text-ink-muted">
                      {formatStatNumber(researchActivity.collectionCount)} collections,{" "}
                      {formatStatNumber(researchActivity.documentCount)} judgments
                    </span>
                  )}
                </h4>
                <ViewAllAction href="/collections" label="View all" />
              </div>
              {activityLoading ? (
                <div className="flex flex-col divide-y divide-border">
                  <RowSkeleton />
                  <RowSkeleton />
                  <RowSkeleton />
                </div>
              ) : activityError || researchActivity?.collectionsUnavailable ? (
                <ActivityEmpty
                  title="Collections are temporarily unavailable"
                  text="Try opening the library directly."
                />
              ) : researchActivity?.recentCollections.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {researchActivity.recentCollections.map((collection) => (
                    <li key={collection.id}>
                      <Link href={`/collections/${collection.id}`} className={rowLinkClass}>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm font-medium text-foreground">{collection.name}</span>
                          <span className="text-[13px] tabular-nums text-ink-muted">
                            {formatStatNumber(collection.documentCount)} judgments
                            <span aria-hidden className="mx-1.5">·</span>
                            Updated {formatActivityDate(collection.updatedAt)}
                          </span>
                        </span>
                        <span aria-hidden className="text-ink-muted transition-colors group-hover:text-foreground">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <ActivityEmpty
                  title="No collections yet"
                  text="Create one to keep relevant judgments together for analysis."
                />
              )}
            </section>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card
            title={
              <>
                <span className="block text-[13px] font-medium leading-5 text-ink-soft">
                  {t("dashboard.databaseOverview")}
                </span>
                Corpus coverage
              </>
            }
            labelledBy="coverage-heading"
            action={<ViewAllAction href="/search/extractions?view=stats" label={t("dashboard.viewAll")} />}
            className="lg:col-span-7"
          >
            {statsLoading ? (
              <div className="grid grid-cols-3 gap-6" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex flex-col gap-1">
                    <div className="h-8 w-20 animate-pulse rounded-sm bg-muted" />
                    <div className="h-5 w-16 animate-pulse rounded-sm bg-muted" />
                  </div>
                ))}
              </div>
            ) : statsError ? (
              <div role="alert" className="flex flex-col gap-1 rounded-md border border-destructive/30 px-4 py-3">
                <p className="text-sm font-medium text-destructive">{t("dashboard.failedToLoadStats")}</p>
                <p className="text-sm text-ink-soft">
                  {statsErrorDetails instanceof Error
                    ? statsErrorDetails.message
                    : "Unknown error"}
                </p>
              </div>
            ) : stats ? (
              <div className="flex flex-1 flex-col gap-4">
                <dl className="grid grid-cols-3 gap-6">
                  {[
                    { label: t("dashboard.judgments"), value: totalJudgments },
                    { label: "Poland", value: plCount },
                    { label: "United Kingdom", value: ukCount },
                  ].map((item) => (
                    <div key={item.label} className="flex flex-col gap-1">
                      <dd className="text-[28px] font-medium leading-8 tabular-nums text-foreground">
                        {formatStatNumber(item.value)}
                      </dd>
                      <dt className="order-last text-sm text-ink-soft">{item.label}</dt>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-col gap-1 border-t border-border pt-3 text-[13px] text-ink-muted sm:flex-row sm:items-center sm:justify-between">
                  <span className="tabular-nums">{jurisdictionCount} jurisdictions indexed</span>
                  {lastUpdated && (
                    <span>
                      Last updated <span className="text-foreground">{lastUpdated.value}</span>{" "}
                      {lastUpdated.label}
                    </span>
                  )}
                </div>
              </div>
            ) : null}
          </Card>

          <Card title="Reference material" labelledBy="resources-heading" className="lg:col-span-5">
            <nav aria-label="Research resources">
              <ul className="flex flex-col divide-y divide-border">
                <ResourceLink href="/schemas/base" icon={FileJson}>Base coding schema</ResourceLink>
                <ResourceLink href="/search/extractions" icon={Database}>Search extracted data</ResourceLink>
                <ResourceLink href="/ecosystem" icon={Network}>Datasets and project ecosystem</ResourceLink>
                <CitationCopyAction />
              </ul>
            </nav>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
