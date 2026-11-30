import { useCallback, useEffect, useState } from "react";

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

type PendingNavigation =
  | { kind: "push" | "replace"; href: string; options?: NavigationOptions }
  | { kind: "back" };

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
 * the returned guardedPush/guardedReplace/guardedBack; `<a href>` clicks are
 * caught by a document-level capture listener, and browser-level unloads by
 * `beforeunload`.
 */
export function useSchemaNavigationInterception({
  isDirty,
  router,
  pathname,
}: UseSchemaNavigationInterceptionParams): UseSchemaNavigationInterceptionResult {
  const [pending, setPending] = useState<PendingNavigation | null>(null);

  const showNavigationDialog = pending !== null;
  const pendingNavigationUrl =
    pending && pending.kind !== "back" ? pending.href : null;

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
      setPending({ kind: "push", href });
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("click", handleLinkClick, true);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("click", handleLinkClick, true);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty, pathname]);

  const guardedPush = useCallback(
    (href: string, options?: NavigationOptions): void => {
      if (isDirty && href !== pathname) {
        setPending({ kind: "push", href, options });
        return;
      }
      router.push(href, options);
    },
    [isDirty, pathname, router]
  );

  const guardedReplace = useCallback(
    (href: string, options?: NavigationOptions): void => {
      if (isDirty && href !== pathname) {
        setPending({ kind: "replace", href, options });
        return;
      }
      router.replace(href, options);
    },
    [isDirty, pathname, router]
  );

  const guardedBack = useCallback((): void => {
    if (isDirty) {
      setPending({ kind: "back" });
      return;
    }
    router.back();
  }, [isDirty, router]);

  const confirmNavigation = useCallback((): void => {
    if (!pending) {
      return;
    }
    if (pending.kind === "back") {
      router.back();
    } else if (pending.kind === "replace") {
      router.replace(pending.href, pending.options);
    } else if (pending.options) {
      router.push(pending.href, pending.options);
    } else {
      router.push(pending.href);
    }
    setPending(null);
  }, [pending, router]);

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
