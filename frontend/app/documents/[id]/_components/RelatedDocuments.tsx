import React from 'react';

import { cleanDocumentIdForUrl } from '@/lib/document-utils';
import { Button } from '@/components/ui/button';
import type { SimilarDocument } from './types';

interface RelatedDocumentsProps {
  similarDocs: SimilarDocument[];
  enrichedSimilarDocs: SimilarDocument[];
  onNavigate: (documentId: string) => void;
}

function formatDate(doc: SimilarDocument): string | null {
  const dateValue = doc.date_issued || doc.publication_date;
  if (!dateValue) return null;
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return dateValue;
  return date.toLocaleDateString(doc.language === 'pl' ? 'pl-PL' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function RelatedDocuments({
  similarDocs,
  enrichedSimilarDocs,
  onNavigate,
}: RelatedDocumentsProps): React.JSX.Element {
  // Returning null here used to make the whole section disappear, which reads as
  // "this feature is broken" rather than "we looked and found nothing". Keep the
  // heading and explain the result instead.
  const heading = <h2 className="text-sm font-medium text-foreground">Similar judgments</h2>;

  if (similarDocs.length === 0) {
    return (
      <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        {heading}
        <div className="flex flex-col gap-1">
          <p className="text-sm text-foreground">No similar judgments found</p>
          <p className="text-[13px] leading-5 text-ink-soft">
            Nothing came back close enough to list. The corpus may hold few cases on this subject, so try a search on the key terms.
          </p>
        </div>
        <Button variant="outline" size="sm" className="self-start" onClick={() => onNavigate('/search')}>
          Search the corpus
        </Button>
      </section>
    );
  }

  const docs = enrichedSimilarDocs.length > 0 ? enrichedSimilarDocs : similarDocs;

  return (
    <section className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
      <div className="px-2 pb-1 pt-2">{heading}</div>
      <ul className="flex flex-col">
        {docs.map((doc) => {
          const displayId = doc.document_id?.replace(/^\/doc\//, '') || doc.document_id;
          const caseNumber = doc.document_number?.trim() || null;
          const title = doc.title?.trim() || caseNumber || displayId;
          const issuingBodyName =
            doc.issuing_body && typeof doc.issuing_body === 'object'
              ? (doc.issuing_body as { name?: string }).name
              : null;
          const court = issuingBodyName?.trim() || doc.court_name?.trim() || null;
          const date = formatDate(doc);
          const meta = [court, date].filter(Boolean).join(' · ');

          return (
            <li key={doc.document_id}>
              <button
                type="button"
                onClick={() => onNavigate(`/documents/${cleanDocumentIdForUrl(doc.document_id)}`)}
                className="flex w-full flex-col gap-1 rounded-md px-2 py-2 text-left transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.99]"
              >
                {caseNumber && caseNumber !== title && (
                  <span className="font-mono text-xs tabular-nums text-ink-soft">{caseNumber}</span>
                )}
                <span className="line-clamp-2 text-sm leading-5 text-foreground">{title}</span>
                {meta && <span className="text-[13px] leading-5 text-ink-muted">{meta}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
