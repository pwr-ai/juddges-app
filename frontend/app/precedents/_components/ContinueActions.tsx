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
  'inline-flex items-center border px-3 py-1.5 font-mono text-xs uppercase tracking-wider';
const enabledClass = 'border-ink bg-ink text-parchment hover:bg-oxblood hover:border-oxblood';
const disabledClass = 'border-rule bg-parchment-deep text-ink-soft cursor-not-allowed';

/** Follow-up actions for the selected precedents (spec 7.3). */
export function ContinueActions({ selectedIds, onSelectAllVisible, onClear }: ContinueActionsProps) {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const hasSelection = selectedIds.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-3 border border-rule bg-parchment-deep px-3 py-2">
      <span className="font-mono text-xs text-ink" role="status">
        {t('continueActions.selectedCount', { count: selectedIds.length })}
      </span>
      <button
        type="button"
        onClick={onSelectAllVisible}
        className="font-mono text-xs text-oxblood hover:underline"
      >
        {t('continueActions.selectAllVisible')}
      </button>
      {hasSelection && (
        <button
          type="button"
          onClick={onClear}
          className="font-mono text-xs text-ink-soft hover:underline"
        >
          {t('continueActions.clearSelection')}
        </button>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {!hasSelection && (
          <span className="text-xs text-ink-soft">{t('continueActions.selectHint')}</span>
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
          <PopoverContent align="end" className="w-80 rounded-none border-rule bg-parchment p-4">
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
