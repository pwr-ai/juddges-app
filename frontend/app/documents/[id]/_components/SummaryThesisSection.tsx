import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { AIDisclaimerBadge } from '@/lib/styles/components';
import { QueryHighlight } from '@/lib/styles/components/query-highlight';
import { cn } from '@/lib/utils';
import type { DocumentMetadata } from './types';

interface SummaryThesisSectionProps {
  metadata: DocumentMetadata;
  queryFromSearch: string | null;
}

export function SummaryThesisSection({
  metadata,
  queryFromSearch,
}: SummaryThesisSectionProps): React.JSX.Element | null {
  // Local to this section: only the thesis block toggles this.
  const [isThesisExpanded, setIsThesisExpanded] = useState(false);
  const thesisId = React.useId();

  if (!(metadata.summary || metadata.thesis)) return null;

  return (
    <div className="flex max-w-[68ch] flex-col gap-6 border-b border-border pb-8">
      {metadata.summary && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-baseline gap-2 text-sm font-medium text-foreground">
            Summary
            <span className="text-[13px] font-normal text-ink-muted">AI generated</span>
          </h2>
          <p className="text-[15px] leading-7 text-foreground">
            <QueryHighlight as="span" text={metadata.summary} query={queryFromSearch} />
          </p>
          <AIDisclaimerBadge showBorder={false} linkText="See disclaimer" />
        </section>
      )}

      {metadata.thesis && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-foreground">Thesis</h2>
            <button
              type="button"
              onClick={() => setIsThesisExpanded(!isThesisExpanded)}
              aria-expanded={isThesisExpanded}
              aria-controls={thesisId}
              className="inline-flex h-8 min-w-24 items-center justify-center gap-1.5 rounded-md px-2 text-sm text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.98]"
            >
              {isThesisExpanded ? 'Collapse' : 'Expand'}
              <ChevronDown
                className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', isThesisExpanded && 'rotate-180')}
                aria-hidden
              />
            </button>
          </div>
          <div id={thesisId} hidden={!isThesisExpanded}>
            <p className="font-display text-[17px] leading-7 text-foreground">{metadata.thesis}</p>
          </div>
        </section>
      )}
    </div>
  );
}
