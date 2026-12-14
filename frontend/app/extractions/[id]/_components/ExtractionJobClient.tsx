"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
 EmptyState,
 VariantButton,
 PageContainer,
 SearchableDropdownButton,
} from "@/lib/styles/components";
import { StatusBadge, EditorialPagination } from "@/components/editorial";
import { cn } from "@/lib/utils";
import { DocumentExtractionResult, DocumentProcessingStatus } from "@/types/search";
import {
 ArrowLeft,
 CheckCircle2,
 XCircle,
 RefreshCw,
 Database,
 FileText,
 Code,
 Printer,
 FileCode,
 ExternalLink,
 FolderOpen,
 Table2,
 LayoutList,
 History,
 Download,
} from "lucide-react";
import Link from "next/link";
import { ExtractionDataViewer } from "@/lib/styles/components/extraction";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cleanDocumentIdForUrl } from "@/lib/document-utils";
import { ExtractionResultsTable } from "@/components/extraction-results-table";
import { logger } from "@/lib/logger";
import { EditorialCard } from "@/components/editorial";
import {
 isTerminalExtractionStatus,
 mergeExtractionJobUpdate,
 normalizeExtractionJobPayload,
 normalizeExtractionResultsPage,
 type ExtractionJobResponse,
 type ExtractionResultsPage,
 type ExtractionJobSnapshot,
} from "@/lib/extractions/detail-contract";
import"../print.css";

/**
 * Flattens nested object for table display
 * Converts nested objects like { a: { b: 1 } } to {"a.b": 1 }
 */
function flattenObject(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
 const result: Record<string, unknown> = {};

 for (const [key, value] of Object.entries(obj)) {
 const newKey = prefix ? `${prefix}.${key}` : key;

 if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
 Object.assign(result, flattenObject(value as Record<string, unknown>, newKey));
 } else if (Array.isArray(value)) {
 // Convert arrays to comma-separated strings for simple arrays
 // or JSON string for complex arrays
 if (value.length > 0 && typeof value[0] === 'object') {
 result[newKey] = JSON.stringify(value);
 } else {
 result[newKey] = value.join(', ');
 }
 } else {
 result[newKey] = value;
 }
 }

 return result;
}

export const dynamic = 'force-dynamic';

// Notice cards — oxblood rule for errors, gold rule for warnings
const NOTICE_ERROR = "mb-0 border-l-2 border-l-oxblood";
const NOTICE_WARN = "mb-0 border-l-2 border-l-gold";
const TAB_LIST = "h-9 rounded-none border border-rule bg-parchment-deep p-0.5";
const TAB_TRIGGER = "flex items-center gap-2 rounded-none px-3 data-[state=active]:bg-parchment data-[state=active]:text-ink data-[state=active]:shadow-none";
interface ExtractionJobClientProps {
 jobId: string;
 initialJob: ExtractionJobSnapshot;
}

interface PollError {
 status: number;
 message: string;
}

const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS = 10_000;
const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

type ResultsFilter = 'completed' | 'failed';

/** A results page plus the filter it was fetched for, so a stale page is never shown under the wrong tab. */
interface LoadedResultsPage extends ExtractionResultsPage {
 forFilter: ResultsFilter;
}

interface ResultsError {
 status: number;
 message: string;
}

const EXPORT_LINK = "inline-flex items-center gap-2 px-3 py-2 text-xs font-mono font-medium rounded-none border border-rule bg-parchment text-ink hover:bg-parchment-deep focus:outline-none focus:border-ink";

export function ExtractionJobClient({ jobId, initialJob }: ExtractionJobClientProps) {
 const router = useRouter();
 const [jobData, setJobData] = useState<ExtractionJobResponse>({
 ...initialJob,
 results: [],
 });
 const [pollError, setPollError] = useState<PollError | null>(null);
 const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
 const [resultsView, setResultsView] = useState<'document' | 'table'>('table');
 const [viewMode, setViewMode] = useState<'formatted' | 'json'>('formatted');
 const [resultsFilter, setResultsFilter] = useState<ResultsFilter>('completed');
 const [page, setPage] = useState(1);
 const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
 const [loadedPage, setLoadedPage] = useState<LoadedResultsPage | null>(null);
 // Job-wide counters from the latest page response; they survive tab switches
 // so the tab labels and the header do not flicker while a page loads.
 const [jobCounts, setJobCounts] = useState<{ completed: number; failed: number; total: number } | null>(null);
 const [resultsLoading, setResultsLoading] = useState(true);
 const [resultsError, setResultsError] = useState<ResultsError | null>(null);
 const [retryToken, setRetryToken] = useState(0);
 const userPickedFilter = useRef(false);

 // Only the rows of the page on screen are ever held. A stale page (fetched
 // for the other tab) counts as empty until its replacement arrives.
 const pageResults = useMemo<DocumentExtractionResult[]>(
 () => (loadedPage && loadedPage.forFilter === resultsFilter ? loadedPage.results : []),
 [loadedPage, resultsFilter]
 );
 const filteredTotal =
 loadedPage && loadedPage.forFilter === resultsFilter ? loadedPage.filtered_total : 0;
 const selectedResult = pageResults.find(
 (result) => result.document_id === selectedResultId
 ) ?? null;

 // Update document title when a specific document is selected
 useEffect(() => {
 if (selectedResult && jobData) {
 const docName = selectedResult.document_id;
 const schema = jobData.schema_name || '';
 const dateStr = new Date().toLocaleDateString();
 document.title = `${docName} ${schema} ${dateStr}`;
 }
 }, [selectedResult, jobData]);

 // Load full results once, then continue polling only while the job is live.
 useEffect(() => {
 let active = true;
 let currentStatus = initialJob.status;
 let pollTimer: number | undefined;
 let requestTimeout: number | undefined;
 let requestController: AbortController | undefined;

 const schedulePoll = () => {
 if (!active || isTerminalExtractionStatus(currentStatus)) return;
 pollTimer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
 };

 const poll = async () => {
 let timedOut = false;
 requestController = new AbortController();
 requestTimeout = window.setTimeout(() => {
 timedOut = true;
 requestController?.abort();
 }, POLL_TIMEOUT_MS);
 try {
 const response = await fetch(`/api/extractions?job_id=${jobId}`, {
 method: "GET",
 headers: { Accept: "application/json" },
 cache: "no-store",
 signal: requestController.signal,
 });
 const payload: unknown = await response.json().catch(() => null);
 if (!response.ok) {
 const errorPayload = payload as Record<string, unknown> | null;
 const message =
 (typeof errorPayload?.message === "string" && errorPayload.message) ||
 (typeof errorPayload?.error === "string" && errorPayload.error) ||
 `Extraction service failed with status ${response.status}`;
 throw Object.assign(new Error(message), { status: response.status });
 }
 const nextJob = normalizeExtractionJobPayload(payload, jobId);
 if (!nextJob) {
 throw Object.assign(new Error("The extraction service returned malformed data."), {
 status: 502,
 });
 }
 if (!active) return;
 setJobData((currentJob) => {
 // Merge, never replace: a response that omits schema_name must not blank
 // the schema row the page is already showing (#524).
 const mergedJob = mergeExtractionJobUpdate(currentJob, nextJob);
 currentStatus = mergedJob.status;
 return mergedJob;
 });
 setPollError(null);
 } catch (error) {
 if (!active) return;
 const status =
 timedOut ? 504 :
 typeof error === "object" && error !== null && "status" in error &&
 typeof error.status === "number" ? error.status : 503;
 const message = timedOut
 ? "The extraction service timed out. Please try again."
 : error instanceof Error
 ? error.message
 : "The extraction service is unavailable.";
 logger.error("Error refreshing extraction job: ", error);
 setPollError({ status, message });
 } finally {
 if (requestTimeout !== undefined) window.clearTimeout(requestTimeout);
 requestTimeout = undefined;
 requestController = undefined;
 }
 schedulePoll();
 };
 void poll();
 return () => {
 active = false;
 if (pollTimer !== undefined) window.clearTimeout(pollTimer);
 if (requestTimeout !== undefined) window.clearTimeout(requestTimeout);
 requestController?.abort();
 };
 }, [initialJob.status, jobId]);

 // Re-fetch the visible page when the user navigates, and when the job moves:
 // results grow while it runs (completed count changes) and the final set is
 // settled once it turns terminal.
 const jobIsTerminal = isTerminalExtractionStatus(jobData.status);
 const progressCompleted = jobData.progress?.completed ?? null;
 // Flag the table busy in the same render in which a fetch input changes, so
 // the old rows never show as settled while the replacement request starts.
 const resultsFetchKey = JSON.stringify([
 jobId, page, pageSize, resultsFilter, jobIsTerminal, progressCompleted, retryToken,
 ]);
 const [prevResultsFetchKey, setPrevResultsFetchKey] = useState(resultsFetchKey);
 if (resultsFetchKey !== prevResultsFetchKey) {
 setPrevResultsFetchKey(resultsFetchKey);
 setResultsLoading(true);
 }
 useEffect(() => {
 let active = true;
 const controller = new AbortController();
 const query = new URLSearchParams({
 offset: String((page - 1) * pageSize),
 limit: String(pageSize),
 status: resultsFilter,
 });
 const load = async () => {
 try {
 const response = await fetch(`/api/extractions/${jobId}/results?${query}`, {
 method: "GET",
 headers: { Accept: "application/json" },
 cache: "no-store",
 signal: controller.signal,
 });
 const payload: unknown = await response.json().catch(() => null);
 if (!response.ok) {
 const errorPayload = payload as Record<string, unknown> | null;
 const message =
 (typeof errorPayload?.message === "string" && errorPayload.message) ||
 (typeof errorPayload?.error === "string" && errorPayload.error) ||
 `Results request failed with status ${response.status}`;
 throw Object.assign(new Error(message), { status: response.status });
 }
 const nextPage = normalizeExtractionResultsPage(payload);
 if (!nextPage) {
 throw Object.assign(new Error("The extraction service returned malformed results."), {
 status: 502,
 });
 }
 if (!active) return;
 setLoadedPage({ ...nextPage, forFilter: resultsFilter });
 setJobCounts({
 completed: nextPage.counts.completed,
 failed: nextPage.counts.failed,
 total: nextPage.total,
 });
 setResultsError(null);
 // A job that produced only failures has nothing under the default tab.
 if (
 !userPickedFilter.current &&
 nextPage.counts.completed === 0 &&
 nextPage.counts.failed > 0
 ) {
 setResultsFilter('failed');
 }
 // Results can shrink under a resumed job; land on the last real page.
 // An empty filter lands on page 1 rather than an empty page N.
 if (nextPage.results.length === 0 && page > 1) {
 setPage(Math.max(1, Math.ceil(nextPage.filtered_total / pageSize)));
 }
 } catch (error) {
 if (!active || (error instanceof Error && error.name === 'AbortError')) return;
 const status =
 typeof error === "object" && error !== null && "status" in error &&
 typeof error.status === "number" ? error.status : 503;
 logger.error("Error loading extraction results page: ", error);
 setResultsError({
 status,
 message: error instanceof Error ? error.message : "The extraction service is unavailable.",
 });
 } finally {
 if (active) setResultsLoading(false);
 }
 };
 void load();
 return () => {
 active = false;
 controller.abort();
 };
 }, [jobId, page, pageSize, resultsFilter, jobIsTerminal, progressCompleted, retryToken]);

 useEffect(() => {
 const dateStr = new Date().toLocaleDateString();
 document.title = `${jobData.collection_name || ''} ${jobData.schema_name || ''} ${dateStr}`.trim();
 }, [jobData.collection_name, jobData.schema_name]);

 const normalizeStatus = (status: string | DocumentProcessingStatus): string => {
 if (typeof status === 'string') {
 return status.toLowerCase().trim();
 }
 return status;
 };

 // Header counters come from the job-wide counts, not from the rows on screen.
 const processedCount = jobCounts?.completed ?? jobData.progress?.completed ?? 0;
 const failedCount = jobCounts?.failed ?? 0;
 const totalResults = Math.max(jobCounts?.total ?? 0, jobData.progress?.total ?? 0);

 // Job-level status collapsed onto the shared tone keys; raw backend spellings
 // (SUCCESS, FAILURE, REVOKED, QUEUED) would otherwise fall through to ink.
 const jobStatusKey = (() => {
 const raw = jobData.status?.toLowerCase() ?? '';
 if (['completed', 'success', 'partially_completed'].includes(raw)) return 'completed';
 if (['failed', 'failure', 'cancelled', 'revoked'].includes(raw)) return 'failed';
 if (['pending', 'queued'].includes(raw)) return 'pending';
 return 'processing';
 })();

 // `attempts` counts worker claims on this job, so anything above 1 means a
 // worker died or was restarted mid-run and a later one picked the job back
 // up. Documents already recorded COMPLETED are skipped on that second pass,
 // so the user needs to be told this is recovery, not a failure (#579).
 const resumedAttempts =
 typeof jobData.attempts === "number" && jobData.attempts > 1
 ? jobData.attempts
 : null;
 const resumeProgress = jobData.progress ?? null;

 // Table data: flatten the current page's rows and derive columns from them
 const tableData = useMemo(() => {
 if (pageResults.length === 0 || resultsFilter !== 'completed') {
 return { columns: [], rows: [] };
 }

 const columnSet = new Set<string>();
 const rows: Array<{ document_id: string; status: string; data: Record<string, unknown> }> = [];

 pageResults.forEach((result) => {
 if (!result.extracted_data) return;

 const flattened = flattenObject(result.extracted_data);
 Object.keys(flattened).forEach((key) => columnSet.add(key));

 rows.push({
 document_id: result.document_id,
 status: result.status,
 data: flattened,
 });
 });

 const columns = Array.from(columnSet).sort();

 return { columns, rows };
 }, [pageResults, resultsFilter]);

 // Keep a selection that lives on the current page; otherwise pick its first row
 const [prevPageResults, setPrevPageResults] = useState(pageResults);
 if (pageResults !== prevPageResults) {
 setPrevPageResults(pageResults);
 if (!selectedResult && pageResults.length > 0) {
 setSelectedResultId(pageResults[0].document_id);
 }
 }

 // Get status badge for a result
 const getStatusBadge = (result: DocumentExtractionResult) => {
 const status = normalizeStatus(result.status);
 if (status === DocumentProcessingStatus.COMPLETED || status === 'completed' || status === 'success') {
 return { label: 'Completed', icon: CheckCircle2 };
 }
 if (status === DocumentProcessingStatus.FAILED || status === 'failed' || status === 'failure') {
 return { label: 'Failed', icon: XCircle };
 }
 return { label: 'In Progress', icon: RefreshCw };
 };

 // Create document options for selector
 const documentOptions = pageResults.map((result, index) => {
 const statusInfo = getStatusBadge(result);
 const status = normalizeStatus(result.status);
 const isFailed = status === DocumentProcessingStatus.FAILED || status === 'failed' || status === 'failure';

 let description = result.completed_at
 ? `Completed: ${new Date(result.completed_at).toLocaleString()}`
 : result.started_at
 ? `Started: ${new Date(result.started_at).toLocaleString()}`
 : 'Pending';

 // Add error message to description for failed documents
 if (isFailed && result.error_message) {
 description = `Failed: ${result.error_message}`;
 }

 return {
 value: result.document_id || `doc-${index}`,
 label: result.document_id || `Document ${index + 1}`,
 description,
 badge: statusInfo.label,
 };
 });

 // Get selected document result
 const selectedDocumentId = selectedResult?.document_id;
 const handleDocumentChange = (documentId: string) => {
 const result = pageResults.find(r => r.document_id === documentId);
 setSelectedResultId(result?.document_id ?? null);
 };

 // Handler for viewing the document
 const handleViewDocument = () => {
 if (selectedDocumentId) {
 const cleanedId = cleanDocumentIdForUrl(selectedDocumentId);
 window.open(`/documents/${cleanedId}`, '_blank');
 }
 };

 // Main job details view
 return (
 <PageContainer fillViewport={true}>
 {pollError && (
 <EditorialCard flat className={cn(NOTICE_ERROR, "mb-6")}>
 <div className="flex items-start gap-3" role="alert">
 <XCircle className="h-5 w-5 text-oxblood flex-shrink-0 mt-0.5" />
 <div>
 <h2 className="font-semibold text-ink">
 Extraction service error ({pollError.status})
 </h2>
 <p className="text-sm text-ink-soft">{pollError.message}</p>
 <p className="mt-1 text-xs text-ink-soft">
 The last verified job data remains visible while the service recovers.
 </p>
 </div>
 </div>
 </EditorialCard>
 )}
 {/* Back button */}
 <div className="flex items-center gap-4 mb-6 print:hidden">
 <VariantButton intent="secondary"
 icon={ArrowLeft}
 onClick={() => router.push('/extractions')}
 >
 Back to Extractions
 </VariantButton>
 </div>

 <div className="space-y-4">
 {resumedAttempts !== null && (
 <EditorialCard flat className={NOTICE_WARN}>
 <div className="flex items-start gap-3" role="status">
 <History className="h-5 w-5 text-gold flex-shrink-0 mt-0.5" />
 <div>
 <h2 className="font-semibold text-ink">
 This job was interrupted and resumed
 </h2>
 <p className="text-sm text-ink-soft">
 {resumeProgress
 ? `Documents already finished were not re-processed. ${resumeProgress.completed} of ${resumeProgress.total} documents are complete.`
 : "Documents already finished were not re-processed."}
 </p>
 <p className="mt-1 text-xs text-ink-soft">
 Attempt {resumedAttempts}.
 </p>
 </div>
 </div>
 </EditorialCard>
 )}
        <EditorialCard>
          <h2 className="editorial-display text-lg text-ink mb-4">
            {jobData.created_at
              ? `Extraction - ${new Date(jobData.created_at).toLocaleString()}`
              : 'Extraction'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Job ID and Processed Documents - full width row */}
            <div className="md:col-span-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-ink-soft uppercase tracking-wider">Job ID</div>
                  <div className="font-mono text-sm break-all text-ink">{jobId}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-mono text-ink-soft uppercase tracking-wider">Processed Documents</div>
                  <div className="text-sm text-ink">
                    {processedCount} / {totalResults}
                    {failedCount > 0 && (
                      <span className="text-oxblood ml-2">
                        ({failedCount} failed)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Schema Name */}
            {jobData.schema_name && (
              <div className="space-y-1">
                <div className="text-xs font-mono text-ink-soft uppercase tracking-wider">Schema</div>
                <div className="flex items-center gap-1.5 text-sm">
                  <Database className="h-4 w-4 text-ink-soft" />
                  {jobData.schema_id ? (
                    <Link
                      href={`/schemas/${jobData.schema_id}`}
                      className="text-oxblood hover:underline flex items-center gap-1"
                    >
                      {jobData.schema_name}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  ) : (
                    <span className="text-ink">{jobData.schema_name}</span>
                  )}
                </div>
              </div>
            )}

            {/* Collection Name */}
            {jobData.collection_name && (
              <div className="space-y-1">
                <div className="text-xs font-mono text-ink-soft uppercase tracking-wider">Collection</div>
                <div className="flex items-center gap-1.5 text-sm">
                  <FolderOpen className="h-4 w-4 text-ink-soft" />
                  {jobData.collection_id ? (
                    <Link
                      href={`/collections/${jobData.collection_id}`}
                      className="text-oxblood hover:underline flex items-center gap-1"
                    >
                      {jobData.collection_name}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  ) : (
                    <span className="text-ink">{jobData.collection_name}</span>
                  )}
                </div>
              </div>
            )}

            {/* Status */}
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-soft uppercase tracking-wider">Status</div>
              <StatusBadge
                status={jobStatusKey}
                label={jobData.status.charAt(0).toUpperCase() + jobData.status.slice(1)}
                className="w-fit"
              />
            </div>

            {/* Completion Time */}
            {jobData.updated_at && (
              <div className="space-y-1">
                <div className="text-xs font-mono text-ink-soft uppercase tracking-wider">
                  {jobData.status === 'completed' ? 'Completed' : 'Last Updated'}
                </div>
                <div className="text-sm text-ink">{new Date(jobData.updated_at).toLocaleString()}</div>
              </div>
            )}
          </div>
        </EditorialCard>

 </div>

 {/* Results scope: completed vs failed, each paged from the server */}
 {jobCounts && jobCounts.completed + jobCounts.failed > 0 && (
 <div className="flex items-center justify-between mb-4 print:hidden">
 <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
 Results
 </div>
 <Tabs
 value={resultsFilter}
 onValueChange={(v) => {
 userPickedFilter.current = true;
 setResultsFilter(v as ResultsFilter);
 setPage(1);
 setSelectedResultId(null);
 }}
 >
 <TabsList className={TAB_LIST}>
 <TabsTrigger value="completed" className={TAB_TRIGGER}>
 <CheckCircle2 className="h-4 w-4"/>
 Completed ({jobCounts.completed})
 </TabsTrigger>
 <TabsTrigger value="failed" className={TAB_TRIGGER}>
 <XCircle className="h-4 w-4"/>
 Failed ({jobCounts.failed})
 </TabsTrigger>
 </TabsList>
 </Tabs>
 </div>
 )}

 {resultsError && (
 <EditorialCard flat className={cn(NOTICE_ERROR, "mb-6")}>
 <div className="flex items-start gap-3" role="alert">
 <XCircle className="h-5 w-5 text-oxblood flex-shrink-0 mt-0.5" />
 <div className="flex-1">
 <h2 className="font-semibold text-ink">
 Could not load results ({resultsError.status})
 </h2>
 <p className="text-sm text-ink-soft">{resultsError.message}</p>
 </div>
 <VariantButton intent="secondary" size="sm" onClick={() => setRetryToken((n) => n + 1)}>
 Retry
 </VariantButton>
 </div>
 </EditorialCard>
 )}

 {/* View Toggle */}
 {resultsFilter === 'completed' && (jobCounts?.completed ?? 0) > 0 && (
 <div className="flex items-center justify-between mb-6 print:hidden">
 <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
 Results View
 </div>
 <div className="flex items-center gap-2">
 <Tabs value={resultsView} onValueChange={(v) => setResultsView(v as 'document' | 'table')}>
 <TabsList className={TAB_LIST}>
 <TabsTrigger
 value="table"
 className={TAB_TRIGGER}
 >
 <Table2 className="h-4 w-4"/>
 Table
 </TabsTrigger>
 <TabsTrigger
 value="document"
 className={TAB_TRIGGER}
 >
 <LayoutList className="h-4 w-4"/>
 Document
 </TabsTrigger>
 </TabsList>
 </Tabs>
 </div>
 </div>
 )}

 {/* Table View */}
 {resultsFilter === 'completed' && resultsView === 'table' && (jobCounts?.completed ?? 0) > 0 && (
 <div className="mb-6 print:hidden" aria-busy={resultsLoading}>
 <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
 <div className="text-sm font-mono text-muted-foreground">
 {filteredTotal} {filteredTotal === 1 ? 'result' : 'results'}
 </div>
 {/* Server-side export: the table only ever holds one page, so its own
 export would silently drop every other page. */}
 <div className="flex items-center gap-2">
 <span className="text-xs font-mono text-ink-soft">Export all results</span>
 <a
 href={`/api/extractions/${jobId}/export?format=xlsx`}
 download
 className={EXPORT_LINK}
 >
 <Download className="h-4 w-4" />
 Excel (.xlsx)
 </a>
 <a
 href={`/api/extractions/${jobId}/export?format=csv`}
 download
 className={EXPORT_LINK}
 >
 <Download className="h-4 w-4" />
 CSV (.csv)
 </a>
 </div>
 </div>
 <div className={cn(resultsLoading && "opacity-60 transition-opacity")}>
 <ExtractionResultsTable
 columns={tableData.columns}
 rows={tableData.rows}
 pageSize={pageSize}
 pageSizeOptions={PAGE_SIZE_OPTIONS}
 serverPagination={{
 page,
 pageSize,
 total: filteredTotal,
 onPageChange: setPage,
 onPageSizeChange: (size) => {
 setPageSize(size);
 setPage(1);
 },
 }}
 onDocumentClick={(documentId) => {
 const cleanedId = cleanDocumentIdForUrl(documentId);
 window.open(`/documents/${cleanedId}`, '_blank');
 }}
 onRowClick={(row) => {
 const result = pageResults.find(r => r.document_id === row.document_id);
 if (result) {
 setSelectedResultId(result.document_id);
 setResultsView('document');
 }
 }}
 emptyMessage={resultsLoading ? "Loading results..." : "No completed extraction results"}
 exportOptions={{ enabled: false }}
 />
 </div>
 </div>
 )}

 {/* Document View: Document Selector */}
 {resultsFilter === 'completed' && resultsView === 'document' && (
 <div className="mb-6 print:hidden space-y-1">
 <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
 Document ({pageResults.length} on this page of {filteredTotal})
 </div>
 <div className="flex items-center gap-3">
 <div className="flex-1">
 <SearchableDropdownButton
 icon={<FileCode size={16} />}
 label="Select a document"
 value={selectedDocumentId || ""}
 options={documentOptions}
 onChange={handleDocumentChange}
 searchPlaceholder="Search documents on this page..."
 />
 </div>
 {selectedDocumentId && (
 <VariantButton intent="secondary"
 icon={ExternalLink}
 onClick={handleViewDocument}
 >
 View Document
 </VariantButton>
 )}
 </div>
 </div>
 )}

 {/* Failed documents: one server page at a time */}
 {resultsFilter === 'failed' && (jobCounts?.failed ?? 0) > 0 && (
 <div className="mb-6" aria-busy={resultsLoading}>
 <EditorialCard flat className={NOTICE_ERROR}>
 <div className="flex items-start gap-3">
 <XCircle className="h-5 w-5 text-oxblood flex-shrink-0 mt-0.5"/>
 <div className={cn("flex-1 min-w-0", resultsLoading && "opacity-60 transition-opacity")}>
 <h3 className="text-sm font-semibold text-ink mb-2">
 {jobCounts?.failed} Document{jobCounts?.failed !== 1 ? 's' : ''} Failed
 </h3>
 <div className="space-y-2">
 {pageResults.map((result) => (
 <div
 key={result.document_id}
 className="text-sm p-2 border border-rule bg-parchment-deep"
 >
 <div className="font-mono text-xs text-ink mb-1">
 {result.document_id}
 </div>
 {result.error_message && (
 <div className="text-xs text-ink-soft whitespace-pre-wrap break-words">
 {result.error_message}
 </div>
 )}
 </div>
 ))}
 </div>
 <EditorialPagination
 currentPage={page}
 totalPages={Math.max(1, Math.ceil(filteredTotal / pageSize))}
 onPageChange={setPage}
 totalItems={filteredTotal}
 itemsPerPage={pageSize}
 itemLabel="failed documents"
 />
 </div>
 </div>
 </EditorialCard>
 </div>
 )}

 {/* Empty State if no results */}
 {jobCounts !== null && jobCounts.total === 0 && !resultsLoading && totalResults === 0 && (
 <EmptyState
 title="No Results Available"
 description="This extraction job hasn't produced any results yet"
 icon={Database}
 variant="default"
 />
 )}

 {/* Selected Document Data Viewer - Only show in document view for successful documents */}
 {resultsFilter === 'completed' && resultsView === 'document' && selectedResult && (() => {
 const status = normalizeStatus(selectedResult.status);
 const isFailed = status === DocumentProcessingStatus.FAILED || status === 'failed' || status === 'failure';
 const hasData = selectedResult.extracted_data && Object.keys(selectedResult.extracted_data).length > 0;

 // Only show data viewer for successful documents with data
 if (isFailed || !hasData) {
 return null;
 }

 return (
 <div className="mt-6">
 {/* Print-only document title and schema header */}
 <div className="hidden print:block print:border-b print:border-black print:mb-4 print:pb-4">
 <h1 className="print:text-2xl print:font-bold print:m-0 print:p-0">
 {selectedResult.document_id || "Document"}
 </h1>
 <h3 className="text-base font-semibold text-foreground truncate">
 {`${jobData.collection_name || ''} ${jobData.schema_name || ''}`.trim()}
 {jobData.updated_at && (
 <>
 <span className="mx-2">|</span>
 {new Date(jobData.updated_at).toLocaleDateString()}
 </>
 )}
 </h3>
 </div>

          <EditorialCard flat className="p-0 overflow-hidden">
            <div className="space-y-6">
              {/* Tabs and Print button header */}
              <div className="flex items-center justify-between gap-4 px-6 pt-6 pb-4 border-b border-rule">
                <Tabs
                  value={viewMode}
                  onValueChange={(value) => setViewMode(value as "formatted" | "json")}
                  className="flex-1"
                >
                  <TabsList className={cn(TAB_LIST, "h-10")}>
                    <TabsTrigger
                      value="formatted"
                      className={cn(TAB_TRIGGER, "px-4")}
                    >
                      <FileText className="h-4 w-4" />
                      Formatted View
                    </TabsTrigger>
                    <TabsTrigger
                      value="json"
                      className={cn(TAB_TRIGGER, "px-4")}
                    >
                      <Code className="h-4 w-4" />
                      JSON View
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                <VariantButton intent="secondary"
                  icon={Printer}
                  onClick={() => window.print()}
                  size="sm"
                >
                  Print
                </VariantButton>
              </div>

              {/* Tab content */}
              <Tabs
                value={viewMode}
                onValueChange={(value) => setViewMode(value as "formatted" | "json")}
                className="w-full"
              >
                <TabsContent value="formatted" className="mt-0 px-6 pb-6">
                  <ExtractionDataViewer
                    data={selectedResult.extracted_data}
                    viewMode="document"
                    globalLayout="list"
                  />
                </TabsContent>
                <TabsContent value="json" className="mt-0 px-6 pb-6">
                  <div className="overflow-auto max-h-[80vh] border border-rule">
                    <pre className="text-sm whitespace-pre-wrap font-mono bg-parchment-deep p-6 text-ink">
                      {JSON.stringify(selectedResult.extracted_data, null, 2)}
                    </pre>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </EditorialCard>
 </div>
 );
 })()}
 </PageContainer>
 );
}
