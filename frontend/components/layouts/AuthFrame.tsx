"use client";

import Link from "next/link";

import { useOptionalTranslation } from "@/contexts/LanguageContext";
import { JuddgesLogo } from "@/lib/styles/components/juddges-logo";
import { cn } from "@/lib/utils";

const FOOT_LINK =
  "inline-flex min-h-8 items-center transition-colors hover:text-foreground pointer-coarse:min-h-11";

/** Product mark and name, linking home. */
export function AuthBrand({ className }: { className?: string }): React.JSX.Element {
  return (
    <Link
      href="/"
      className={cn(
        "inline-flex min-h-8 items-center gap-2 rounded-md text-[15px] font-medium text-foreground transition-opacity hover:opacity-80 active:opacity-70",
        className
      )}
    >
      <JuddgesLogo size="sm" showText={false} />
      JuDDGES
    </Link>
  );
}

/**
 * Shared frame for the auth pages: brand at the top, the form centred in a
 * 384px column, privacy and terms links at the bottom. An optional `aside`
 * fills a raised column on the left from `lg` upwards.
 */
export function AuthFrame({
  children,
  aside,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
}): React.JSX.Element {
  const { t } = useOptionalTranslation();

  return (
    <div className="flex min-h-svh w-full">
      {aside && (
        <aside className="hidden w-[44%] max-w-2xl shrink-0 flex-col border-r border-border bg-muted px-12 py-10 lg:flex">
          {aside}
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col px-6 py-8 sm:px-10 sm:py-10">
        <div className={cn(aside && "lg:hidden")}>
          <AuthBrand />
        </div>
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <nav
          aria-label={t("auth.privacyPolicy") + ", " + t("auth.termsOfService")}
          className="flex flex-wrap items-center justify-center gap-x-6 text-xs text-ink-muted"
        >
          <Link href="/privacy" className={FOOT_LINK}>
            {t("auth.privacyPolicy")}
          </Link>
          <Link href="/terms" className={FOOT_LINK}>
            {t("auth.termsOfService")}
          </Link>
        </nav>
      </div>
    </div>
  );
}

/** Form heading: the page h1 plus one line under it. */
export function AuthHeading({
  title,
  description,
  as: Tag = "h1",
}: {
  title: string;
  description?: React.ReactNode;
  as?: "h1" | "h2";
}): React.JSX.Element {
  return (
    <div className="mb-8 space-y-2">
      <Tag className="font-display text-3xl font-normal leading-tight tracking-tight text-foreground">
        {title}
      </Tag>
      {description && <p className="text-sm leading-6 text-ink-soft">{description}</p>}
    </div>
  );
}

/** Message under a field or above the submit button. */
export function AuthFieldError({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}

/** Text link inside auth copy. */
export const AUTH_LINK =
  "inline-flex min-h-6 items-center font-medium text-primary underline-offset-4 transition-colors hover:underline";
