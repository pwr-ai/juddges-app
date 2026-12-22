'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ChevronDown, Loader2, Scale, Search, SlidersHorizontal } from 'lucide-react';
import {
  PageContainer,
  AIDisclaimerBadge,
  LoadingIndicator,
  EmptyState,
  ErrorCard,
} from '@/lib/styles/components';
import { Headline } from '@/components/editorial';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { findPrecedents, type FindPrecedentsResponse, type PrecedentMatch } from '@/lib/api';
import { cleanDocumentIdForUrl } from '@/lib/document-utils';
import { useTranslation } from '@/contexts/LanguageContext';
import { CohortInsights } from '@/app/precedents/_components/CohortInsights';
import { ContinueActions } from '@/app/precedents/_components/ContinueActions';
import {
  type CohortFilter,
  projectRankedPrecedents,
} from '@/lib/precedents/cohort-grouping';

const CHOICE_BASE =
  'inline-flex h-8 items-center rounded-md border px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

function Choice({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        CHOICE_BASE,
        selected
          ? 'border-primary bg-primary/10 font-medium text-foreground'
          : 'border-border bg-card text-ink-soft hover:bg-muted hover:text-foreground'
      )}
    >
      {children}
    </button>
  );
}

function PrecedentResultCard({
  precedent,
  rank,
  onViewDocument,
  selected,
  onToggleSelected,
}: {
  precedent: PrecedentMatch;
  rank: number;
  onViewDocument: (documentId: string) => void;
  selected: boolean;
  onToggleSelected: (documentId: string) => void;
}) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  const scorePercent = Math.round(
    ((precedent.relevance_score ?? precedent.similarity_score) * 100)
  );
  const meta = [
    precedent.court_name,
    precedent.date_issued,
    precedent.document_type?.replace(/_/g, ' '),
  ].filter(Boolean);

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="flex w-7 shrink-0 flex-col items-center gap-1.5 pt-0.5">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelected(precedent.document_id)}
            aria-label={t('continueActions.selectPrecedent', {
              title: precedent.title || precedent.document_id,
            })}
            className="size-4 accent-primary"
          />
          <span className="text-sm tabular-nums text-ink-muted">#{rank}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[15px] font-medium leading-6 text-foreground">
            {precedent.title || precedent.document_id}
          </h3>
          {meta.length > 0 && (
            <p className="mt-0.5 text-[13px] leading-5 text-ink-soft">{meta.join(' · ')}</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <div className="text-base font-medium tabular-nums text-foreground">{scorePercent}%</div>
          <div className="text-xs text-ink-muted">relevance</div>
        </div>
      </div>

      {precedent.matching_factors.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 pl-10" aria-label="Matching factors">
          {precedent.matching_factors.map((factor, idx) => (
            <li key={idx} className="rounded-md bg-muted px-2 py-0.5 text-xs text-ink-soft">
              {factor}
            </li>
          ))}
        </ul>
      )}

      {precedent.relevance_explanation && (
        <p className="max-w-[68ch] pl-10 text-sm leading-6 text-ink-soft">
          {precedent.relevance_explanation}
        </p>
      )}

      {isExpanded && (
        <dl className="ml-10 grid gap-x-6 gap-y-2 border-t border-border pt-3 text-sm sm:grid-cols-[8rem_1fr]">
          {precedent.outcome && (
            <>
              <dt className="text-[13px] text-ink-muted">Outcome</dt>
              <dd className="text-foreground">{precedent.outcome}</dd>
            </>
          )}
          {precedent.legal_bases && precedent.legal_bases.length > 0 && (
            <>
              <dt className="text-[13px] text-ink-muted">Legal bases</dt>
              <dd className="font-mono text-[13px] text-foreground">{precedent.legal_bases.join(', ')}</dd>
            </>
          )}
          {precedent.summary && (
            <>
              <dt className="text-[13px] text-ink-muted">Summary</dt>
              <dd className="leading-6 text-foreground">{precedent.summary}</dd>
            </>
          )}
          <dt className="text-[13px] text-ink-muted">Scores</dt>
          <dd className="tabular-nums text-ink-soft">
            Similarity {Math.round(precedent.similarity_score * 100)}%
            {precedent.relevance_score !== null && (
              <> · Model relevance {Math.round(precedent.relevance_score * 100)}%</>
            )}
          </dd>
        </dl>
      )}

      <div className="flex items-center justify-between gap-2 pl-8">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-expanded={isExpanded}
          className="text-ink-soft"
        >
          <ChevronDown
            className={cn('transition-transform duration-200 motion-reduce:transition-none', isExpanded && 'rotate-180')}
            aria-hidden
          />
          {isExpanded ? 'Hide details' : 'Show details'}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onViewDocument(precedent.document_id)}>
          Open judgment
          <ArrowUpRight aria-hidden />
        </Button>
      </div>
    </article>
  );
}

export default function PrecedentsPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<FindPrecedentsResponse | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [cohortFilter, setCohortFilter] = useState<CohortFilter | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Filter state
  const [filterDocTypes, setFilterDocTypes] = useState<string[]>([]);
  const [filterLanguage, setFilterLanguage] = useState<string>('');
  const [resultLimit, setResultLimit] = useState(10);

  const handleSearch = useCallback(async () => {
    if (!query.trim() || query.trim().length < 10) {
      setError('Describe the case in at least 10 characters.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const filters: Record<string, unknown> = {};
      if (filterDocTypes.length > 0) {
        filters.document_types = filterDocTypes;
      }
      if (filterLanguage) {
        filters.language = filterLanguage;
      }

      const response = await findPrecedents({
        query: query.trim(),
        limit: resultLimit,
        include_analysis: true,
        filters: Object.keys(filters).length > 0 ? filters as never : undefined,
      });

      setResults(response);
      setCohortFilter(null);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
    } finally {
      setIsLoading(false);
    }
  }, [query, filterDocTypes, filterLanguage, resultLimit]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSearch();
      }
    },
    [handleSearch]
  );

  const handleViewDocument = useCallback(
    (documentId: string) => {
      const cleanId = cleanDocumentIdForUrl(documentId);
      router.push(`/documents/${cleanId}?from=precedents`);
    },
    [router]
  );

  const toggleSelected = useCallback((documentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(documentId)) next.add(documentId);
      return next;
    });
  }, []);

  const toggleDocType = (type: string) => {
    setFilterDocTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const cohort = useMemo(() => results?.cohort ?? [], [results]);
  const visiblePrecedents = useMemo(
    () => projectRankedPrecedents(results?.precedents ?? [], cohort, cohortFilter),
    [results, cohort, cohortFilter],
  );

  const activeFilters = filterDocTypes.length + (filterLanguage ? 1 : 0);
  const selectAllVisible = useCallback(() => {
    setSelectedIds(new Set(visiblePrecedents.map(({ precedent }) => precedent.document_id)));
  }, [visiblePrecedents]);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  return (
    <PageContainer width="medium" fillViewport>
      <header className="mb-8 flex max-w-2xl flex-col gap-2">
        <Headline as="h1">Find precedents</Headline>
        <p className="text-[15px] leading-6 text-ink-soft">
          Describe a fact pattern or legal question. Matching judgments are found by meaning and
          ranked by how closely their reasoning fits.
        </p>
        <div className="mt-1">
          <AIDisclaimerBadge />
        </div>
      </header>

      <div className="rounded-lg border border-border bg-card focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <label htmlFor="precedent-query" className="sr-only">
          Fact pattern or legal question
        </label>
        <textarea
          id="precedent-query"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="For example: the contractor finished the construction works late and the investor claims damages"
          className="block min-h-[112px] w-full resize-y rounded-t-lg bg-transparent px-4 py-3 text-[15px] leading-6 text-foreground placeholder:text-ink-muted focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
              aria-expanded={showFilters}
              aria-controls="precedent-filters"
              className="text-ink-soft"
            >
              <SlidersHorizontal aria-hidden />
              Filters
            </Button>
            {activeFilters > 0 && (
              <span className="text-[13px] tabular-nums text-ink-muted">{activeFilters} active</span>
            )}
          </div>
          <Button
            type="button"
            onClick={handleSearch}
            disabled={isLoading || !query.trim()}
            aria-label="Search for precedents"
          >
            {isLoading ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
            Find precedents
          </Button>
        </div>

        {showFilters && (
          <div id="precedent-filters" className="grid gap-4 border-t border-border p-4 sm:grid-cols-3">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[13px] font-medium text-foreground">Document type</legend>
              <div className="flex flex-wrap gap-2">
                {['judgment'].map((type) => (
                  <Choice key={type} selected={filterDocTypes.includes(type)} onClick={() => toggleDocType(type)}>
                    {type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ')}
                  </Choice>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[13px] font-medium text-foreground">Language</legend>
              <div className="flex flex-wrap gap-2">
                {[
                  { code: '', label: 'All' },
                  { code: 'pl', label: 'Polish' },
                  { code: 'en', label: 'English' },
                ].map((lang) => (
                  <Choice key={lang.code} selected={filterLanguage === lang.code} onClick={() => setFilterLanguage(lang.code)}>
                    {lang.label}
                  </Choice>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[13px] font-medium text-foreground">Results</legend>
              <div className="flex flex-wrap gap-2">
                {[5, 10, 20].map((limit) => (
                  <Choice key={limit} selected={resultLimit === limit} onClick={() => setResultLimit(limit)}>
                    <span className="tabular-nums">{limit}</span>
                  </Choice>
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </div>

      {isLoading && (
        <LoadingIndicator
          variant="centered"
          size="lg"
          message="Searching for precedents…"
          subtitle="Reading candidate judgments and ranking them"
        />
      )}

      {error && !isLoading && (
        <div className="mt-6">
          <ErrorCard title="Search failed" message={error} />
        </div>
      )}

      {results && !isLoading && (
        <div className="mt-8 flex flex-col gap-4">
          {results.resolved_case && (
            <p className="rounded-md bg-muted px-3 py-2 text-sm text-foreground" role="status">
              {t('precedents.resolvedCase', { caseNumber: results.resolved_case.case_number })}
            </p>
          )}

          <CohortInsights
            cohort={cohort}
            filter={cohortFilter}
            filteredRankedCount={visiblePrecedents.length}
            totalRankedCount={results.precedents.length}
            onFilterChange={setCohortFilter}
          />

          <ContinueActions
            selectedIds={Array.from(selectedIds)}
            onSelectAllVisible={selectAllVisible}
            onClear={clearSelection}
          />

          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-lg font-medium text-foreground">
                <span className="tabular-nums">{results.total_found}</span>{' '}
                {results.total_found === 1 ? 'precedent' : 'precedents'}
              </h2>
              {results.enhanced_query && (
                <p className="text-[13px] leading-5 text-ink-soft">
                  Searched as &ldquo;{results.enhanced_query}&rdquo;
                </p>
              )}
            </div>
            <span className="text-[13px] text-ink-muted">Strategy: {results.search_strategy}</span>
          </div>

          {visiblePrecedents.length > 0 ? (
            <div className="flex flex-col gap-3">
              {visiblePrecedents.map(({ precedent, rank }) => (
                <PrecedentResultCard
                  key={precedent.document_id}
                  precedent={precedent}
                  rank={rank}
                  onViewDocument={handleViewDocument}
                  selected={selectedIds.has(precedent.document_id)}
                  onToggleSelected={toggleSelected}
                />
              ))}
            </div>
          ) : cohortFilter ? null : (
            <EmptyState
              title="No precedents found"
              titleAs="h2"
              description="Describe the facts in more detail or remove a filter."
              icon={Scale}
            />
          )}
        </div>
      )}

      {!results && !isLoading && !error && (
        <section className="mt-10 flex flex-col gap-3" aria-labelledby="precedent-examples">
          <h2 id="precedent-examples" className="text-base font-medium text-foreground">
            Try an example
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              'Odliczenie VAT od wydatków na samochód firmowy używany częściowo do celów prywatnych',
              'Tax treatment of cross-border services between EU member states',
              'Kary umowne jako koszt uzyskania przychodów w CIT',
              'Transfer pricing adjustments for related party transactions',
            ].map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setQuery(example)}
                className="rounded-lg border border-border bg-card p-4 text-left text-sm leading-6 text-foreground transition-[background-color,transform] duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.99] motion-reduce:transform-none"
              >
                {example}
              </button>
            ))}
          </div>
        </section>
      )}
    </PageContainer>
  );
}
