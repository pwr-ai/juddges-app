import { create } from "zustand";

/** Receives the navigation to run once the user has confirmed leaving. */
export type NavigationGuard = (proceed: () => void) => void;

interface NavigationGuardState {
  /** The active guard, or null when navigating away is always safe. */
  guard: NavigationGuard | null;
  register: (guard: NavigationGuard) => void;
  /** Removes `guard` only if it is still the active one. */
  unregister: (guard: NavigationGuard) => void;
  /**
   * Runs `fn` right away when no guard is registered; otherwise hands it to the
   * guard, which decides whether (and when) to run it.
   */
  request: (fn: () => void) => void;
}

/**
 * Lets a page with unsaved work veto programmatic navigation issued from global
 * chrome (navbar, command palette, user menu) without patching the shared
 * Next router.
 */
export const useNavigationGuardStore = create<NavigationGuardState>(
  (set, get) => ({
    guard: null,
    register: (guard) => set({ guard }),
    unregister: (guard) => {
      if (get().guard === guard) {
        set({ guard: null });
      }
    },
    request: (fn) => {
      const { guard } = get();
      if (guard) {
        guard(fn);
      } else {
        fn();
      }
    },
  })
);
