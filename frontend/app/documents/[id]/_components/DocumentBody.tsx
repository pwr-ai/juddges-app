import React from 'react';
import { ExternalLink } from 'lucide-react';

import { SanitizedHtmlView } from './SanitizedHtmlView';
import type { DocumentMetadata } from './types';

interface DocumentBodyProps {
  hasHtmlContent: boolean;
  htmlString: string | null;
  metadata: DocumentMetadata;
}

export function DocumentBody({
  hasHtmlContent,
  htmlString,
  metadata,
}: DocumentBodyProps): React.JSX.Element {
  return (
    <section aria-label="Judgment text" className="printable printable-document-content">
      {hasHtmlContent ? (
        <SanitizedHtmlView htmlString={htmlString} metadata={metadata} />
      ) : (
        <div className="flex max-w-[68ch] flex-col gap-4 rounded-lg border border-border bg-card p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">
              The full text of this judgment is not available
            </h2>
            <p className="text-sm leading-6 text-ink-soft">
              The source text could not be retrieved. The summary and the fields on this page are still available.
            </p>
          </div>

          {metadata.summary && (
            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <h3 className="text-sm font-medium text-foreground">Summary</h3>
              <p className="text-[15px] leading-7 text-foreground">{metadata.summary}</p>
            </div>
          )}

          {metadata.source_url && (
            <div className="border-t border-border pt-4">
              <a
                href={metadata.source_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-card px-4 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.98]"
              >
                Read the original publication
                <ExternalLink className="size-4 text-ink-muted" aria-hidden />
              </a>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
