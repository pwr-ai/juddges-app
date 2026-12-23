'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Search, Loader2, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { searchJudges } from '@/lib/api/judge-fingerprint';
import type { JudgeSearchResult } from '@/types/judge-fingerprint';
import { useTranslation } from '@/contexts/LanguageContext';

interface JudgeSearchProps {
  /** Currently selected judge names */
  selectedJudges: string[];
  /** Called when a judge is added to selection */
  onSelectJudge: (name: string) => void;
  /** Called when a judge is removed from selection */
  onRemoveJudge: (name: string) => void;
  /** Maximum number of judges that can be selected */
  maxSelections?: number;
}

/** Debounce hook for search input */
function useDebounce(value: string, delay: number): string {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debouncedValue;
}

export function JudgeSearch({
  selectedJudges,
  onSelectJudge,
  onRemoveJudge,
  maxSelections = 3,
}: JudgeSearchProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const debouncedQuery = useDebounce(query, 300);

  // Fetch search results when the debounced query changes
  const { data, isLoading } = useQuery({
    queryKey: ['judge-search', debouncedQuery],
    queryFn: () => searchJudges(debouncedQuery),
    enabled: debouncedQuery.length >= 2,
    staleTime: 30_000,
  });

  // Filter out already-selected judges from the dropdown
  const filteredResults: JudgeSearchResult[] = (data?.judges ?? []).filter(
    (j) => !selectedJudges.includes(j.name)
  );

  const handleSelect = useCallback(
    (name: string) => {
      if (selectedJudges.length >= maxSelections) return;
      onSelectJudge(name);
      setQuery('');
      setIsDropdownOpen(false);
      inputRef.current?.focus();
    },
    [selectedJudges, maxSelections, onSelectJudge]
  );

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const canAddMore = selectedJudges.length < maxSelections;
  const showDropdown = isDropdownOpen && debouncedQuery.length >= 2;

  return (
    <div className="flex flex-col gap-3">
      <div ref={containerRef} className="relative">
        <div className="flex h-10 items-center gap-2 rounded-md border border-input bg-card px-3 transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
          {isLoading ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-ink-muted" aria-hidden />
          ) : (
            <Search className="size-4 shrink-0 text-ink-muted" aria-hidden />
          )}
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls="judge-search-results"
            aria-label={t('judgeFingerprint.searchLabel')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsDropdownOpen(true);
            }}
            onFocus={() => {
              if (debouncedQuery.length >= 2) setIsDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setIsDropdownOpen(false);
            }}
            placeholder={
              canAddMore
                ? t('judgeFingerprint.searchPlaceholder')
                : t('judgeFingerprint.searchMaxReached', { max: maxSelections })
            }
            disabled={!canAddMore}
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-ink-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        <div
          id="judge-search-results"
          role="listbox"
          data-open={showDropdown ? 'true' : 'false'}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 origin-top overflow-auto rounded-md border border-border bg-popover p-1 shadow-md transition-[opacity,transform] duration-200 ease-out-editorial data-[open=false]:pointer-events-none data-[open=false]:-translate-y-1 data-[open=false]:scale-[0.98] data-[open=false]:opacity-0 motion-reduce:transition-none"
        >
          {showDropdown && isLoading && (
            <div className="flex h-9 items-center gap-2 px-2 text-sm text-ink-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {t('judgeFingerprint.searching')}
            </div>
          )}

          {showDropdown && !isLoading && filteredResults.length === 0 && (
            <div className="flex h-9 items-center px-2 text-sm text-ink-muted">
              {t('judgeFingerprint.noResults', { query: debouncedQuery })}
            </div>
          )}

          {showDropdown &&
            !isLoading &&
            filteredResults.map((judge) => (
              <button
                key={judge.name}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => handleSelect(judge.name)}
                className="flex h-9 w-full items-center justify-between gap-3 rounded-sm px-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none active:bg-muted"
              >
                <span className="truncate text-foreground">{judge.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                  {t('judgeFingerprint.caseCount', { count: judge.case_count })}
                </span>
              </button>
            ))}
        </div>
      </div>

      {selectedJudges.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {selectedJudges.map((name) => (
            <li
              key={name}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-muted pl-2.5 pr-1 text-sm text-foreground"
            >
              <span className="max-w-[16rem] truncate">{name}</span>
              <button
                type="button"
                onClick={() => onRemoveJudge(name)}
                className="flex size-6 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-card hover:text-foreground active:bg-card"
                aria-label={t('judgeFingerprint.removeJudge', { name })}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-ink-muted">
        {t('judgeFingerprint.searchHint', { max: maxSelections })}
      </p>
    </div>
  );
}
