"use client";

/**
 * App sidebar.
 *
 * Signed-in groups are the four persona flows from lib/navigation/flows.ts
 * (#690); guests get search plus the account links.
 */

import {
  Search,
  Layers,
  LogIn,
  UserPlus,
  LayoutDashboard,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCommandPaletteSafe } from "@/contexts/CommandPaletteContext";
import { useTranslation } from "@/contexts/LanguageContext";
import { LanguageSwitcherMinimal } from "@/components/language-switcher";
import { FLOWS, isStepActive, visibleSteps } from "@/lib/navigation/flows";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";
import { JuddgesLogo } from "@/lib/styles/components/juddges-logo";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/lib/styles/components/tooltip";

/*
 * Row styling for this sidebar. The shared SidebarMenuButton still carries the
 * old editorial look (44px rows, 20px icons, bold-on-hover, oxblood active
 * state), so the registry values are applied here on top of it.
 */
const ROW = cn(
  "h-8 gap-2 px-2 py-0 text-sm font-normal text-ink-soft border-transparent",
  "pointer-coarse:h-11",
  "[&>svg]:size-4 [&>svg]:stroke-[1.5] [&>svg]:text-ink-muted",
  "hover:bg-muted hover:text-foreground hover:font-normal hover:border-transparent hover:[&>svg]:text-ink-soft",
  "active:bg-border/70",
  "data-[active=true]:bg-selection data-[active=true]:text-foreground data-[active=true]:font-medium",
  "data-[active=true]:border-transparent data-[active=true]:[&>svg]:text-foreground data-[active=true]:[&>svg]:stroke-[1.5]",
  "focus-visible:ring-offset-0",
);
const ITEM = "mx-0 my-0";
const GROUP = "p-0";
const LABEL = cn(
  "h-8 px-2 text-xs font-medium normal-case tracking-normal text-ink-muted",
);

// Shows a tooltip only when the sidebar is collapsed to icons.
function ConditionalTooltip({
  children,
  content,
  isIconMode,
}: {
  children: React.ReactNode;
  content: string;
  isIconMode: boolean;
}): React.JSX.Element {
  if (isIconMode) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side="right">
          <p>{content}</p>
        </TooltipContent>
      </Tooltip>
    );
  }
  return <>{children}</>;
}

function SidebarBrand({ label }: { label: string }): React.JSX.Element {
  return (
    <SidebarHeader className="h-16 min-h-16 flex-row items-center border-b border-border px-4 py-0">
      <Link
        href="/"
        aria-label={label}
        className="flex min-h-8 items-center gap-2 rounded-md transition-opacity hover:opacity-80 active:opacity-70 group-data-[collapsible=icon]:mx-auto"
      >
        <JuddgesLogo size="sm" showText={false} />
        <span className="text-[15px] font-medium text-foreground group-data-[collapsible=icon]:hidden">
          JuDDGES
        </span>
      </Link>
    </SidebarHeader>
  );
}

function QuickSearchButton({
  label,
  onOpen,
}: {
  label: string;
  onOpen: () => void;
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-keyshortcuts="Meta+K Control+K"
      className={cn(
        "flex h-8 w-full shrink-0 items-center gap-2 rounded-md border border-border bg-card px-2 text-sm text-ink-muted",
        "pointer-coarse:h-11",
        "transition-[color,border-color,transform] duration-150",
        "hover:border-input hover:text-ink-soft active:scale-[0.98]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
      )}
    >
      <Search className="size-4" aria-hidden />
      <span className="flex-1 text-left">{label}</span>
      <kbd className="pointer-events-none rounded-sm pointer-coarse:hidden border border-border px-1 font-mono text-[11px] leading-4 text-ink-muted">
        ⌘K
      </kbd>
    </button>
  );
}

type FlowGroupsProps = {
  search: string;
  isAdmin: boolean;
  isIconMode: boolean;
  pathname: string;
  t: (key: TranslationKey) => string;
};

// Rendered both as the Suspense fallback (search="") and with the live query,
// so the sidebar never blanks while useSearchParams resolves.
function FlowGroups({ search, isAdmin, isIconMode, pathname, t }: FlowGroupsProps): React.JSX.Element {
  return (
    <>
      {FLOWS.map((flow) => {
        const steps = visibleSteps(flow, isAdmin);
        if (steps.length === 0) return null;
        return (
          <SidebarGroup key={flow.id} className={GROUP}>
            <SidebarGroupLabel className={LABEL}>{t(flow.labelKey)}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {steps.map((step) => {
                  const Icon = step.icon;
                  const label = t(step.labelKey);
                  return (
                    <SidebarMenuItem key={step.href} className={ITEM}>
                      <ConditionalTooltip content={label} isIconMode={isIconMode}>
                        <SidebarMenuButton asChild isActive={isStepActive(step, pathname, search)} className={ROW}>
                          <Link href={step.href}>
                            <Icon />
                            <span>{label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </ConditionalTooltip>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        );
      })}
    </>
  );
}

function SearchAwareFlowGroups(props: Omit<FlowGroupsProps, "search">): React.JSX.Element {
  const params = useSearchParams()?.toString() ?? "";
  return <FlowGroups {...props} search={params ? `?${params}` : ""} />;
}

export function AppSidebar(): React.JSX.Element {
  // Always call hooks in the same order (Rules of Hooks)
  const { user, loading: authLoading } = useAuth();
  const pathname = usePathname();
  const { open: openCommandPalette } = useCommandPaletteSafe();
  const { t } = useTranslation();
  const isAdmin = user?.app_metadata?.is_admin === true;

  // useSidebar throws outside a SidebarProvider, so fall back to the defaults.
  let sidebarState: "expanded" | "collapsed" = "expanded";
  let iconMode = false;
  try {
    const sidebar = useSidebar();
    sidebarState = sidebar.state;
    iconMode = sidebar.iconMode;
  } catch {
    // Sidebar context not available (e.g., outside SidebarProvider), use default
  }

  const isIconMode = iconMode && sidebarState === "collapsed";

  // Placeholder at the final size of the signed-in sidebar, so nothing moves when auth resolves.
  if (authLoading) {
    return (
      <TooltipProvider delayDuration={300}>
        <Sidebar>
          <SidebarHeader className="h-16 min-h-16 flex-row items-center border-b border-border px-4 py-0">
            <div className="flex items-center gap-2">
              <div className="size-6 rounded-md bg-muted" />
              <div className="h-4 w-20 rounded-sm bg-muted" />
            </div>
          </SidebarHeader>
          <SidebarContent className="gap-6 px-3 py-3">
            <div className="h-8 rounded-md bg-muted" />
            {[0, 1].map((group) => (
              <div key={group} className="flex flex-col gap-0.5">
                <div className="h-8" />
                {[0, 1, 2].map((row) => (
                  <div key={row} className="h-8 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
                ))}
              </div>
            ))}
          </SidebarContent>
        </Sidebar>
      </TooltipProvider>
    );
  }

  // Show public sidebar for unauthenticated users
  if (!user) {
    return (
      <TooltipProvider delayDuration={300}>
        <Sidebar collapsible="offcanvas" role="navigation" aria-label={t('navigation.mainLabel')}>
          <SidebarBrand label={t('navigation.homeLinkLabel')} />
          <SidebarContent className="gap-6 px-3 py-3">
            <SidebarGroup className={GROUP}>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  <SidebarMenuItem className={ITEM}>
                    <SidebarMenuButton asChild isActive={pathname === "/search"} className={ROW}>
                      {/* prefetch={false}: anonymous prefetch caches the middleware 307 to
                          /auth/login under /search, which then bounces freshly-authed
                          users on their first click after login. */}
                      <Link href="/search" prefetch={false}>
                        <Search />
                        <span>{t('navigation.searchJudgments')}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup className={GROUP}>
              <SidebarGroupLabel className={LABEL}>{t('navigation.account')}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  <SidebarMenuItem className={ITEM}>
                    <SidebarMenuButton asChild isActive={pathname === "/auth/login"} className={ROW}>
                      <Link href="/auth/login">
                        <LogIn />
                        <span>{t('navigation.signIn')}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>

                  <SidebarMenuItem className={ITEM}>
                    <SidebarMenuButton asChild isActive={pathname === "/auth/sign-up"} className={ROW}>
                      <Link href="/auth/sign-up">
                        <UserPlus />
                        <span>{t('navigation.signUp')}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="border-t border-border px-3 py-2">
            <LanguageSwitcherMinimal />
          </SidebarFooter>
        </Sidebar>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      <Sidebar collapsible="offcanvas" role="navigation" aria-label={t('navigation.mainLabel')}>
        <SidebarBrand label={t('navigation.homeLinkLabel')} />
        <SidebarContent className="gap-6 px-3 py-3">
          {!isIconMode && (
            <QuickSearchButton label={t('navigation.quickSearch')} onOpen={openCommandPalette} />
          )}

          {/* Dashboard: overview entry point, above the workflow groups */}
          <SidebarGroup className={GROUP}>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                <SidebarMenuItem className={ITEM}>
                  <ConditionalTooltip content={t('navigation.dashboard')} isIconMode={isIconMode}>
                    <SidebarMenuButton asChild isActive={pathname === "/"} className={ROW}>
                      <Link href="/">
                        <LayoutDashboard />
                        <span>{t('navigation.dashboard')}</span>
                      </Link>
                    </SidebarMenuButton>
                  </ConditionalTooltip>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {/* Persona flows: groups and items come from lib/navigation/flows.ts (#690) */}
          <Suspense fallback={<FlowGroups search="" isAdmin={isAdmin} isIconMode={isIconMode} pathname={pathname} t={t} />}>
            <SearchAwareFlowGroups isAdmin={isAdmin} isIconMode={isIconMode} pathname={pathname} t={t} />
          </Suspense>

          {/* Administration: only rendered for admins; AdminGuard enforces the same
              app_metadata.is_admin check server-side on every /admin page. The
              admin-gated research tools (#607) live in the Case flow as
              adminOnly steps of lib/navigation/flows.ts. */}
          {isAdmin && (
            <SidebarGroup className={GROUP}>
              <SidebarGroupLabel className={LABEL}>{t('navigation.administration')}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  <SidebarMenuItem className={ITEM}>
                    <ConditionalTooltip content={t('navigation.topicModeling')} isIconMode={isIconMode}>
                      <SidebarMenuButton asChild isActive={pathname === "/topic-modeling"} className={ROW}>
                        <Link href="/topic-modeling">
                          <Layers />
                          <span>{t('navigation.topicModeling')}</span>
                        </Link>
                      </SidebarMenuButton>
                    </ConditionalTooltip>
                  </SidebarMenuItem>

                  <SidebarMenuItem className={ITEM}>
                    <ConditionalTooltip content={t('navigation.adminPanel')} isIconMode={isIconMode}>
                      <SidebarMenuButton asChild isActive={pathname === "/admin" || pathname.startsWith("/admin/")} className={ROW}>
                        <Link href="/admin">
                          <ShieldCheck />
                          <span>{t('navigation.adminPanel')}</span>
                        </Link>
                      </SidebarMenuButton>
                    </ConditionalTooltip>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </SidebarContent>

        <SidebarFooter className="border-t border-border px-3 py-2">
          <LanguageSwitcherMinimal />
        </SidebarFooter>
      </Sidebar>
    </TooltipProvider>
  );
}
