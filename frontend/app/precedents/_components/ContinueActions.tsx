'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AddToCollectionPicker } from '@/components/collections/AddToCollectionPicker';
import { useTranslation } from '@/contexts/LanguageContext';
import { reasoningLinesHref } from '@/lib/precedents/continue-actions';

interface ContinueActionsProps {
  selectedIds: string[];
  onSelectAllVisible: () => void;
  onClear: () => void;
}

const actionClass =
  'inline-flex items-center rounded-md border px-3 py-1.5 text-sm font-medium transition-colors';
const enabledClass = 'border-primary bg-primary text-primary-foreground hover:bg-primary/90';
const disabledClass = 'border-border bg-muted text-ink-muted cursor-not-allowed';

/** Follow-up actions for the selected precedents (spec 7.3). */
export function ContinueActions({ selectedIds, onSelectAllVisible, onClear }: ContinueActionsProps) {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const hasSelection = selectedIds.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted px-3 py-2">
      <span className="text-sm tabular-nums text-foreground" role="status">
        {t('continueActions.selectedCount', { count: selectedIds.length })}
      </span>
      <button
        type="button"
        onClick={onSelectAllVisible}
        className="text-sm text-primary hover:underline"
      >
        {t('continueActions.selectAllVisible')}
      </button>
      {hasSelection && (
        <button
          type="button"
          onClick={onClear}
          className="text-sm text-ink-soft hover:underline"
        >
          {t('continueActions.clearSelection')}
        </button>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {!hasSelection && (
          <span className="text-sm text-ink-soft">{t('continueActions.selectHint')}</span>
        )}
        <Popover open={pickerOpen && hasSelection} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={!hasSelection}
              className={`${actionClass} ${hasSelection ? enabledClass : disabledClass}`}
            >
              {t('continueActions.addToCollection')}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 rounded-lg border-border bg-card p-4">
            <AddToCollectionPicker
              documentIds={selectedIds}
              onClose={() => setPickerOpen(false)}
            />
          </PopoverContent>
        </Popover>
        {hasSelection ? (
          <Link
            href={reasoningLinesHref(selectedIds)}
            className={`${actionClass} ${enabledClass}`}
          >
            {t('continueActions.openReasoningLines')}
          </Link>
        ) : (
          <button type="button" disabled className={`${actionClass} ${disabledClass}`}>
            {t('continueActions.openReasoningLines')}
          </button>
        )}
      </div>
    </div>
  );
}
