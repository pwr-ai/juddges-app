'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { JudgeRadarChart } from './JudgeRadarChart';
import { useDimensionLabels } from './dimensionLabels';
import { cleanDocumentIdForUrl } from '@/lib/document-utils';
import { useTranslation } from '@/contexts/LanguageContext';
import type { JudgeProfile } from '@/types/judge-fingerprint';

interface JudgeProfileCardProps {
  profile: JudgeProfile;
}

export function JudgeProfileCard({ profile }: JudgeProfileCardProps) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const styleLabels = useDimensionLabels();

  const handleViewDocument = (documentId: string) => {
    const cleanId = cleanDocumentIdForUrl(documentId);
    router.push(`/documents/${cleanId}?from=judge-fingerprint`);
  };

  /** Format a date string to a locale-friendly display */
  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <article className="flex min-w-0 flex-col gap-5 rounded-lg border border-border bg-card p-5 sm:p-6">
      <header className="flex flex-col gap-1">
        <h3 className="text-lg font-medium leading-7 text-foreground">{profile.judge_name}</h3>
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-ink-soft">{t('judgeFingerprint.dominantStyle')}</span>
          <span className="font-medium text-foreground">{styleLabels[profile.dominant_style]}</span>
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-4 border-y border-border py-4 sm:grid-cols-3">
        <div className="flex flex-col gap-0.5">
          <dt className="text-[13px] text-ink-soft">{t('judgeFingerprint.statCases')}</dt>
          <dd className="text-xl font-medium tabular-nums text-foreground">{profile.total_cases}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[13px] text-ink-soft">{t('judgeFingerprint.statAnalyzed')}</dt>
          <dd className="text-xl font-medium tabular-nums text-foreground">{profile.cases_analyzed}</dd>
        </div>
        <div className="col-span-2 flex flex-col gap-0.5 sm:col-span-1">
          <dt className="sr-only">{t('judgeFingerprint.periodTo')}</dt>
          <dd className="flex flex-col text-sm tabular-nums text-foreground">
            <span>{formatDate(profile.period.first_case)}</span>
            <span className="text-ink-muted">{t('judgeFingerprint.periodTo')}</span>
            <span>{formatDate(profile.period.last_case)}</span>
          </dd>
        </div>
      </dl>

      <JudgeRadarChart profiles={[profile]} height={280} />

      {profile.sample_cases.length > 0 && (
        <section className="flex flex-col gap-1">
          <h4 className="text-[13px] font-medium text-ink-soft">{t('judgeFingerprint.sampleCases')}</h4>
          <ul className="-mx-2 flex flex-col">
            {profile.sample_cases.slice(0, 5).map((sc) => (
              <li key={sc.document_id}>
                <button
                  type="button"
                  onClick={() => handleViewDocument(sc.document_id)}
                  className="flex w-full min-w-0 flex-col gap-0.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate text-sm text-foreground">{sc.title}</span>
                  <span className="flex items-center gap-2 text-xs text-ink-muted">
                    <span className="tabular-nums">{formatDate(sc.date)}</span>
                    <span aria-hidden>·</span>
                    <span>{styleLabels[sc.reasoning_pattern] ?? sc.reasoning_pattern}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
