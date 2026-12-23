"use client";

/**
 * FlowStepper: "which persona flow am I in, and which step?" (#690).
 *
 * Reads the current pathname against lib/navigation/flows.ts and renders a
 * single hairline row: flow name, "Step n of m", then previous and next step
 * links. Renders nothing on routes outside every flow and for signed-out
 * visitors, so it is safe to mount once in AppLayoutWrapper.
 */
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LanguageContext";
import { findFlowStep, visibleSteps } from "@/lib/navigation/flows";

const STEP_LINK =
  "inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-ink-soft transition-[color,background-color] duration-150 hover:bg-muted hover:text-foreground active:bg-border/70 pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * `useSearchParams` needs a Suspense boundary above it (same pattern as the
 * navbar in AppLayoutWrapper); the inner component does the reading so the
 * outer one can provide the boundary.
 */
export function FlowStepper(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <FlowStepperInner />
    </Suspense>
  );
}

function FlowStepperInner(): React.JSX.Element | null {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { user } = useAuth();
  const { t } = useTranslation();

  if (!user) return null;
  const isAdmin = user.app_metadata?.is_admin === true;
  const hit = findFlowStep(pathname ?? "", isAdmin, search ? `?${search}` : "");
  if (!hit) return null;

  const steps = visibleSteps(hit.flow, isAdmin);
  const prev = hit.index > 1 ? steps[hit.index - 2] : null;
  const next = hit.index < hit.total ? steps[hit.index] : null;

  return (
    <nav
      aria-label={t("navigation.flowLabel")}
      className="flex h-10 shrink-0 items-center gap-3 border-b border-border px-4 text-sm sm:px-6 lg:px-8"
    >
      <span className="font-medium text-foreground">{t(hit.flow.labelKey)}</span>
      <span aria-current="step" className="tabular-nums text-ink-muted">
        {t("navigation.flowStep", { n: hit.index, m: hit.total })}
      </span>
      <span className="-mr-2 ml-auto flex min-w-0 items-center gap-1">
        {prev && (
          <Link href={prev.href} className={STEP_LINK}>
            <ChevronLeft className="size-4 shrink-0 text-ink-muted" aria-hidden />
            <span className="sr-only">{t("common.previous")}: </span>
            <span className="truncate max-sm:sr-only">{t(prev.labelKey)}</span>
          </Link>
        )}
        {next && (
          <Link href={next.href} className={STEP_LINK}>
            <span className="sr-only">{t("common.next")}: </span>
            <span className="truncate">{t(next.labelKey)}</span>
            <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
          </Link>
        )}
      </span>
    </nav>
  );
}
