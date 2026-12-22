"use client";

import React, { useState, useEffect, Suspense, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import {
 LoadingIndicator,
 EmptyState,
 PageContainer,
} from "@/lib/styles/components";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/editorial";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
 CheckCircle2,
 XCircle,
 RefreshCw,
 FileText,
 Plus,
 Trash2,
 Search,
 X,
 Filter,
} from "lucide-react";
import { toast } from "sonner";
import { DocumentExtractionResult } from "@/types/search";
import { DeleteConfirmationDialog } from "@/lib/styles/components/delete-confirmation-dialog";
import { EditorialPagination, Headline } from "@/components/editorial";
import { logger } from "@/lib/logger";

export const dynamic = 'force-dynamic';

// Status types
type StatusFilter = 'all' | 'completed' | 'in_progress' | 'failed';
type SortOption = 'newest' | 'oldest';

interface ExtractionJob {
 job_id: string;
 collection_id?: string;
 collection_name?: string | null;
 schema_id?: string;
 schema_name?: string | null;
 status: string;
 created_at: string;
 updated_at?: string;
 started_at?: string;
 completed_at?: string;
 total_documents?: number;
 completed_documents?: number;
 user?: { email: string };
}

interface JobWithResults extends ExtractionJob {
 results?: DocumentExtractionResult[];
 resultsLoading?: boolean;
 document_ids?: string[];
 language?: string;
 extraction_context?: string;
}

// Helper function to extract username from email
function getUsernameFromEmail(email: string | undefined): string {
 if (!email) return 'Unknown';
 const parts = email.split('@');
 return parts[0] || 'Unknown';
}

// Helper function to format date compactly
function formatDateCompact(dateString: string): string {
 const date = new Date(dateString);
 const now = new Date();
 const diffMs = now.getTime() - date.getTime();
 const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

 if (diffDays === 0) return 'Today';
 if (diffDays === 1) return 'Yesterday';
 if (diffDays < 7) return `${diffDays}d ago`;
 if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;

 return date.toLocaleDateString('en-US', {
 month: 'short',
 day: 'numeric',
 year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
 });
}

// Normalize status to a standard format
function normalizeStatus(status: string): 'completed' | 'processing' | 'failed' | 'pending' {
 const normalized = status?.toUpperCase?.().trim() ?? '';
 if (['COMPLETED', 'SUCCESS', 'PARTIALLY_COMPLETED'].includes(normalized)) return 'completed';
 if (['FAILED', 'FAILURE', 'CANCELLED', 'REVOKED'].includes(normalized)) return 'failed';
 if (['PENDING', 'QUEUED'].includes(normalized)) return 'pending';
 return 'processing';
}

// Get status display text
function getStatusDisplayText(status: string): string {
 const normalized = normalizeStatus(status);
 switch (normalized) {
 case 'completed': return 'Completed';
 case 'failed': return 'Failed';
 case 'pending': return 'Pending';
 default: return 'Running';
 }
}

// Pagination
const ITEMS_PER_PAGE = 12;

// Filter buttons configuration
const FILTER_OPTIONS: { value: StatusFilter; label: string; icon: React.ElementType }[] = [
 { value: 'all', label: 'All', icon: Filter },
 { value: 'completed', label: 'Completed', icon: CheckCircle2 },
 { value: 'in_progress', label: 'Running', icon: RefreshCw },
 { value: 'failed', label: 'Failed', icon: XCircle },
];

function ExtractionsContent() {
 const router = useRouter();
 const searchParams = useSearchParams();
 const { user } = useAuth();
 const [loading, setLoading] = useState(true);
 const [jobs, setJobs] = useState<JobWithResults[]>([]);
 const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
 const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
 const [isDeleting, setIsDeleting] = useState(false);
 const [retryingJobs, setRetryingJobs] = useState<Set<string>>(new Set());

 // Filter and sort state - initialized from URL params
 const [statusFilter, setStatusFilter] = useState<StatusFilter>(
 (searchParams.get('status') as StatusFilter) || 'all'
 );
 const [sortOption, setSortOption] = useState<SortOption>(
 (searchParams.get('sort') as SortOption) || 'newest'
 );
 const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
 const [currentPage, setCurrentPage] = useState(
 parseInt(searchParams.get('page') || '1', 10)
 );

 // Redirect to detail page if jobId query param is present
 useEffect(() => {
 const jobId = searchParams.get('jobId');
 if (jobId) {
 router.replace(`/extractions/${jobId}`);
 }
 }, [searchParams, router]);

 // Changing a filter goes back to page 1. Done in the handlers (only when the
 // value actually changes) rather than in an effect keyed on the filters.
 const changeStatusFilter = (value: StatusFilter) => {
 if (value === statusFilter) return;
 setStatusFilter(value);
 setCurrentPage(1);
 };
 const changeSortOption = (value: SortOption) => {
 if (value === sortOption) return;
 setSortOption(value);
 setCurrentPage(1);
 };
 const changeSearchQuery = (value: string) => {
 if (value === searchQuery) return;
 setSearchQuery(value);
 setCurrentPage(1);
 };

 // Fetch extraction jobs
 useEffect(() => {
 async function fetchJobs() {
 try {
 setLoading(true);

 const response = await fetch("/api/jobs", {
 method: "GET",
 headers: {
"Content-Type": "application/json",
 },
 });

 if (!response.ok) {
 throw new Error(`Failed to fetch jobs: ${response.statusText}`);
 }

 const data = await response.json();
 setJobs(data.jobs || []);
 } catch (error) {
 logger.error("Error fetching extraction jobs: ", error);
 toast.error("Failed to load extraction jobs");
 } finally {
 setLoading(false);
 }
 }

 fetchJobs();
 }, [user]);

 // Filter jobs based on search query
 const searchedJobs = useMemo(() => {
 if (!searchQuery.trim()) return jobs;
 const query = searchQuery.toLowerCase().trim();
 return jobs.filter(
 (job) =>
 job.schema_name?.toLowerCase().includes(query) ||
 job.collection_name?.toLowerCase().includes(query) ||
 job.job_id.toLowerCase().includes(query)
 );
 }, [jobs, searchQuery]);

 // Filter jobs by status
 const filteredJobs = useMemo(() => {
 if (statusFilter === 'all') return searchedJobs;

 return searchedJobs.filter((job) => {
 const status = normalizeStatus(job.status);
 switch (statusFilter) {
 case 'completed':
 return status === 'completed';
 case 'in_progress':
 return status === 'processing' || status === 'pending';
 case 'failed':
 return status === 'failed';
 default:
 return true;
 }
 });
 }, [searchedJobs, statusFilter]);

 // Sort jobs
 const sortedJobs = useMemo(() => {
 return [...filteredJobs].sort((a, b) => {
 const dateA = new Date(a.created_at).getTime();
 const dateB = new Date(b.created_at).getTime();
 return sortOption === 'newest' ? dateB - dateA : dateA - dateB;
 });
 }, [filteredJobs, sortOption]);

 // Get counts for filter badges
 const statusCounts = useMemo(() => {
 const counts = { all: jobs.length, completed: 0, in_progress: 0, failed: 0 };
 jobs.forEach((job) => {
 const status = normalizeStatus(job.status);
 if (status === 'completed') counts.completed++;
 else if (status === 'failed') counts.failed++;
 else counts.in_progress++;
 });
 return counts;
 }, [jobs]);

 // Pagination
 const totalPages = Math.ceil(sortedJobs.length / ITEMS_PER_PAGE);
 // Clamp the (URL-provided) page while deriving: a stale ?page=99 or a NaN
 // lands on the last / first page instead of an empty grid. While jobs are
 // still loading there is no page count yet, so only sanitise.
 const safePage = Number.isFinite(currentPage) ? Math.max(1, currentPage) : 1;
 const page = loading ? safePage : Math.min(safePage, Math.max(1, totalPages));
 const paginatedJobs = useMemo(() => {
 const startIndex = (page - 1) * ITEMS_PER_PAGE;
 return sortedJobs.slice(startIndex, startIndex + ITEMS_PER_PAGE);
 }, [sortedJobs, page]);

 // Update URL when filters/page change
 useEffect(() => {
 const params = new URLSearchParams();
 if (statusFilter !== 'all') params.set('status', statusFilter);
 if (sortOption !== 'newest') params.set('sort', sortOption);
 if (searchQuery) params.set('q', searchQuery);
 if (page > 1) params.set('page', page.toString());

 const newUrl = params.toString() ? `?${params.toString()}` : '/extractions';
 window.history.replaceState({}, '', newUrl);
 }, [statusFilter, sortOption, searchQuery, page]);

 const handleRetry = async (job: JobWithResults) => {
 if (!job.collection_id || !job.schema_id) {
 toast.error("Cannot retry: Missing collection or schema information");
 return;
 }

 try {
 setRetryingJobs(prev => new Set(prev).add(job.job_id));

 let documentIds: string[] = job.document_ids || [];
 const language = job.language || 'pl';
 const extractionContext = job.extraction_context || 'Extract structured information from legal documents using the provided schema.';

 if (documentIds.length === 0) {
 // Last resort: the list row carries no document_ids. Page through the
 // results 200 at a time instead of loading the whole job.
 try {
 const RESULTS_PAGE_LIMIT = 200;
 const collected: string[] = [];
 for (let offset = 0; ; offset += RESULTS_PAGE_LIMIT) {
 const pageResponse = await fetch(
 `/api/extractions/${job.job_id}/results?offset=${offset}&limit=${RESULTS_PAGE_LIMIT}`
 );
 if (!pageResponse.ok) {
 // A partial id list would re-run a different job; give up instead.
 collected.length = 0;
 break;
 }
 const pagePayload = await pageResponse.json();
 const pageResults: DocumentExtractionResult[] = Array.isArray(pagePayload?.results)
 ? pagePayload.results
 : [];
 collected.push(...pageResults.map((r) => r.document_id).filter(Boolean));
 const total = typeof pagePayload?.filtered_total === 'number' ? pagePayload.filtered_total : 0;
 if (pageResults.length === 0 || offset + RESULTS_PAGE_LIMIT >= total) break;
 }
 documentIds = collected;
 } catch (error) {
 logger.warn('Could not fetch job results for document_ids:', error);
 }
 }

 if (documentIds.length === 0) {
 toast.error("Cannot retry: Document IDs not available. Please create a new extraction.");
 return;
 }

 const response = await fetch('/api/extractions', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 collection_id: job.collection_id,
 schema_id: job.schema_id,
 document_ids: documentIds,
 language: language,
 extraction_context: extractionContext,
 }),
 });

 if (!response.ok) {
 const errorData = await response.json().catch(() => ({}));
 throw new Error(errorData.message || errorData.error || `Failed to retry extraction: ${response.statusText}`);
 }

 const result = await response.json();
 toast.success('Extraction job retried successfully');

 const jobsResponse = await fetch("/api/jobs");
 if (jobsResponse.ok) {
 const data = await jobsResponse.json();
 setJobs(data.jobs || []);
 }

 if (result.job_id) {
 router.push(`/extractions?jobId=${result.job_id}`);
 }
 } catch (error) {
 logger.error('Error retrying extraction:', error);
 toast.error(error instanceof Error ? error.message : 'Failed to retry extraction');
 } finally {
 setRetryingJobs(prev => {
 const newSet = new Set(prev);
 newSet.delete(job.job_id);
 return newSet;
 });
 }
 };

 const handleDeleteClick = (job: JobWithResults) => {
 setDeletingJobId(job.job_id);
 setDeleteDialogOpen(true);
 };

 const handleDeleteConfirm = async () => {
 if (!deletingJobId) return;

 try {
 setIsDeleting(true);

 const response = await fetch(`/api/extractions/delete?job_id=${deletingJobId}`, {
 method: 'DELETE',
 headers: { 'Content-Type': 'application/json' },
 });

 if (!response.ok) {
 const errorData = await response.json().catch(() => ({}));
 throw new Error(errorData.message || errorData.error || `Failed to delete job: ${response.statusText}`);
 }

 toast.success('Extraction job deleted successfully');
 setJobs(prev => prev.filter(j => j.job_id !== deletingJobId));
 setDeleteDialogOpen(false);
 setDeletingJobId(null);
 } catch (error) {
 logger.error('Error deleting extraction job:', error);
 toast.error(error instanceof Error ? error.message : 'Failed to delete extraction job');
 } finally {
 setIsDeleting(false);
 }
 };

 if (loading) {
 return (
 <div className="flex min-h-[calc(100vh-200px)] items-center justify-center">
 <LoadingIndicator size="lg" message="Loading extraction jobs"/>
 </div>
 );
 }

 const header = (
 <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
 <div className="flex max-w-2xl flex-col gap-2">
 <Headline as="h1">Extraction jobs</Headline>
 <p className="text-[15px] leading-6 text-ink-soft">
 Each job runs one schema over the judgments in a collection and keeps the results.
 </p>
 </div>
 {jobs.length > 0 && (
 <Button className="shrink-0" onClick={() => router.push('/extract')}>
 <Plus aria-hidden />
 New extraction
 </Button>
 )}
 </header>
 );

 return (
 <PageContainer width="standard" fillViewport={true}>
 {header}
 {jobs.length === 0 ? (
 <section className="rounded-lg border border-border bg-card px-6 py-12 sm:px-12">
 <div className="mx-auto flex max-w-xl flex-col items-center text-center">
 <FileText className="size-5 text-ink-muted" aria-hidden />
 <h2 className="mt-4 text-lg font-medium text-foreground">No extraction jobs yet</h2>
 <p className="mt-2 text-[15px] leading-6 text-ink-soft">
 Pick a collection and a schema, and the job will fill in the schema for every judgment in it.
 </p>
 <div className="mt-6 flex flex-wrap justify-center gap-2">
 <Button size="lg" onClick={() => router.push("/extract")}>
 <Plus aria-hidden />
 New extraction
 </Button>
 <Button size="lg" variant="outline" onClick={() => router.push("/schemas")}>
 Browse schemas
 </Button>
 </div>
 </div>
 </section>
 ) : (
 <>
 <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
 <div className="relative w-full lg:max-w-sm">
 <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden/>
 <Input
 type="search"
 placeholder="Search schema, collection or job ID"
 value={searchQuery}
 onChange={(e) => changeSearchQuery(e.target.value)}
 className="h-9 w-full bg-card pl-9 pr-9"
 />
 {searchQuery && (
 <button
 onClick={() => changeSearchQuery('')}
 className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-muted hover:text-foreground"
 aria-label="Clear search"
 >
 <X className="size-4"/>
 </button>
 )}
 </div>

 <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-card p-0.5" role="group" aria-label="Filter by status">
 {FILTER_OPTIONS.map(({ value, label }) => (
 <button
 key={value}
 onClick={() => changeStatusFilter(value)}
 className={cn(
 "inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-sm transition-colors duration-150 active:scale-[0.98]",
 statusFilter === value
 ? "bg-selection text-foreground"
 : "text-ink-soft hover:bg-muted hover:text-foreground"
 )}
 aria-pressed={statusFilter === value}
 >
 {label}
 <span className="tabular-nums text-ink-muted">{statusCounts[value]}</span>
 </button>
 ))}
 </div>

 <div className="flex items-center gap-2 lg:ml-auto">
 <label htmlFor="extractions-sort" className="text-sm text-ink-muted">Sort by</label>
 <select
 id="extractions-sort"
 value={sortOption}
 onChange={(e) => changeSortOption(e.target.value as SortOption)}
 className="h-9 rounded-md border border-input bg-card px-2.5 text-sm text-foreground transition-colors hover:bg-muted"
 >
 <option value="newest">Newest first</option>
 <option value="oldest">Oldest first</option>
 </select>
 </div>
 </div>

 {sortedJobs.length === 0 ? (
 <EmptyState
 title="No matching jobs"
 titleAs="h2"
 description={searchQuery ? `Nothing matches "${searchQuery}".` : "No jobs have this status."}
 icon={Search}
 variant="default"
 secondaryAction={{
 label: "Clear filters",
 onClick: () => {
 changeSearchQuery('');
 changeStatusFilter('all');
 },
 }}
 />
 ) : (
 <>
 <div className="overflow-hidden rounded-lg border border-border bg-card">
 <div className="hidden border-b border-border px-5 py-2.5 text-sm text-ink-muted md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_7.5rem_6rem_6.5rem_6rem] md:gap-4">
 <span>Schema</span>
 <span>Collection</span>
 <span>Status</span>
 <span className="text-right">Judgments</span>
 <span>Started</span>
 <span className="sr-only">Actions</span>
 </div>
 <ul className="divide-y divide-border">
 {paginatedJobs.map((job) => {
 const status = normalizeStatus(job.status);
 const username = getUsernameFromEmail(job.user?.email);
 const isRetrying = retryingJobs.has(job.job_id);

 return (
 <li
 key={job.job_id}
 onClick={() => router.push(`/extractions/${job.job_id}`)}
 onKeyDown={(e) => {
 if (e.key === 'Enter' || e.key === ' ') {
 e.preventDefault();
 router.push(`/extractions/${job.job_id}`);
 }
 }}
 role="button"
 tabIndex={0}
 className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-5 py-4 transition-colors duration-150 hover:bg-muted/60 active:bg-muted focus-visible:bg-muted focus-visible:outline-none md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_7.5rem_6rem_6.5rem_6rem] md:items-center md:gap-4 md:py-3"
 aria-label={`Extraction: ${job.schema_name || 'Unnamed'}. Status: ${getStatusDisplayText(job.status)}. Click to view details.`}
 >
 <div className="min-w-0">
 <span className="block truncate text-sm font-medium leading-5 text-foreground">{job.schema_name || 'Extraction job'}</span>
 <span className="block truncate text-sm leading-5 text-ink-muted md:hidden">{job.collection_name || 'Unknown collection'}</span>
 <span className="hidden truncate text-sm leading-5 text-ink-muted md:block">by {username}</span>
 </div>
 <span className="hidden truncate text-sm text-ink-soft md:block">{job.collection_name || 'Unknown collection'}</span>
 <span className="row-start-1 col-start-2 md:col-auto md:row-auto">
 <StatusBadge status={status} label={getStatusDisplayText(job.status)} size="sm" />
 </span>
 <span className="text-sm tabular-nums text-ink-soft md:text-right">
 {job.completed_documents || 0} of {job.total_documents || 0}
 <span className="md:hidden"> judgments · {formatDateCompact(job.created_at)}</span>
 </span>
 <span className="hidden text-sm tabular-nums text-ink-soft md:block">{formatDateCompact(job.created_at)}</span>
 <div className="col-start-2 row-start-2 flex items-center justify-end gap-1 md:col-auto md:row-auto">
 {status === 'failed' && (
 <Button
 variant="ghost"
 size="icon"
 className="size-8 text-ink-muted hover:text-foreground"
 onClick={(e) => {
 e.stopPropagation();
 handleRetry(job);
 }}
 disabled={isRetrying}
 aria-label="Retry extraction"
 >
 <RefreshCw className={cn(isRetrying && "animate-spin")} aria-hidden />
 </Button>
 )}
 <Button
 variant="ghost"
 size="icon"
 className="size-8 text-ink-muted hover:text-destructive"
 onClick={(e) => {
 e.stopPropagation();
 handleDeleteClick(job);
 }}
 aria-label="Delete extraction"
 >
 <Trash2 aria-hidden />
 </Button>
 </div>
 </li>
 );
 })}
 </ul>
 </div>

 <EditorialPagination
 currentPage={page}
 totalPages={totalPages}
 onPageChange={setCurrentPage}
 totalItems={sortedJobs.length}
 itemsPerPage={ITEMS_PER_PAGE}
 itemLabel="extractions"
 />
 </>
 )}
 </>
 )}

 <DeleteConfirmationDialog
 open={deleteDialogOpen}
 onOpenChange={setDeleteDialogOpen}
 title="Delete extraction job"
 description="The job and all its results will be removed. This can't be undone."
 itemName="extraction job"
 isDeleting={isDeleting}
 onConfirm={handleDeleteConfirm}
 />
 </PageContainer>
 );
}

function ExtractionsLoading() {
 return (
 <div className="flex items-center justify-center min-h-[calc(100vh-200px)]">
 <LoadingIndicator size="lg" message="Loading extraction jobs"/>
 </div>
 );
}

export default function ExtractionsPage() {
 return (
 <Suspense fallback={<ExtractionsLoading />}>
 <ExtractionsContent />
 </Suspense>
 );
}
