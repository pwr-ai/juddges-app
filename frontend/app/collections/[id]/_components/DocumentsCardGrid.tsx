import { FC } from "react";
import { Search, X, AlertTriangle, Trash2 } from "lucide-react";
import { SearchDocument } from "@/types/search";
import Link from "next/link";
import { EmptyState } from "@/lib/styles/components";
import { cleanDocumentIdForUrl } from "@/lib/document-utils";
import { EditorialPagination } from "@/components/editorial";
import { Skeleton } from "@/components/ui/skeleton";

interface DocumentsCardGridProps {
  collectionDocumentIds: (string | number)[];
  documents: Map<string, SearchDocument>;
  loadingDocuments: Set<string>;
  paginatedDocumentIds: string[];
  onRemoveDocument: (documentId: string) => void;
  searchQuery: string;
  filteredDocumentIds: string[];
  setSearchQuery: (value: string) => void;
  totalPages: number;
  currentPage: number;
  setCurrentPage: (updater: (page: number) => number) => void;
  setCurrentPageValue: (page: number) => void;
  itemsPerPage: number;
}

function formatIssued(document: SearchDocument): string | null {
  if (!document.date_issued) return null;
  const date = new Date(document.date_issued);
  if (Number.isNaN(date.getTime())) return document.date_issued;
  return date.toLocaleDateString(document.language === "pl" ? "pl-PL" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** One judgment in the collection: case number first, then court, date and summary. */
function CollectionJudgmentCard({
  document,
  onRemove,
}: {
  document: SearchDocument;
  onRemove: (documentId: string) => void;
}): React.JSX.Element {
  const caseNumber = document.document_number?.trim() || null;
  const title = document.title?.trim() || null;
  const court = document.court_name || document.issuing_body?.name || null;
  const meta = [court, formatIssued(document)].filter(Boolean).join(" · ");
  const rawSummary = document.summary || document.thesis || null;
  // Some sources repeat the title as the summary; show it once.
  const summary =
    rawSummary && title && rawSummary.slice(0, 80) === title.slice(0, 80) ? null : rawSummary;
  const href = `/documents/${cleanDocumentIdForUrl(document.document_id)}`;

  return (
    <article className="relative flex flex-col gap-3 rounded-lg border border-border bg-card p-5 transition-colors hover:border-input">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-mono text-sm font-medium tabular-nums text-foreground">
          <Link
            href={href}
            className="break-words after:absolute after:inset-0 after:rounded-lg after:content-[''] hover:text-primary"
          >
            {caseNumber ?? title ?? document.document_id}
          </Link>
        </h3>
        <button
          type="button"
          onClick={() => onRemove(document.document_id)}
          aria-label="Remove from collection"
          title="Remove from collection"
          className="relative z-10 -m-1.5 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-destructive active:scale-[0.96] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      {meta && <p className="-mt-2 text-[13px] leading-5 text-ink-muted">{meta}</p>}
      {caseNumber && title && title !== caseNumber && (
        <p className="line-clamp-2 text-sm leading-6 text-foreground">{title}</p>
      )}
      {summary && <p className="line-clamp-3 text-sm leading-6 text-ink-soft">{summary}</p>}
    </article>
  );
}

/** Paginated card grid view of the collection's documents (with error card + search empty state). */
const DocumentsCardGrid: FC<DocumentsCardGridProps> = ({
  collectionDocumentIds,
  documents,
  loadingDocuments,
  paginatedDocumentIds,
  onRemoveDocument,
  searchQuery,
  filteredDocumentIds,
  setSearchQuery,
  totalPages,
  currentPage,
  setCurrentPage,
  setCurrentPageValue,
  itemsPerPage,
}) => {
  const loadedDocuments = Array.from(collectionDocumentIds)
    .map(docId => documents.get(String(docId)))
    .filter(Boolean) as SearchDocument[];

  // Check for database errors: either has _isDatabaseError flag, or is error type with a database-related summary
  // Also check for documents with "ERROR" in title or document_id (common pattern for error documents)
  const databaseErrors = loadedDocuments.filter((doc: SearchDocument) => {
    if ((doc as any)._isDatabaseError) return true;
    if (doc.document_type === 'error') {
      // If summary mentions database-related issues, it's a database error
      if (doc.summary?.toLowerCase().includes('source information cannot be loaded') ||
        doc.summary?.toLowerCase().includes('database') ||
        doc.summary?.toLowerCase().includes('unavailable')) {
        return true;
      }
      // If document has "ERROR" in title and is error type, treat as a database error
      // (since all error documents in collections are likely database-related)
      if (doc.title?.toUpperCase().includes('ERROR') || doc.document_id?.toUpperCase().includes('ERROR')) {
        return true;
      }
    }
    return false;
  });
  const hasDatabaseErrors = databaseErrors.length > 0;

  // Check if there are any documents still loading that might be database errors
  // If all documents are either loaded with errors or still loading, show error card
  const allDocMetadataLoaded = loadedDocuments.length === collectionDocumentIds.length;
  const allLoadedAreErrors = allDocMetadataLoaded && loadedDocuments.length > 0 && loadedDocuments.every((doc: SearchDocument) => {
    if ((doc as any)._isDatabaseError) return true;
    if (doc.document_type === 'error') {
      const text = `${doc.title || ''} ${doc.summary || ''}`.toLowerCase();
      return text.includes('database') || text.includes('cannot be loaded') || text.includes('unavailable');
    }
    return false;
  });
  const shouldShowErrorCard = hasDatabaseErrors || allLoadedAreErrors;

  return (
    <>
      {/* Single error card for all database errors */}
      {shouldShowErrorCard && (
        <div className="mb-4">
          <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-card p-4">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium text-foreground">Some judgments could not be loaded</h3>
              <p className="text-sm leading-6 text-ink-soft">
                The judgment database is not responding right now. The collection itself is unchanged.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4">
        {paginatedDocumentIds.map((documentId) => {
          const document = documents.get(documentId);
          const isLoadingDoc = loadingDocuments.has(documentId);

          // Skip database error documents - they're shown in the error card above
          if (document) {
            const isDatabaseError = (document as any)._isDatabaseError ||
              (document.document_type === 'error' && (
                document.summary?.toLowerCase().includes('source information cannot be loaded') ||
                document.summary?.toLowerCase().includes('database') ||
                document.summary?.toLowerCase().includes('unavailable') ||
                document.title?.toUpperCase().includes('ERROR') ||
                document.document_id?.toUpperCase().includes('ERROR')
              ));
            if (isDatabaseError) {
              return null;
            }
          }

          // If we're showing the error card and this document is still loading or not found,
          // don't show a loading skeleton - the error card covers it
          if (shouldShowErrorCard && (isLoadingDoc || !document)) {
            return null;
          }

          if (isLoadingDoc || !document) {
            return (
              <Skeleton key={documentId} className="h-56 rounded-lg" />
            );
          }

          return (
            <CollectionJudgmentCard
              key={documentId}
              document={document}
              onRemove={onRemoveDocument}
            />
          );
        })}
      </div>

      {/* No results for search */}
      {searchQuery && filteredDocumentIds.length === 0 && (
        <EmptyState
          icon={Search}
          title="No matching judgments"
          description={`Nothing in this collection matches “${searchQuery}”.`}
          primaryAction={{
            label: "Clear search",
            onClick: () => setSearchQuery(''),
            icon: X,
          }}
        />
      )}

      {/* Pagination Controls */}
      <EditorialPagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={(page) => setCurrentPageValue(page)}
        totalItems={filteredDocumentIds.length}
        itemsPerPage={itemsPerPage}
        itemLabel="judgments"
      />
    </>
  );
};

export default DocumentsCardGrid;
