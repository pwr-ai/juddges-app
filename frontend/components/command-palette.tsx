"use client";

/**
 * Command Palette Component
 *
 * Provides quick access to all application features via keyboard shortcut (Cmd/Ctrl+K)
 * Reduces cognitive load by making all features searchable without memorizing navigation
 *
 * Features:
 * - Fuzzy search across all routes and actions
 * - Keyboard navigation (arrow keys, enter, escape)
 * - Search-first navigation shortcuts
 * - Admin-only saved searches entry
 */

import { useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useCommandPalette } from "@/contexts/CommandPaletteContext";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigationGuardStore } from "@/lib/store/navigationGuardStore";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Search,
  FolderOpen,
  FileInput,
  Bookmark,
  FileSearch,
  FileJson,
  BarChart3,
  GitCompareArrows,
} from "lucide-react";

interface CommandItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  href?: string;
  action?: () => void;
  keywords?: string[];
  category: "navigation" | "admin";
}

const navigationItems: CommandItem[] = [
  {
    id: "search",
    label: "Search Polish judgments",
    description: "The full Polish corpus, about 2.7 million judgments",
    icon: <Search className="size-4" />,
    href: "/search?engine=full",
    keywords: ["search", "find", "documents", "query", "polish", "full", "weaviate"],
    category: "navigation",
  },
  {
    id: "search-curated",
    label: "Search both jurisdictions",
    description: "Polish and England & Wales judgments with extracted data",
    icon: <Search className="size-4" />,
    href: "/search?engine=curated",
    keywords: ["search", "compare", "comparative", "english", "uk", "curated", "extractions"],
    category: "navigation",
  },
  {
    id: "collections",
    label: "Collections",
    description: "Your saved sets of judgments",
    icon: <FolderOpen className="size-4" />,
    href: "/collections",
    keywords: ["collections", "folders", "organize", "save"],
    category: "navigation",
  },
  {
    id: "extract",
    label: "Run extraction",
    description: "Apply a schema to a collection",
    icon: <FileInput className="size-4" />,
    href: "/extract",
    keywords: ["apply", "extract", "schema", "data"],
    category: "navigation",
  },
  {
    id: "extractions",
    label: "Extraction jobs",
    description: "Runs and their results",
    icon: <FileSearch className="size-4" />,
    href: "/extractions",
    keywords: ["extractions", "jobs", "results", "history"],
    category: "navigation",
  },
  {
    id: "base-schema",
    label: "Base schema",
    description: "The default extraction schema",
    icon: <FileJson className="size-4" />,
    href: "/schemas/base",
    keywords: ["base schema", "schema", "extraction", "json"],
    category: "navigation",
  },
  {
    id: "dataset-comparison",
    label: "Dataset comparison",
    description: "The UK and Polish datasets side by side",
    icon: <BarChart3 className="size-4" />,
    href: "/dataset-comparison",
    keywords: ["dataset", "comparison", "statistics", "analytics", "charts", "polish", "uk"],
    category: "navigation",
  },
  {
    id: "compare",
    label: "Compare PL / UK",
    description: "One filter run on Polish and UK judgments side by side",
    icon: <GitCompareArrows className="size-4" />,
    href: "/compare",
    keywords: ["compare", "comparison", "pl", "uk", "jurisdiction", "coverage", "porównaj"],
    category: "navigation",
  },
];

const adminItems: CommandItem[] = [
  {
    id: "saved-searches",
    label: "Saved searches",
    description: "Review and manage saved searches",
    icon: <Bookmark className="size-4" />,
    href: "/saved-searches",
    keywords: ["saved searches", "saved", "queries", "admin"],
    category: "admin",
  },
];

const GROUP = "[&_[cmdk-group-heading]]:normal-case! [&_[cmdk-group-heading]]:tracking-normal! [&_[cmdk-group-heading]]:font-medium! [&_[cmdk-group-heading]]:text-ink-muted!";

export function CommandPalette(): React.JSX.Element {
  const { isOpen, open, close, toggle } = useCommandPalette();
  const { user } = useAuth();
  const router = useRouter();
  const requestNavigation = useNavigationGuardStore((state) => state.request);
  const pathname = usePathname();
  const isAdmin = user?.app_metadata?.is_admin === true;


  // Keyboard shortcut to open command palette
  // Works across all browsers and operating systems:
  // - Mac: Cmd+K (metaKey)
  // - Windows/Linux: Ctrl+K (ctrlKey)
  // - Safari: Handles both Cmd and Ctrl properly
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      // Check for 'k' key with either Cmd (Mac) or Ctrl (Windows/Linux)
      // Using lowercase 'k' to handle both cases
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggle();
      }
    };

    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [toggle]);

  const handleSelect = useCallback(
    (item: CommandItem) => {
      close();
      if (item.action) {
        item.action();
      } else if (item.href) {
        const { href } = item;
        requestNavigation(() => router.push(href));
      }
    },
    [router, close, requestNavigation]
  );

  return (
    <CommandDialog open={isOpen} onOpenChange={(isOpenValue) => isOpenValue ? open() : close()}>
      <CommandInput placeholder="Go to a page" />
      <CommandList>
        <CommandEmpty>No matching pages</CommandEmpty>

        <CommandGroup heading="Pages" className={GROUP}>
          {navigationItems.map((item) => (
            <CommandItem
              key={item.id}
              value={`${item.label} ${item.description} ${item.keywords?.join(" ")}`}
              onSelect={() => handleSelect(item)}
            >
              <span className="text-ink-muted">{item.icon}</span>
              <div className="min-w-0 flex-1">
                <div>{item.label}</div>
                {item.description && (
                  <div className="truncate text-xs text-ink-muted">
                    {item.description}
                  </div>
                )}
              </div>
              {item.href === pathname && (
                <div className="shrink-0 text-xs text-ink-muted">
                  Current page
                </div>
              )}
            </CommandItem>
          ))}
        </CommandGroup>

        {isAdmin && (
          <>
            <CommandSeparator />

            <CommandGroup heading="Administration" className={GROUP}>
              {adminItems.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.label} ${item.description} ${item.keywords?.join(" ")}`}
                  onSelect={() => handleSelect(item)}
                >
                  <span className="text-ink-muted">{item.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div>{item.label}</div>
                    {item.description && (
                      <div className="truncate text-xs text-ink-muted">
                        {item.description}
                      </div>
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
