'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Fingerprint } from 'lucide-react';
import { useQueries } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  PageContainer,
  AIDisclaimerBadge,
  LoadingIndicator,
  ErrorCard,
} from '@/lib/styles/components';
import { PageHeader, Panel } from '@/components/charts/layout';
import { getJudgeProfile } from '@/lib/api/judge-fingerprint';
import { JudgeSearch } from '@/components/judge-fingerprint/JudgeSearch';
import { JudgeRadarChart } from '@/components/judge-fingerprint/JudgeRadarChart';
import { JudgeProfileCard } from '@/components/judge-fingerprint/JudgeProfileCard';
import { useTranslation } from '@/contexts/LanguageContext';
import type { JudgeProfile } from '@/types/judge-fingerprint';

export default function JudgeFingerprintPage() {
  const { t } = useTranslation();
  const [selectedJudges, setSelectedJudges] = useState<string[]>([]);

  const handleSelectJudge = useCallback((name: string) => {
    setSelectedJudges((prev) => {
      if (prev.length >= 3 || prev.includes(name)) return prev;
      return [...prev, name];
    });
  }, []);

  const handleRemoveJudge = useCallback((name: string) => {
    setSelectedJudges((prev) => prev.filter((j) => j !== name));
  }, []);

  // Fetch profiles for all selected judges in parallel
  const profileQueries = useQueries({
    queries: selectedJudges.map((name) => ({
      queryKey: ['judge-profile', name],
      queryFn: () => getJudgeProfile(name),
      staleTime: 60_000,
      retry: 1,
    })),
  });

  const isLoading = profileQueries.some((q) => q.isLoading);
  const hasError = profileQueries.some((q) => q.isError);
  const errorMessages = profileQueries
    .filter((q) => q.isError)
    .map((q) => q.error?.message ?? 'Unknown error');

  // Surface fetch failures via toast. Track which judge names have already
  // been reported so re-renders during a single failure don't spam toasts.
  const toastedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    profileQueries.forEach((q, idx) => {
      const name = selectedJudges[idx];
      if (!name) return;
      if (q.isError && !toastedRef.current.has(name)) {
        toastedRef.current.add(name);
        toast.error(t('judgeFingerprint.errorToastTitle'), {
          description: `${name}: ${q.error?.message ?? 'Unknown error'}`,
        });
      }
      if (!q.isError) {
        toastedRef.current.delete(name);
      }
    });
  }, [profileQueries, selectedJudges, t]);

  // Collect successfully loaded profiles, preserving selection order
  const loadedProfiles: JudgeProfile[] = profileQueries
    .map((q) => q.data)
    .filter((d): d is JudgeProfile => d !== undefined);

  const showComparison = loadedProfiles.length >= 2;

  const reasoningStyles = [
    { name: t('judgeFingerprint.reasoningTextual'), text: t('judgeFingerprint.reasoningTextualDescription') },
    { name: t('judgeFingerprint.reasoningDeductive'), text: t('judgeFingerprint.reasoningDeductiveDescription') },
    { name: t('judgeFingerprint.reasoningAnalogical'), text: t('judgeFingerprint.reasoningAnalogicalDescription') },
    { name: t('judgeFingerprint.reasoningPurposive'), text: t('judgeFingerprint.reasoningPurposiveDescription') },
    { name: t('judgeFingerprint.reasoningTeleological'), text: t('judgeFingerprint.reasoningTeleologicalDescription') },
  ];

  return (
    <PageContainer width="standard" fillViewport>
      <div className="flex flex-col gap-4">
        <PageHeader title={t('judgeFingerprint.pageTitle')} description={t('judgeFingerprint.pageSubtitle')} />
        <AIDisclaimerBadge />
      </div>

      <Panel title={t('judgeFingerprint.searchLabel')} titleAs="h2">
        <JudgeSearch
          selectedJudges={selectedJudges}
          onSelectJudge={handleSelectJudge}
          onRemoveJudge={handleRemoveJudge}
          maxSelections={3}
        />
      </Panel>

      {isLoading && (
        <LoadingIndicator
          variant="centered"
          size="lg"
          message={t('judgeFingerprint.loadingProfile')}
          subtitle={t('judgeFingerprint.loadingSubtitle')}
        />
      )}

      {hasError && !isLoading && (
        <ErrorCard
          title={t('judgeFingerprint.errorLoadingTitle')}
          message={errorMessages.join('; ')}
        />
      )}

      {showComparison && !isLoading && (
        <Panel title={t('judgeFingerprint.comparisonHeading')} description={t('judgeFingerprint.comparisonDescription')}>
          <JudgeRadarChart profiles={loadedProfiles} height={400} />
        </Panel>
      )}

      {loadedProfiles.length > 0 && !isLoading && (
        <section className="flex flex-col gap-4">
          <h2 className="text-base font-medium text-foreground">
            {t('judgeFingerprint.profilesHeading')}{' '}
            <span className="font-normal tabular-nums text-ink-muted">{loadedProfiles.length}</span>
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-4">
            {loadedProfiles.map((profile) => (
              <JudgeProfileCard key={profile.judge_name} profile={profile} />
            ))}
          </div>
        </section>
      )}

      {selectedJudges.length === 0 && !isLoading && (
        <section aria-labelledby="judge-empty-title" className="rounded-lg border border-border bg-card px-6 py-12 sm:px-12">
          <div className="mx-auto flex max-w-xl flex-col items-center text-center">
            <Fingerprint className="size-5 text-ink-muted" aria-hidden />
            <h2 id="judge-empty-title" className="mt-4 text-lg font-medium text-foreground">
              {t('judgeFingerprint.emptyTitle')}
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-ink-soft">{t('judgeFingerprint.emptyDescription')}</p>
          </div>
          <div className="mx-auto mt-12 max-w-4xl border-t border-border pt-8">
            <h3 className="text-sm font-medium text-foreground">{t('judgeFingerprint.howItWorks')}</h3>
            <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
              {reasoningStyles.map((style) => (
                <div key={style.name} className="flex flex-col gap-1">
                  <dt className="text-sm font-medium text-foreground">{style.name}</dt>
                  <dd className="text-sm leading-5 text-ink-soft">{style.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}
    </PageContainer>
  );
}
