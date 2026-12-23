import React from 'react';
import { ExternalLink } from 'lucide-react';

import { QueryHighlight } from '@/lib/styles/components/query-highlight';
import { JudgmentFeedback } from '@/components/feedback/judgment-feedback';
import type { DocumentMetadata } from './types';

interface DocumentHeaderProps {
  metadata: DocumentMetadata;
  queryFromSearch: string | null;
  headerTitle: string;
  headerDocNumber: string | null;
  headerDate: string | null;
  headerCourtName: string | null;
  jurisdictionLabel: string | null;
  headerDocType: string | null;
  documentId?: string;
  signedIn?: boolean;
}

function MetaItem({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-[13px] leading-5 text-ink-muted">{label}</dt>
      <dd className="text-sm leading-5 text-foreground">{children}</dd>
    </div>
  );
}

export function DocumentHeader({
  metadata,
  queryFromSearch,
  headerTitle,
  headerDocNumber,
  headerDate,
  headerCourtName,
  jurisdictionLabel,
  headerDocType,
  documentId,
  signedIn = false,
}: DocumentHeaderProps): React.JSX.Element {
  return (
    <header className="flex flex-col gap-6 border-b border-border pb-8">
      <div className="flex max-w-4xl flex-col gap-3">
        {headerDocNumber && (
          <p className="font-mono text-sm tabular-nums text-ink-soft">{headerDocNumber}</p>
        )}
        <h1
          className={headerTitle && headerTitle.length > 90 ? "font-display text-xl leading-snug text-foreground line-clamp-2 sm:text-2xl sm:leading-8" : "font-display text-2xl leading-tight text-foreground line-clamp-2 sm:text-[28px] sm:leading-9"}
          title={headerTitle}
        >
          <QueryHighlight as="span" text={headerTitle} query={queryFromSearch} />
        </h1>
      </div>

      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
        {headerCourtName && <MetaItem label="Court">{headerCourtName}</MetaItem>}
        {headerDate && (
          <MetaItem label="Date">
            <span className="tabular-nums">{headerDate}</span>
          </MetaItem>
        )}
        {jurisdictionLabel && <MetaItem label="Jurisdiction">{jurisdictionLabel}</MetaItem>}
        {headerDocType && <MetaItem label="Type">{headerDocType}</MetaItem>}
        {metadata.source_url && (
          <MetaItem label="Source">
            <a
              href={metadata.source_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
            >
              Original publication
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </MetaItem>
        )}
      </dl>

      {documentId && <JudgmentFeedback judgmentId={documentId} signedIn={signedIn} />}
    </header>
  );
}
