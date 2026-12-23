import { FileText, FolderOpen, ChevronDown, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  LoadingIndicator,
  EmptyState,
} from "@/lib/styles/components";
import { cn } from "@/lib/utils";
import { CollectionDocument, getDocumentTypeBadge } from "./types";

interface DocumentSelectorProps {
  collectionDocuments: CollectionDocument[];
  isLoadingDocuments: boolean;
  documentsError: string | null;
  isDocumentsExpanded: boolean;
  onToggleExpanded: () => void;
  selectedDocuments: Set<string>;
  onToggleDocument: (documentId: string) => void;
  onSelectAll: () => void;
  onNavigateToCollection: () => void;
}

export function DocumentSelector({
  collectionDocuments,
  isLoadingDocuments,
  documentsError,
  isDocumentsExpanded,
  onToggleExpanded,
  selectedDocuments,
  onToggleDocument,
  onSelectAll,
  onNavigateToCollection,
}: DocumentSelectorProps) {
  const total = collectionDocuments.length;
  const selected = selectedDocuments.size;

  return (
    <div className="overflow-hidden rounded-md border border-border">
      {total > 0 && (
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={isDocumentsExpanded}
          className="flex h-11 w-full items-center justify-between gap-2 px-3 text-left transition-colors duration-150 hover:bg-muted active:bg-muted"
        >
          <span className="text-sm font-medium text-foreground">Judgments</span>
          <span className="flex items-center gap-2 text-sm tabular-nums text-ink-muted">
            {!isLoadingDocuments && !documentsError && `${selected} of ${total}`}
            {isLoadingDocuments ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <ChevronDown
                className={cn("size-4 transition-transform duration-200 ease-out-editorial", isDocumentsExpanded && "rotate-180")}
                aria-hidden
              />
            )}
          </span>
        </button>
      )}

      {(isDocumentsExpanded || total === 0) && (
        <div className={cn("p-3", total > 0 && "border-t border-border")}>
          {isLoadingDocuments ? (
            <LoadingIndicator message="Loading judgments" variant="inline" size="sm" className="py-8" />
          ) : documentsError ? (
            <p className="py-4 text-center text-sm text-destructive">{documentsError}</p>
          ) : total === 0 ? (
            <EmptyState
              title="This collection is empty"
              description="Add judgments to the collection, then come back to extract from them."
              icon={FileText}
              variant="default"
              primaryAction={{
                label: "Open collection",
                onClick: onNavigateToCollection,
                icon: FolderOpen,
              }}
            />
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm text-ink-muted">
                  {selected > 0 ? `${selected} selected` : 'None selected'}
                </span>
                <Button variant="ghost" size="sm" onClick={onSelectAll} className="-mr-2 min-w-24">
                  {selected === total ? 'Clear all' : 'Select all'}
                </Button>
              </div>
              <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                {collectionDocuments.map((doc) => {
                  const displayNumber = doc.docket_number || doc.document_number || doc.document_id;
                  const { label: typeLabel, className: typeClassName } = getDocumentTypeBadge(doc.document_type);

                  return (
                    <li
                      key={doc.id}
                      className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-muted"
                      onClick={() => onToggleDocument(doc.document_id)}
                    >
                      <Checkbox
                        checked={selectedDocuments.has(doc.document_id)}
                        onCheckedChange={() => onToggleDocument(doc.document_id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${displayNumber}`}
                      />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate font-mono text-sm",
                          (!doc.docket_number && !doc.document_number) ? "text-ink-muted" : "text-foreground"
                        )}
                      >
                        {displayNumber}
                      </span>
                      {doc.document_type && (
                        <Badge className={cn("shrink-0 text-xs font-normal", typeClassName)}>
                          {typeLabel}
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
