'use client';

import React, { useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

import { useAuth } from '@/contexts/AuthContext';
import { LoadingIndicator, Breadcrumb, PageContainer, ErrorCard } from '@/lib/styles/components';
import { KeyInformation } from '@/lib/styles/components/key-information';
import { buildFilterHref, decodeFilters } from '@/lib/extractions/use-extracted-data-filters';
import { matchedMetadataKeys } from '@/lib/extractions/filter-match';
import { BASE_FIELDS_ANCHOR } from '@/lib/extractions/document-href';

import { DocumentHeader } from './DocumentHeader';
import { RelatedDocuments } from './RelatedDocuments';
import { SummaryThesisSection } from './SummaryThesisSection';
import { AISummaryPanel } from './AISummaryPanel';
import { KeyPointsPanel } from './KeyPointsPanel';
import { DocumentBody } from './DocumentBody';
import { useDocument } from './useDocument';
import type { DocumentMetadata } from './types';

interface DocumentPageClientProps {
  documentId: string;
  initialMetadata: DocumentMetadata;
}

export function DocumentPageClient({
  documentId,
  initialMetadata,
}: DocumentPageClientProps): React.JSX.Element {
  const router = useRouter();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const queryFromSearch = searchParams.get("q");
  const filterBlobFromSearch = searchParams.get("f");
  const filtersFromSearch = useMemo(
    () => decodeFilters(filterBlobFromSearch),
    [filterBlobFromSearch],
  );

  // Breadcrumb back to /search/extractions: rebuilt from the same URL state
  // (filters, text query, page, NL question) so the user returns to the same
  // result set instead of a blank filter. Falls back to a bare
  // /search/extractions when nothing is present.
  const searchBreadcrumbHref = useMemo(() => {
    const rawPage = Number(searchParams.get("page"));
    const pageFromSearch = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : undefined;
    return buildFilterHref("/search/extractions", {
      filters: filtersFromSearch,
      textQuery: searchParams.get("q") ?? undefined,
      nlQuestion: searchParams.get("nl") ?? undefined,
      page: pageFromSearch,
    });
  }, [filtersFromSearch, searchParams]);

  const {
    authLoading,
    metadata,
    similarDocs,
    enrichedSimilarDocs,
    loading,
    error,
    htmlString,
    summaryResult,
    isSummarizing,
    summaryError,
    summaryType,
    setSummaryType,
    summaryLength,
    setSummaryLength,
    isSummaryPanelOpen,
    setIsSummaryPanelOpen,
    keyPointsResult,
    isExtractingKeyPoints,
    keyPointsError,
    isKeyPointsPanelOpen,
    setIsKeyPointsPanelOpen,
    canUseDocumentAI,
    fetchDocumentData,
    handleGenerateSummary,
    handleExtractKeyPoints,
  } = useDocument(documentId, initialMetadata);

  const formatDocumentType = (type: string): string =>
    type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

  // Helper function to format dates
  const formatDate = (dateStr: string | null | undefined): string | null => {
    if (!dateStr) return null;
    const cleanDateStr = typeof dateStr === 'string' ? dateStr.replace(/<[^>]*>/g, '') : dateStr;
    try {
      return new Date(cleanDateStr).toLocaleDateString(metadata?.language === 'pl' ? 'pl-PL' : 'en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch {
      return cleanDateStr;
    }
  };

  // Determine if HTML content is meaningfully present (not empty or error text)
  const hasHtmlContent = useMemo(() => {
    if (!htmlString) return false;
    const trimmed = htmlString.trim();
    // Check for empty or trivially short content (e.g. error messages from API)
    if (trimmed.length < 20) return false;
    // Check if it looks like actual HTML or document content
    return trimmed.includes('<') || trimmed.length > 100;
  }, [htmlString]);

  const highlightKeys = useMemo(
    () => (metadata ? matchedMetadataKeys(filtersFromSearch, metadata) : new Set<string>()),
    [filtersFromSearch, metadata],
  );

  if (loading) {
    return (
      <PageContainer width="screen" fillViewport className="py-8">
        <div className="flex h-[600px] items-center justify-center">
          <LoadingIndicator
            message="Loading the judgment…"
            variant="centered"
            size="lg"
          />
        </div>
      </PageContainer>
    );
  }

  if (error || !metadata) {
    return (
      <PageContainer width="screen" fillViewport className="py-8">
        <div className="w-full min-h-[calc(100vh-8rem)] flex items-center justify-center">
          <div className="w-full max-w-2xl px-6">
            <ErrorCard
              title="The judgment could not be loaded"
              message={error || 'No judgment with this ID was found'}
              onRetry={fetchDocumentData}
              retryLabel="Try again"
              secondaryAction={{
                label: 'Go back',
                onClick: () => router.back(),
                icon: ArrowLeft,
              }}
            />
          </div>
        </div>
      </PageContainer>
    );
  }

  // Derive display values for the header from metadata
  const headerTitle = metadata.title || metadata.document_number || 'Untitled judgment';
  const headerDocNumber = metadata.document_number && metadata.document_number !== metadata.title
    ? metadata.document_number
    : null;
  const headerDate = formatDate(metadata.date_issued || metadata.publication_date);
  const headerCourtName = metadata.court_name || null;
  // Map country code to jurisdiction label
  const jurisdictionLabel = metadata.country === 'PL' ? 'PL' : metadata.country === 'GB' ? 'UK' : metadata.country || null;
  const headerDocType = metadata.document_type ? formatDocumentType(metadata.document_type) : null;

  // Truncate title for breadcrumb display
  const breadcrumbTitle = metadata.document_number
    || (headerTitle.length > 60 ? headerTitle.substring(0, 57) + '…' : headerTitle);

  // Readers who arrive from an extracted-data filter see the matched fields
  // first; everyone else gets the judgment text first and the fields after it.
  const fieldsFirst = highlightKeys.size > 0;
  const allFields = (
    <KeyInformation
      metadata={metadata}
      layout="grid"
      showAll
      title="Extracted fields"
      id={BASE_FIELDS_ANCHOR}
      highlightKeys={highlightKeys}
      highlightCaption={
        highlightKeys.size > 0
          ? `${highlightKeys.size} field${highlightKeys.size === 1 ? '' : 's'} matched your filter`
          : undefined
      }
      className="scroll-mt-6 rounded-lg border-border bg-card"
    />
  );

  return (
    <>
      <div className="screen-only">
        <PageContainer width="standard" fillViewport>
          <Breadcrumb
            items={[
              {
                label: 'Search',
                href: searchBreadcrumbHref,
              },
              { label: breadcrumbTitle },
            ]}
          />

          <DocumentHeader
            metadata={metadata}
            queryFromSearch={queryFromSearch}
            headerTitle={headerTitle}
            headerDocNumber={headerDocNumber}
            headerDate={headerDate}
            headerCourtName={headerCourtName}
            jurisdictionLabel={jurisdictionLabel}
            headerDocType={headerDocType}
            documentId={documentId}
            signedIn={!!user}
          />

          {fieldsFirst && allFields}

          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] xl:gap-16">
            <article className="flex min-w-0 flex-col gap-8">
              <SummaryThesisSection
                metadata={metadata}
                queryFromSearch={queryFromSearch}
              />

              <DocumentBody
                hasHtmlContent={hasHtmlContent}
                htmlString={htmlString}
                metadata={metadata}
              />
            </article>

            <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
              <AISummaryPanel
                isSummaryPanelOpen={isSummaryPanelOpen}
                onToggle={() => setIsSummaryPanelOpen(!isSummaryPanelOpen)}
                authLoading={authLoading}
                canUseDocumentAI={canUseDocumentAI}
                summaryType={summaryType}
                onSummaryTypeChange={setSummaryType}
                summaryLength={summaryLength}
                onSummaryLengthChange={setSummaryLength}
                isSummarizing={isSummarizing}
                summaryError={summaryError}
                summaryResult={summaryResult}
                onGenerateSummary={handleGenerateSummary}
              />

              <KeyPointsPanel
                isKeyPointsPanelOpen={isKeyPointsPanelOpen}
                onToggle={() => setIsKeyPointsPanelOpen(!isKeyPointsPanelOpen)}
                authLoading={authLoading}
                canUseDocumentAI={canUseDocumentAI}
                isExtractingKeyPoints={isExtractingKeyPoints}
                keyPointsError={keyPointsError}
                keyPointsResult={keyPointsResult}
                onExtractKeyPoints={handleExtractKeyPoints}
              />

              <RelatedDocuments
                similarDocs={similarDocs}
                enrichedSimilarDocs={enrichedSimilarDocs}
                onNavigate={(href) => router.push(href)}
              />
            </aside>
          </div>

          {!fieldsFirst && allFields}
        </PageContainer>
      </div>
    </>
  );
}
