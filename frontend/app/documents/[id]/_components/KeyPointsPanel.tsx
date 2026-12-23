import React from 'react';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { AIDisclaimerBadge, ErrorCard } from '@/lib/styles/components';
import type { ExtractKeyPointsResponse } from '@/lib/api';
import { AuthRequiredAIActionsNotice } from './AuthRequiredAIActionsNotice';
import { AIPanel } from './AIPanel';
import logger from '@/lib/logger';

const panelLogger = logger.child('KeyPointsPanel');

interface KeyPointsPanelProps {
  isKeyPointsPanelOpen: boolean;
  onToggle: () => void;
  authLoading: boolean;
  canUseDocumentAI: boolean;
  isExtractingKeyPoints: boolean;
  keyPointsError: string | null;
  keyPointsResult: ExtractKeyPointsResponse | null;
  onExtractKeyPoints: () => void;
}

function Ref({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <span className="font-mono text-xs text-ink-muted">{children}</span>;
}

function PointList({
  title,
  items,
}: {
  title: string;
  items: { key: number; lead?: string; text: string; refs: React.ReactNode }[];
}): React.JSX.Element | null {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="flex items-baseline gap-2 text-sm font-medium text-foreground">
        {title}
        <span className="text-xs font-normal tabular-nums text-ink-muted">{items.length}</span>
      </h3>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.key} className="flex flex-col gap-1 text-sm leading-6 text-foreground">
            <p>
              {item.lead && <span className="font-medium">{item.lead}: </span>}
              {item.text}
            </p>
            <p className="flex flex-wrap gap-x-3">{item.refs}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function KeyPointsPanel({
  isKeyPointsPanelOpen,
  onToggle,
  authLoading,
  canUseDocumentAI,
  isExtractingKeyPoints,
  keyPointsError,
  keyPointsResult,
  onExtractKeyPoints,
}: KeyPointsPanelProps): React.JSX.Element {
  // `keyPointsError` is the raw exception message from the extraction call. Keep it
  // in the console for debugging and show the reader actionable copy instead.
  React.useEffect(() => {
    if (keyPointsError) panelLogger.error('Key-point extraction failed', keyPointsError);
  }, [keyPointsError]);

  return (
    <AIPanel
      title="Key points"
      description="Arguments, holdings and principles, with paragraph references"
      open={isKeyPointsPanelOpen}
      onToggle={onToggle}
    >
      {authLoading ? (
        <p className="text-sm text-ink-soft">Checking whether AI analysis is available for your account…</p>
      ) : !canUseDocumentAI ? (
        <AuthRequiredAIActionsNotice message="AI key points are available to signed-in users." />
      ) : (
        <div className="flex flex-col gap-4">
          <Button onClick={onExtractKeyPoints} disabled={isExtractingKeyPoints} className="w-full">
            {isExtractingKeyPoints && <Loader2 className="animate-spin" aria-hidden />}
            {isExtractingKeyPoints ? 'Extracting…' : 'Extract key points'}
          </Button>

          {keyPointsError && (
            <ErrorCard
              title="Key points could not be extracted"
              message="The extraction service returned no arguments or holdings for this judgment. Nothing was saved. Long judgments sometimes time out, so try again, or read the judgment text directly."
              onRetry={onExtractKeyPoints}
              retryLabel={isExtractingKeyPoints ? 'Extracting…' : 'Try again'}
            />
          )}

          {keyPointsResult && (
            <div className="flex flex-col gap-6 border-t border-border pt-4">
              <PointList
                title="Arguments"
                items={keyPointsResult.arguments.map((arg, idx) => ({
                  key: idx,
                  lead: arg.party,
                  text: arg.text,
                  refs: <Ref>{arg.source_ref}</Ref>,
                }))}
              />
              <PointList
                title="Holdings"
                items={keyPointsResult.holdings.map((holding, idx) => ({
                  key: idx,
                  text: holding.text,
                  refs: <Ref>{holding.source_ref}</Ref>,
                }))}
              />
              <PointList
                title="Legal principles"
                items={keyPointsResult.legal_principles.map((principle, idx) => ({
                  key: idx,
                  text: principle.text,
                  refs: (
                    <>
                      {principle.legal_basis && <Ref>{principle.legal_basis}</Ref>}
                      <Ref>{principle.source_ref}</Ref>
                    </>
                  ),
                }))}
              />
              <AIDisclaimerBadge showBorder={false} linkText="See disclaimer" />
            </div>
          )}
        </div>
      )}
    </AIPanel>
  );
}
