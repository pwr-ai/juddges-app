"use client";

import { Suspense, useEffect, useState, useMemo, useRef, useSyncExternalStore } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useSearchStore } from '@/lib/store/searchStore';
import { cn } from '@/lib/utils';
import { ArrowLeft } from 'lucide-react';
import {
 PageContainer,
 DocumentDialog,
 SearchFilters,
 VariantButton,
 SearchForm,
 SearchEmptyState,
 SearchResultsSection,
} from '@/lib/styles/components';
import { GuestLimitBanner } from '@/components/onboarding/GuestLimitBanner';
import { ZeroResultsEmptyState } from '@/components/search/ZeroResultsEmptyState';
import { SearchPageSkeleton } from '@/components/search/search-page-skeleton';
import { SearchErrorBoundary } from '@/components/errors/SearchErrorBoundary';
import { SaveSearchDialog } from '@/components/SaveSearchDialog';
import { useSearchResults } from '@/hooks/useSearchResults';
import { PreSearchFilters } from '@/components/search/PreSearchFilters';
import { useSearchAutocomplete } from '@/hooks/useSearchAutocomplete';
import { useSearchSuggestions } from '@/hooks/useSearchSuggestions';
import { useSearchUrlParams } from '@/hooks/useSearchUrlParams';
import { useLanguage } from '@/contexts/LanguageContext';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { SearchEngineSelector, ENGINE_RESULTS_KEY } from '@/components/search/v2/SearchEngineSelector';
import { SearchV2Panel } from '@/components/search/v2/SearchV2Panel';
import { Eyebrow } from '@/components/editorial';
import {
 CURATED_REASON_KEYS,
 ENGINE_PARAM,
 curatedOnlyReasons,
 curatedOnlyStateFromUrl,
 parseEngineParam,
 resolveEngine,
 type CuratedReason,
 type SearchEngine,
} from '@/lib/search/engine';

/**
 * Typing animation component for header text
 */
function TypingHeader({
 text,
 className,
 speed = 50
}: {
 text: string;
 className?: string;
 speed?: number;
}): React.JSX.Element {
 const [displayedText, setDisplayedText] = useState("");
 const indexRef = useRef(0);

 // Restart the animation when the text or speed changes (previous-value reset
 // during render; the interval below only ever sets state from a timer).
 const [prevTyping, setPrevTyping] = useState({ text, speed });
 if (prevTyping.text !== text || prevTyping.speed !== speed) {
 setPrevTyping({ text, speed });
 setDisplayedText("");
 }

 useEffect(() => {
 indexRef.current = 0;

 const interval = setInterval(() => {
 if (indexRef.current < text.length) {
 setDisplayedText(text.slice(0, indexRef.current + 1));
 indexRef.current += 1;
 } else {
 clearInterval(interval);
 }
 }, speed);

 return () => {
 clearInterval(interval);
 };
 }, [text, speed]);

 return (
 <h1 className={className}>
 {displayedText}
 {/* CSS-driven caret: no per-blink React re-render, self-cleans on unmount */}
 <span
 aria-hidden="true"
 className="inline-block w-0.5 h-[1.2em] bg-primary ml-1 align-middle animate-caret-blink"
 />
 </h1>
 );
}

// Hydration flag: false on the server and during hydration, true afterwards.
const subscribeNever = (): (() => void) => () => undefined;
const getClientTrue = (): boolean => true;
const getServerFalse = (): boolean => false;

function SearchPageContent(): React.JSX.Element | null {
 const router = useRouter();
 const pathname = usePathname();
 const { locale, t } = useLanguage();
 const mounted = useSyncExternalStore(subscribeNever, getClientTrue, getServerFalse);
 const [urlParamsProcessed, setUrlParamsProcessed] = useState(false);
 const searchInputRef = useRef<HTMLInputElement>(null);
 const [lastSearchMode, setLastSearchMode] = useState<"thinking" | "rabbit" | null>(null);
 const [hasPerformedSearch, setHasPerformedSearch] = useState(false);
 const [searchTimestamp, setSearchTimestamp] = useState<string>('');
 // Engine (#867): `full` (Weaviate v2, whole PL corpus) is the default for
 // signed-in users, `curated` (Supabase/Meili) for guests and for searches that
 // use curated-only features. Kept in `?engine=`; see lib/search/engine.ts.
 const searchParams = useSearchParams();
 const auth = useOptionalAuth();
 const signedIn = !!auth?.user;
 const authLoading = auth?.loading ?? false;
 const [engineChoice, setEngineChoice] = useState<SearchEngine | null>(null);
 const [autoCuratedReasons, setAutoCuratedReasons] = useState<CuratedReason[]>([]);
 const engine: SearchEngine = signedIn ? (engineChoice ?? 'full') : 'curated';
 const useV2 = engine === 'full';

 // Store state
 const filters = useSearchStore((state) => state.filters);
 const {
 query,
 setQuery,
 selectedLanguages,
 setSelectedLanguages,
 isSearching,
 setIsSearching,
 error,
 setError,
 showSaveAllPopover,
 setShowSaveAllPopover,
 selectedDoc,
 selectedChunks,
 searchType,
 setSearchType,
 searchMode,
 setSearchMode,
 baseFilters,
 setBaseFilter,
 resetBaseFilters,
 isDialogOpen,
 toggleFilter,
 setDateFilter,
 toggleCustomMetadataFilter,
 clearCustomMetadataFilter,
 resetFilters,
 getActiveFilterCount,
 closeDocumentDialog,
 currentPage,
 setCurrentPage,
 pageSize,
 setPageSize,
 searchMetadata,
 chunksCache,
 loadingChunks: loadingChunksRaw,
 setSearchMetadata,
 clearChunksCache,
 toggleDocumentSelection,
 selectAllDocuments,
 clearSelection,
 getSelectedDocumentCount,
 getFilteredMetadata,
 getFilteredMetadataCount,
 getAvailableFiltersFromMetadata,
 guestAllowance,
 } = useSearchStore();

 // Defensive: Convert Set to array if old cached version is loaded
 const loadingChunks = Array.isArray(loadingChunksRaw)
 ? loadingChunksRaw
 : Array.from(loadingChunksRaw as unknown as Set<string>);

 // Zustand store actions keep stable references across set() calls, so memoising
 // on `[getFilteredMetadata]` alone would freeze these on the first render's empty
 // state and never reflect new search results. Depend on the state slices they read.
 // Stable signature of the active filters. Changes iff filter contents change,
 // replacing the removed `filterVersion` counter as a remount key and memo dep.
 const filtersKey = useMemo(
   () =>
     JSON.stringify({
       keywords: Array.from(filters.keywords),
       legalConcepts: Array.from(filters.legalConcepts),
       issuingBodies: Array.from(filters.issuingBodies),
       languages: Array.from(filters.languages),
       jurisdictions: Array.from(filters.jurisdictions),
       courtLevels: Array.from(filters.courtLevels),
       legalDomains: Array.from(filters.legalDomains),
       customMetadata: filters.customMetadata,
       dateFrom: filters.dateFrom?.toISOString() ?? null,
       dateTo: filters.dateTo?.toISOString() ?? null,
     }),
   [filters]
 );

 const filteredMetadata = useMemo(
   () => getFilteredMetadata(),
   // eslint-disable-next-line react-hooks/exhaustive-deps
   [getFilteredMetadata, searchMetadata, filters]
 );

 const filteredCount = useMemo(
   () => getFilteredMetadataCount(),
   // eslint-disable-next-line react-hooks/exhaustive-deps
   [getFilteredMetadataCount, searchMetadata, filters]
 );

 const availableFilters = useMemo(
   () => getAvailableFiltersFromMetadata(),
   // eslint-disable-next-line react-hooks/exhaustive-deps
   [getAvailableFiltersFromMetadata, searchMetadata, filters]
 );

 const activeFilterCount = useMemo(
   () => getActiveFilterCount(),
   // eslint-disable-next-line react-hooks/exhaustive-deps
   [getActiveFilterCount, filters]
 );

 const computedTotalPages = useMemo(() => {
 return Math.ceil(filteredCount / pageSize);
 }, [filteredCount, pageSize]);

 const selectedCount = getSelectedDocumentCount();
 const {
 topicHits: autocompleteTopicHits,
 isLoading: isAutocompleteLoading,
 clearSuggestions,
 } = useSearchAutocomplete(query, {
 enabled: mounted && !isSearching,
 debounceMs: 250,
 minChars: 2,
 limit: 8,
 });

 // Corpus-derived phrase suggestions (issue #153). Complements topic chips.
 const { suggestionHits } = useSearchSuggestions(query, {
 enabled: mounted && !isSearching,
 debounceMs: 250,
 minChars: 2,
 limit: 6,
 });

 // Search results hook
 const {
 search,
 loadMore,
 isLoadingMore,
 paginationMetadata,
 cachedEstimatedTotal,
 convertMetadataToSearchDocument,
 fullDocumentsMapRef,
 isLimitedResults,
 } = useSearchResults();

 // URL params hook
 const { updateUrlParams, updatingUrlRef } = useSearchUrlParams({
 mounted,
 urlParamsProcessed,
 setUrlParamsProcessed,
 hasPerformedSearch,
 isSearching,
 // Only a signed-in choice goes into `?engine=`: a guest's link must not pin
 // a signed-in recipient to the curated engine.
 engine: signedIn ? (engineChoice ?? undefined) : undefined,
 });

 const liveCuratedReasons = useMemo(
 () =>
 curatedOnlyReasons({
 selectedLanguages,
 jurisdictions: filters.jurisdictions,
 baseFilters,
 customMetadata: filters.customMetadata,
 }),
 [selectedLanguages, filters.jurisdictions, filters.customMetadata, baseFilters]
 );

 // Resolve the engine once the session is known, so a signed-in user never
 // sees one engine flash before the other. Read from the URL itself (merged
 // with the persisted store), not from the store after the URL sync. Frozen
 // afterwards: clearing a filter never flips engines. `engineChoice !== null`
 // is the one-way latch (changeEngine only ever writes a non-null value).
 if (mounted && !authLoading && engineChoice === null) {
 const explicit = parseEngineParam(searchParams.get(ENGINE_PARAM));
 const reasons = curatedOnlyReasons(
 curatedOnlyStateFromUrl(searchParams, {
 selectedLanguages,
 jurisdictions: filters.jurisdictions,
 baseFilters,
 customMetadata: filters.customMetadata,
 })
 );
 const resolved = resolveEngine({ signedIn, explicit, reasons });
 setEngineChoice(resolved);
 if (signedIn && !explicit && resolved === 'curated') {
 setAutoCuratedReasons(reasons);
 }
 }

 const changeEngine = (next: SearchEngine): void => {
 setEngineChoice(next);
 setAutoCuratedReasons([]);
 const params = new URLSearchParams(window.location.search);
 params.set(ENGINE_PARAM, next);
 router.replace(`${pathname}?${params.toString()}`, { scroll: false });
 };

 // State hydration from localStorage is handled by the store's persist
 // middleware (#143) — no manual loadState()/useEffect race here anymore.

 // Set mounted to true after component mounts
 useEffect(() => {
 let timer: NodeJS.Timeout | null = null;
 const frame = requestAnimationFrame(() => {
 timer = setTimeout(() => {
 // Navigation complete
 }, 200);
 });

 return () => {
 if (timer) {
 clearTimeout(timer);
 }
 cancelAnimationFrame(frame);
 };
 }, []);

 // Hide footer when searching
 useEffect(() => {
 if (isSearching) {
 document.body.classList.add('search-loading');
 } else {
 document.body.classList.remove('search-loading');
 }

 return () => {
 document.body.classList.remove('search-loading');
 };
 }, [isSearching]);

 // Page reset on filter change is handled inside the store's filter actions
 // (they set currentPage: 1), so no separate effect is needed here.

 // Update URL when search parameters change
 useEffect(() => {
 if (!mounted || !urlParamsProcessed || updatingUrlRef.current || isSearching) return;
 updateUrlParams();
 }, [query, selectedLanguages, searchType, searchMode, baseFilters, updateUrlParams, mounted, urlParamsProcessed, isSearching, updatingUrlRef]);

 // Update URL when pagination changes
 useEffect(() => {
 if (!mounted || !urlParamsProcessed || updatingUrlRef.current || isSearching) return;
 updateUrlParams();
 }, [currentPage, pageSize, updateUrlParams, mounted, urlParamsProcessed, isSearching, updatingUrlRef]);

 // Update URL when filters change
 useEffect(() => {
 if (!mounted || !urlParamsProcessed || updatingUrlRef.current || isSearching) return;
 updateUrlParams();
 }, [filters, updateUrlParams, mounted, urlParamsProcessed, isSearching, updatingUrlRef]);

 const toggleLanguage = (language: string): void => {
 const currentSelected = useSearchStore.getState().selectedLanguages;
 const newSet = new Set(currentSelected);

 if (newSet.has(language)) {
 if (newSet.size === 1) return; // Block deselection of last language
 newSet.delete(language);
 } else {
 newSet.add(language);
 }

 setSelectedLanguages(newSet);
 };

 // Reset hasPerformedSearch when query is cleared. The local flag is reset
 // during render; `searchClearedCount` records each reset so the effect below
 // can clear the (external) store once per reset.
 const [searchClearedCount, setSearchClearedCount] = useState(0);
 if (!query.trim() && hasPerformedSearch) {
 setHasPerformedSearch(false);
 setSearchClearedCount((count) => count + 1);
 }

 useEffect(() => {
 if (searchClearedCount === 0) return;
 setError(null); // Also clear error when query is cleared
 setSearchMetadata([], 0, false); // Clear metadata
 }, [searchClearedCount, setError, setSearchMetadata]);

 // Auto-focus search input when user starts typing
 useEffect(() => {
 const handleKeyDown = (e: KeyboardEvent): void => {
 const target = e.target as HTMLElement;
 if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
 return;
 }

 if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
 searchInputRef.current?.focus();
 if (!query && searchInputRef.current) {
 setQuery(e.key);
 }
 }
 };

 window.addEventListener('keydown', handleKeyDown);
 return () => window.removeEventListener('keydown', handleKeyDown);
 }, [query, setQuery]);

 const handleSearch = async (
 overrideMode?: "thinking" | "rabbit",
 overrideQuery?: string,
 overrideLanguages?: string[]
 ): Promise<void> => {
 const queryToUse = overrideQuery || query;
 if (!queryToUse.trim()) {
 return Promise.resolve();
 }

 // Clear error when starting a new search
 setError(null);
 clearSuggestions();
 const modeToUse = overrideMode || searchType;
 setLastSearchMode(modeToUse);
 setHasPerformedSearch(true);
 // Track search timestamp for feedback context
 setSearchTimestamp(new Date().toISOString());

 await search(queryToUse, {
 overrideMode: modeToUse,
 overrideLanguages: overrideLanguages || Array.from(selectedLanguages),
 onComplete: () => {
 updateUrlParams(false, true);
 },
 });
 };


 const handleBack = (): void => {
 setQuery('');
 clearSuggestions();
 setSearchMetadata([], 0, false);
 clearChunksCache();
 fullDocumentsMapRef.current.clear();
 setError(null);
 setLastSearchMode(null);
 setHasPerformedSearch(false);
 setIsSearching(false);
 router.replace(pathname, { scroll: false });
 searchInputRef.current?.focus();
 };

 const searchContextParams = useMemo(() => ({
 searchQuery: query,
 searchMode: lastSearchMode || searchType,
 filters: {
 courts: Array.from(filters.issuingBodies || []),
 date_from: filters.dateFrom ? filters.dateFrom.toISOString().split('T')[0] : null,
 date_to: filters.dateTo ? filters.dateTo.toISOString().split('T')[0] : null,
 languages: Array.from(selectedLanguages),
 keywords: Array.from(filters.keywords || []),
 legal_concepts: Array.from(filters.legalConcepts || []),
 issuing_bodies: Array.from(filters.issuingBodies || []),
 },
 totalResults: searchMetadata.length,
 searchTimestamp: searchTimestamp,
 }), [query, lastSearchMode, searchType, filters, selectedLanguages, searchMetadata.length, searchTimestamp]);

 const showExpanded = searchMetadata.length === 0 && !error && !(query && hasPerformedSearch);

 // Until the client has hydrated we cannot read the persisted search state, so
 // render the search-page skeleton rather than a blank screen. The skeleton has
 // the same layout as the real page, so nothing jumps when it swaps in.
 if (!mounted || engineChoice === null) {
 return <SearchPageSkeleton />;
 }

 const reasonList = (reasons: readonly CuratedReason[]): string =>
 reasons.map((reason) => t(CURATED_REASON_KEYS[reason])).join(', ');
 const hintAction = (next: SearchEngine): React.JSX.Element => (
 <button
 type="button"
 onClick={() => changeEngine(next)}
 className="font-medium text-[color:var(--oxblood)] underline underline-offset-4"
 >
 {t(next === 'full' ? 'search.engineSwitchToFull' : 'search.engineSwitchToCurated')}
 </button>
 );
 const engineHint =
 engine === 'curated' && autoCuratedReasons.length > 0 ? (
 <p>
 {t('search.engineAutoCurated', { reasons: reasonList(autoCuratedReasons) })}{' '}
 {hintAction('full')}
 </p>
 ) : engine === 'full' && liveCuratedReasons.length > 0 ? (
 <p>
 {t('search.engineSuggestCurated', { reasons: reasonList(liveCuratedReasons) })}{' '}
 {hintAction('curated')}
 </p>
 ) : undefined;

 const engineSwitch = (
 <SearchEngineSelector
 value={engine}
 onChange={changeEngine}
 disabled={isSearching}
 fullUnavailable={!signedIn}
 hint={engineHint}
 />
 );

 return (
 <>
 <DocumentDialog
 isOpen={isDialogOpen}
 onClose={closeDocumentDialog}
 document={selectedDoc}
 chunks={selectedChunks}
 />

 <PageContainer width={showExpanded || useV2 ? 'compact' : 'full'} fillViewport={showExpanded && !useV2} className="py-6 relative z-10">
 {useV2 ? (
 <div className="w-full space-y-6">
 {engineSwitch}
 <SearchV2Panel initialQuery={query} onSubmitQuery={setQuery} />
 </div>
 ) : showExpanded ? (
 /* Expanded view - IMPROVED LAYOUT */
 <div className="flex flex-col items-center">
 <div className="w-full space-y-8">
 {/* Typing Animation Header */}
 <div className="w-full space-y-2">
 <TypingHeader
 text="Search legal documents with JuDDGES"
 className="text-3xl md:text-4xl font-bold leading-relaxed text-black text-center"
 />
 <p className="text-base md:text-lg text-muted-foreground text-center">
 Judgments and legal decisions in seconds.
 </p>
 </div>

 {engineSwitch}

 {/* PRIMARY ELEMENT: Search Input - Made more prominent */}
 <SearchForm
 ref={searchInputRef}
 query={query}
 setQuery={setQuery}
 searchType={searchType}
 setSearchType={setSearchType}
 selectedLanguages={selectedLanguages}
 toggleLanguage={toggleLanguage}
 setSelectedLanguages={setSelectedLanguages}
 isSearching={isSearching}
 hasResults={searchMetadata.length > 0}
 hasError={!!error}
 hasPerformedSearch={hasPerformedSearch}
 onSearch={handleSearch}
 autocompleteTopicHits={autocompleteTopicHits}
 isAutocompleteLoading={isAutocompleteLoading}
 suggestionHits={suggestionHits}
 currentLocale={locale}
 />

 <PreSearchFilters
 selectedLanguages={selectedLanguages}
 onToggleLanguage={(lang) => {
 toggleLanguage(lang);
 }}
 searchMode={searchMode}
 onChangeMode={(next) => {
 setSearchMode(next);
 }}
 dateFrom={filters.dateFrom}
 dateTo={filters.dateTo}
 onChangeDate={(field, value) => {
 setDateFilter(field, value);
 }}
 baseFilters={baseFilters}
 onChangeBaseFilter={(field, range) => {
 setBaseFilter(field, range);
 }}
 onResetBaseFilters={() => {
 resetBaseFilters();
 }}
 disabled={isSearching}
 />
 </div>
 </div>
 ) : (
 /* Results view with sidebar */
 <div className="flex flex-col gap-6 w-full"data-search-results>
 {/* Compact search bar at top - PRIMARY element first */}
 <div className="w-full space-y-4">
 {engineSwitch}
 {/* Search form - PRIMARY action */}
 <SearchForm
 ref={searchInputRef}
 query={query}
 setQuery={setQuery}
 searchType={searchType}
 setSearchType={setSearchType}
 selectedLanguages={selectedLanguages}
 toggleLanguage={toggleLanguage}
 setSelectedLanguages={setSelectedLanguages}
 isSearching={isSearching}
 hasResults={searchMetadata.length > 0}
 hasError={!!error}
 hasPerformedSearch={hasPerformedSearch}
 onSearch={handleSearch}
 autocompleteTopicHits={autocompleteTopicHits}
 isAutocompleteLoading={isAutocompleteLoading}
 suggestionHits={suggestionHits}
 currentLocale={locale}
 />

 <PreSearchFilters
 selectedLanguages={selectedLanguages}
 onToggleLanguage={(lang) => {
 toggleLanguage(lang);
 }}
 searchMode={searchMode}
 onChangeMode={(next) => {
 setSearchMode(next);
 }}
 dateFrom={filters.dateFrom}
 dateTo={filters.dateTo}
 onChangeDate={(field, value) => {
 setDateFilter(field, value);
 }}
 baseFilters={baseFilters}
 onChangeBaseFilter={(field, range) => {
 setBaseFilter(field, range);
 }}
 onResetBaseFilters={() => {
 resetBaseFilters();
 }}
 disabled={isSearching}
 />
 </div>

 <div className="flex flex-col lg:flex-row gap-8 overflow-x-hidden w-full">
 <div
 className={cn(
 'flex-1 min-w-0 overflow-hidden',
 ((searchMetadata.length === 0 && query && hasPerformedSearch) ||
 (error && error !== 'guest_limit_reached')) &&
 !isSearching &&
 'flex items-center justify-center'
 )}
 >
 {!((searchMetadata.length === 0 && query && hasPerformedSearch) ||
 (error && error !== 'guest_limit_reached')) && (
 <div className="flex items-center justify-between mb-4">
 <VariantButton intent="text" onClick={handleBack} icon={ArrowLeft}>
 Back
 </VariantButton>
 {query && <SaveSearchDialog />}
 </div>
 )}

 {searchMetadata.length > 0 && (
 <Eyebrow as="p" tone="oxblood" className="mb-3">
 {t(ENGINE_RESULTS_KEY.curated)}
 </Eyebrow>
 )}

 <GuestLimitBanner allowance={guestAllowance} />

 {isLimitedResults && !error && (
 <p role="status" className="mb-4 border-l-2 border-gold pl-3 text-sm text-ink-soft">
 {t('search.limitedResultsNotice')}
 </p>
 )}

 {error && error !== 'guest_limit_reached' && !isSearching && hasPerformedSearch ? (
 <SearchEmptyState
 error={true}
 errorKind={error}
 query={query}
 lastSearchMode={lastSearchMode}
 onBack={handleBack}
 onRetry={() => {
 setError(null);
 handleSearch();
 }}
 />
 ) : !error && searchMetadata.length === 0 && query && hasPerformedSearch ? (
 <ZeroResultsEmptyState
 query={query}
 activeFilters={[
  ...(filters.dateFrom ? [{ label: `From: ${filters.dateFrom.toLocaleDateString()}`, onClear: () => setDateFilter('dateFrom', undefined) }] : []),
  ...(filters.dateTo ? [{ label: `To: ${filters.dateTo.toLocaleDateString()}`, onClear: () => setDateFilter('dateTo', undefined) }] : []),
  ...Array.from(filters.keywords).map(kw => ({ label: `Keyword: ${kw}`, onClear: () => toggleFilter('keywords', kw) })),
  ...Array.from(filters.issuingBodies).map(body => ({ label: `Court: ${body}`, onClear: () => toggleFilter('issuingBodies', body) })),
 ]}
 onClearAllFilters={activeFilterCount > 0 ? resetFilters : undefined}
 onSampleQuery={(q) => {
  setQuery(q);
  handleSearch(undefined, q);
 }}
 />
 ) : (
 <SearchErrorBoundary>
 <SearchResultsSection
 filteredMetadata={filteredMetadata}
 filteredCount={filteredCount}
 activeFilterCount={activeFilterCount}
 searchMetadata={searchMetadata}
 chunksCache={chunksCache}
 loadingChunks={loadingChunks}
 selectedDocumentIds={
 useSearchStore.getState().selectedDocumentIds instanceof Set
 ? useSearchStore.getState().selectedDocumentIds
 : new Set(Array.from(useSearchStore.getState().selectedDocumentIds || []))
 }
 selectedCount={selectedCount}
 showSaveAllPopover={showSaveAllPopover}
 convertMetadataToSearchDocument={convertMetadataToSearchDocument}
 toggleDocumentSelection={toggleDocumentSelection}
 selectAllDocuments={selectAllDocuments}
 clearSelection={clearSelection}
 setShowSaveAllPopover={setShowSaveAllPopover}
 filtersKey={filtersKey}
 onLoadMore={loadMore}
 isLoadingMore={isLoadingMore}
 paginationMetadata={paginationMetadata}
 cachedEstimatedTotal={cachedEstimatedTotal}
 searchContextParams={searchContextParams}
 />
 </SearchErrorBoundary>
 )}
 </div>

 {/* Sidebar - facet filters, only when there are results */}
 {searchMetadata.length > 0 && (
 <div className="w-full lg:w-80 xl:w-96 flex-shrink-0">
 <div className="sticky top-4 space-y-4">
 <SearchFilters
 key={filtersKey}
 filters={filters}
 availableFilters={availableFilters}
 onFilterToggle={toggleFilter}
 onDateChange={setDateFilter}
 onResetFilters={resetFilters}
 activeFilterCount={activeFilterCount}
 searchResults={{ documents: searchMetadata.map(m => ({
 keywords: m.keywords,
 language: m.language,
 jurisdiction: m.jurisdiction,
 court_level: m.court_level,
 legal_domain: m.legal_domain,
 custom_metadata: m.custom_metadata,
 })) }}
 onCustomMetadataToggle={toggleCustomMetadataFilter}
 onClearCustomMetadata={clearCustomMetadataFilter}
 />
 </div>
 </div>
 )}
 </div>
 </div>
 )}
 </PageContainer>
 </>
 );
 }

export default function SearchPage(): React.JSX.Element {
 return (
 <Suspense fallback={<SearchPageSkeleton />}>
 <SearchPageContent />
 </Suspense>
 );
}
