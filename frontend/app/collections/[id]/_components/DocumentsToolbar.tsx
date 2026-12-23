import { FC } from "react";
import { Search, X, LayoutGrid, Table as TableIcon, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DocumentsToolbarProps {
  loadedDocumentCount: number;
  totalDocumentCount: number;
  allDocumentsLoaded: boolean;
  initialLoadLimit: number;
  viewMode: 'cards' | 'table';
  onViewModeChange: (mode: 'cards' | 'table') => void;
  isLoadingFullTable: boolean;
  fullTableProgress: { loaded: number; total: number } | null;
  isLoadingAll: boolean;
  onLoadAllDocuments: () => void;
  showSearch: boolean;
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  filteredCount: number;
}

/** Header row for the documents section: title, view toggle, load-all, search. */
const DocumentsToolbar: FC<DocumentsToolbarProps> = ({
  loadedDocumentCount,
  totalDocumentCount,
  allDocumentsLoaded,
  initialLoadLimit,
  viewMode,
  onViewModeChange,
  isLoadingFullTable,
  fullTableProgress,
  isLoadingAll,
  onLoadAllDocuments,
  showSearch,
  searchQuery,
  setSearchQuery,
  filteredCount,
}) => {
  const countLabel = allDocumentsLoaded
    ? `${totalDocumentCount} ${totalDocumentCount === 1 ? 'judgment' : 'judgments'}`
    : `${loadedDocumentCount} of ${totalDocumentCount} judgments, newest first`;
  const tabClass = (active: boolean) =>
    cn(
      "inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-sm font-medium transition-[background-color,color,box-shadow] duration-150",
      "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50",
      active ? "bg-card text-foreground shadow-xs" : "text-ink-soft hover:text-foreground"
    );

  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 grow basis-full flex-wrap items-center gap-3 sm:basis-0">
          {showSearch && (
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
              <Input
                type="search"
                placeholder="Search this collection"
                aria-label="Search this collection"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 pr-9"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          )}
          <p className="text-sm tabular-nums text-ink-muted" aria-live="polite">
            {searchQuery ? `${filteredCount} of ${totalDocumentCount} match` : countLabel}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!allDocumentsLoaded && totalDocumentCount > initialLoadLimit && viewMode === 'cards' && (
            <Button
              variant="outline"
              size="sm"
              onClick={onLoadAllDocuments}
              disabled={isLoadingAll}
              className="min-w-40"
            >
              {isLoadingAll && <Loader2 className="animate-spin" aria-hidden />}
              {isLoadingAll ? 'Loading…' : `Load all ${totalDocumentCount}`}
            </Button>
          )}
          <div
            role="tablist"
            aria-label="View mode"
            className="inline-flex h-9 items-center rounded-md bg-muted p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'cards'}
              onClick={() => onViewModeChange('cards')}
              disabled={isLoadingFullTable}
              className={tabClass(viewMode === 'cards')}
            >
              <LayoutGrid className="size-4" aria-hidden />
              Cards
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'table'}
              onClick={() => onViewModeChange('table')}
              disabled={isLoadingFullTable}
              className={tabClass(viewMode === 'table')}
            >
              {isLoadingFullTable ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <TableIcon className="size-4" aria-hidden />
              )}
              Table
            </button>
          </div>
        </div>
      </div>

      {isLoadingFullTable && fullTableProgress && (
        <p className="text-sm tabular-nums text-ink-muted">
          Loading judgments for the table… {fullTableProgress.loaded} of {fullTableProgress.total}
        </p>
      )}
    </div>
  );
};

export default DocumentsToolbar;
