import { useCallback, useEffect, useState } from "react";

import { useNavigationGuardStore } from "@/lib/store/navigationGuardStore";

interface RouterLike {
  push: (href: string, options?: { scroll?: boolean }) => void;
  replace: (href: string, options?: { scroll?: boolean }) => void;
  back: () => void;
}

interface UseSchemaNavigationInterceptionParams {
  isDirty: boolean;
  router: RouterLike;
  pathname: string;
}

type NavigationOptions = { scroll?: boolean };

interface PendingNavigation {
  /** Target of a link click, for display; null for callback-based navigation. */
  href: string | null;
  proceed: () => void;
}

interface UseSchemaNavigationInterceptionResult {
  showNavigationDialog: boolean;
  setShowNavigationDialog: (open: boolean) => void;
  pendingNavigationUrl: string | null;
  confirmNavigation: () => void;
  cancelNavigation: () => void;
  guardedPush: (href: string, options?: NavigationOptions) => void;
  guardedReplace: (href: string, options?: NavigationOptions) => void;
  guardedBack: () => void;
}

/**
 * Guards navigation away from the schema editor while it has unsaved changes.
 *
 * The shared router is never mutated. Programmatic navigation must go through
 * the returned guardedPush/guardedReplace/guardedBack; programmatic navigation
 * from global chrome goes through the navigation guard store, in which this
 * hook registers a guard while dirty; `<a href>` clicks are caught by a
 * document-level capture listener. Browser-level unloads are handled by
 * `useUnsavedChangesWarning`.
 */
export function useSchemaNavigationInterception({
  isDirty,
  router,
  pathname,
}: UseSchemaNavigationInterceptionParams): UseSchemaNavigationInterceptionResult {
  const [pending, setPending] = useState<PendingNavigation | null>(null);

  const showNavigationDialog = pending !== null;
  const pendingNavigationUrl = pending?.href ?? null;

  const setShowNavigationDialog = useCallback((open: boolean): void => {
    if (!open) {
      setPending(null);
    }
  }, []);

  useEffect(() => {
    if (!isDirty) {
      return;
    }

    const handleLinkClick = (e: MouseEvent): void => {
      const target = e.target as HTMLElement;
      const link = target.closest("a[href]") as HTMLAnchorElement | null;

      if (!link) {
        return;
      }

      const href = link.getAttribute("href");
      if (!href) {
        return;
      }

      if (
        href === pathname ||
        href.startsWith("http") ||
        href.startsWith("mailto: ") ||
        href.startsWith("#")
      ) {
        return;
      }

      if (link.hasAttribute("download")) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      setPending({ href, proceed: () => router.push(href) });
    };

    document.addEventListener("click", handleLinkClick, true);

    return () => {
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [isDirty, pathname, router]);

  useEffect(() => {
    if (!isDirty) {
      return;
    }

    const guard = (proceed: () => void): void => {
      setPending({ href: null, proceed });
    };
    const { register, unregister } = useNavigationGuardStore.getState();
    register(guard);

    return () => {
      unregister(guard);
    };
  }, [isDirty]);

  const guardedPush = useCallback(
    (href: string, options?: NavigationOptions): void => {
      if (isDirty && href !== pathname) {
        setPending({ href, proceed: () => router.push(href, options) });
        return;
      }
      router.push(href, options);
    },
    [isDirty, pathname, router]
  );

  const guardedReplace = useCallback(
    (href: string, options?: NavigationOptions): void => {
      if (isDirty && href !== pathname) {
        setPending({ href, proceed: () => router.replace(href, options) });
        return;
      }
      router.replace(href, options);
    },
    [isDirty, pathname, router]
  );

  const guardedBack = useCallback((): void => {
    if (isDirty) {
      setPending({ href: null, proceed: () => router.back() });
      return;
    }
    router.back();
  }, [isDirty, router]);

  const confirmNavigation = useCallback((): void => {
    if (!pending) {
      return;
    }
    pending.proceed();
    setPending(null);
  }, [pending]);

  const cancelNavigation = useCallback((): void => {
    setPending(null);
  }, []);

  return {
    showNavigationDialog,
    setShowNavigationDialog,
    pendingNavigationUrl,
    confirmNavigation,
    cancelNavigation,
    guardedPush,
    guardedReplace,
    guardedBack,
  };
}
