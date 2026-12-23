'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  addDocumentsToCollection,
  createCollection,
  getCollections,
} from '@/lib/api/collections';
import { useTranslation } from '@/contexts/LanguageContext';
import { logger } from '@/lib/logger';

interface PickerCollection {
  id: string;
  name: string;
}

interface AddToCollectionPickerProps {
  documentIds: string[];
  onDone?: (collectionId: string, added: number) => void;
  onClose?: () => void;
}

/** Batch-adds judgments to an existing collection, or to a newly created one. */
export function AddToCollectionPicker({
  documentIds,
  onDone,
  onClose,
}: AddToCollectionPickerProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [collections, setCollections] = useState<PickerCollection[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getCollections()
      .then((list) => {
        if (!cancelled) setCollections(list.map(({ id, name }) => ({ id, name })));
      })
      .catch((err) => {
        logger.error('Loading collections for the picker failed', err);
        if (!cancelled) {
          setCollections([]);
          setLoadFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trimmedName = newName.trim();
  const canSubmit = !submitting && (trimmedName.length > 0 || selectedId !== null);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(false);
    try {
      let targetId = selectedId;
      let targetName = collections?.find((c) => c.id === selectedId)?.name ?? '';
      if (trimmedName) {
        const created = await createCollection({ name: trimmedName });
        targetId = created.id;
        targetName = created.name ?? trimmedName;
        // Keep the created collection so a retry after a failed add re-posts only the batch.
        setCollections((prev) => [...(prev ?? []), { id: created.id, name: targetName }]);
        setSelectedId(created.id);
        setNewName('');
      }
      if (!targetId) return;
      const result = await addDocumentsToCollection(targetId, documentIds);
      const addedCount = result.added.length;
      const failedCount = result.failed.length;
      const description = failedCount > 0 ? t('continueActions.pickerFailedSome', { count: failedCount }) : undefined;
      const href = `/collections/${targetId}`;
      toast.success(t('continueActions.pickerAdded', { count: addedCount, name: targetName }), {
        description,
        action: {
          label: t('continueActions.pickerViewCollection'),
          onClick: () => router.push(href),
        },
      });
      onDone?.(targetId, addedCount);
      onClose?.();
    } catch (err) {
      logger.error('Adding judgments to a collection failed', err);
      setError(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 text-sm text-foreground">
      <h3 className="text-[13px] font-medium text-ink-soft">
        {t('continueActions.pickerTitle')}
      </h3>

      {collections === null && (
        <p className="text-ink-soft">{t('continueActions.pickerLoading')}</p>
      )}
      {loadFailed && (
        <p className="text-destructive">{t('continueActions.pickerLoadError')}</p>
      )}
      {collections !== null && collections.length === 0 && !loadFailed && (
        <p className="text-ink-soft">{t('continueActions.pickerEmpty')}</p>
      )}
      {collections !== null && collections.length > 0 && (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {collections.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={selectedId === c.id}
                onClick={() => {
                  setSelectedId(c.id);
                  setNewName('');
                }}
                className={`w-full rounded-md border px-3 py-2 text-left transition-colors ${
                  selectedId === c.id
                    ? 'border-primary bg-selection text-foreground'
                    : 'border-input bg-card text-foreground hover:bg-muted'
                }`}
              >
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="block space-y-1">
        <span className="text-[13px] font-medium text-ink-soft">
          {t('continueActions.pickerNewLabel')}
        </span>
        <input
          type="text"
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
            if (e.target.value) setSelectedId(null);
          }}
          placeholder={t('continueActions.pickerNewPlaceholder')}
          className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>

      {error && (
        <p role="alert" className="text-destructive">
          {t('continueActions.pickerError')}
        </p>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={!canSubmit}
        className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting
          ? t('continueActions.pickerAdding')
          : t('continueActions.pickerAdd', { count: documentIds.length })}
      </button>
    </div>
  );
}
