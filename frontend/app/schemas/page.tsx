'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ExtractionSchema } from '@/types/extraction_schemas';
import { toast } from 'sonner';
import { FileJson, Plus, X, Search, SlidersHorizontal, LayoutGrid, List } from 'lucide-react';
import {
 PageContainer,
 LoadingIndicator,
 EmptyState,
 ErrorCard,
 SchemaCard,
 SchemaFilters,
 FilterState,
 Pagination,
} from '@/lib/styles/components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Headline } from '@/components/editorial';
import { useAuth } from '@/contexts/AuthContext';
import { SchemaCreateChooser } from '@/components/schemas/SchemaCreateChooser';
import { cn } from '@/lib/utils';
import { logger } from "@/lib/logger";

type TabValue = 'all' | 'my-schemas' | 'public-schemas';
type ViewMode = 'list' | 'grid';
type SortBy = 'title' | 'created_at' | 'updated_at';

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

export default function SchemasPage() {
 const router = useRouter();
 const [chooserOpen, setChooserOpen] = useState(false);
 const { user } = useAuth();
 const [schemas, setSchemas] = useState<ExtractionSchema[]>([]);
 const [allSchemas, setAllSchemas] = useState<ExtractionSchema[]>([]); // All schemas for filtering
 const [stats, setStats] = useState<Record<string, number>>({});
 const [loading, setLoading] = useState(true);
 const [errorMessage, setErrorMessage] = useState<string | null>(null);
 const [activeTab, setActiveTab] = useState<TabValue>('all');
 const [viewMode, setViewMode] = useState<ViewMode>('grid');
 const [sortBy, setSortBy] = useState<SortBy>('updated_at');
 const [currentPage, setCurrentPage] = useState(1);
 const [pageSize, setPageSize] = useState(8);
 const [filters, setFilters] = useState<FilterState>({
 title: '',
 creator: '__all__',
 isVerified: null,
 minFields: '',
 maxFields: '',
 minExtractions: '',
 maxExtractions: '',
 });
 const [showFilters, setShowFilters] = useState(false);



 // Fetch schemas
 const loadSchemas = useCallback(
 () =>
 fetch(`/api/schemas`)
 .then((response) => {
 if (!response.ok) throw new Error('Failed to fetch schemas');
 return response.json();
 })
 .then((schemasData) => {
 // Handle both array and paginated response formats
 const schemas = Array.isArray(schemasData) ? schemasData : (schemasData.data || []);
 setAllSchemas(schemas);
 })
 .catch((err) => {
 setErrorMessage(err instanceof Error ? err.message : 'An error occurred');
 toast.error("Failed to fetch schemas");
 })
 .finally(() => {
 setLoading(false);
 }),
 []
 );

 // Refetch on demand (retry / after delete): show the loader again first.
 const fetchSchemas = useCallback(() => {
 setLoading(true);
 void loadSchemas();
 }, [loadSchemas]);

 // Fetch stats
 const fetchStats = useCallback(
 () =>
 fetch('/api/schemas/stats')
 .then((response) => {
 if (!response.ok) throw new Error('Failed to fetch stats');
 return response.json();
 })
 .then((data) => {
 setStats(data);
 })
 .catch((err) => {
 // Stats are optional, so we don't show error toast
 logger.error('Failed to fetch schema stats:', err);
 }),
 []
 );

 useEffect(() => {
 void loadSchemas();
 void fetchStats();
 }, [loadSchemas, fetchStats]);


 // Calculate field count helper
 const getFieldCount = (schema: ExtractionSchema): number => {
 if (schema.field_count !== undefined && schema.field_count > 0) {
 return schema.field_count;
 }
 try {
 if (schema.text && typeof schema.text === 'object') {
 if ('properties' in schema.text && typeof schema.text.properties === 'object' && schema.text.properties !== null) {
 const props = schema.text.properties as Record<string, unknown>;
 return Object.keys(props).length;
 }
 if (!('type' in schema.text) && !('$schema' in schema.text)) {
 return Object.keys(schema.text).length;
 }
 }
 } catch (error) {
 logger.warn('Failed to calculate field count:', error);
 }
 return 0;
 };

 // Filter schemas based on active tab and filters
 const filteredSchemas = useMemo(() => {
 let filtered = [...allSchemas];

 // Apply tab filter
 switch (activeTab) {
 case 'my-schemas':
 filtered = filtered.filter((s) => user && s.user_id === user.id);
 break;
 case 'public-schemas':
 filtered = filtered.filter(
 (s) => s.status === 'published' && user && s.user_id !== user.id
 );
 break;
 case 'all':
 default:
 // Show all schemas
 break;
 }

 // Apply title filter
 if (filters.title.trim()) {
 const titleLower = filters.title.toLowerCase();
 filtered = filtered.filter((s) =>
 s.name.toLowerCase().includes(titleLower) ||
 (s.description && s.description.toLowerCase().includes(titleLower))
 );
 }

 // Apply creator filter
 if (filters.creator && filters.creator !== '__all__') {
 filtered = filtered.filter((s) => s.user?.email === filters.creator);
 }

 // Apply verified filter
 if (filters.isVerified !== null) {
 filtered = filtered.filter((s) => s.is_verified === filters.isVerified);
 }

 // Apply field count filters
 if (filters.minFields) {
 const minFields = parseInt(filters.minFields, 10);
 if (!isNaN(minFields)) {
 filtered = filtered.filter((s) => getFieldCount(s) >= minFields);
 }
 }
 if (filters.maxFields) {
 const maxFields = parseInt(filters.maxFields, 10);
 if (!isNaN(maxFields)) {
 filtered = filtered.filter((s) => getFieldCount(s) <= maxFields);
 }
 }

 // Apply extraction count filters
 if (filters.minExtractions) {
 const minExtractions = parseInt(filters.minExtractions, 10);
 if (!isNaN(minExtractions)) {
 filtered = filtered.filter((s) => (stats[s.id] || 0) >= minExtractions);
 }
 }
 if (filters.maxExtractions) {
 const maxExtractions = parseInt(filters.maxExtractions, 10);
 if (!isNaN(maxExtractions)) {
 filtered = filtered.filter((s) => (stats[s.id] || 0) <= maxExtractions);
 }
 }

 // Sort: verified first, then by selected sort option
 filtered.sort((a, b) => {
 // Always put verified schemas first
 if (a.is_verified && !b.is_verified) return -1;
 if (!a.is_verified && b.is_verified) return 1;

 // Then sort by selected option
 switch (sortBy) {
 case 'title':
 return a.name.localeCompare(b.name);
 case 'created_at':
 const createdA = new Date(a.created_at).getTime();
 const createdB = new Date(b.created_at).getTime();
 return createdB - createdA; // Newest first
 case 'updated_at':
 default:
 const updatedA = new Date(a.updated_at).getTime();
 const updatedB = new Date(b.updated_at).getTime();
 return updatedB - updatedA; // Newest first
 }
 });

 return filtered;
 }, [allSchemas, activeTab, user, filters, stats, sortBy]);

 // Paginate filtered schemas
 const paginatedSchemas = useMemo(() => {
 const startIndex = (currentPage - 1) * pageSize;
 const endIndex = startIndex + pageSize;
 return filteredSchemas.slice(startIndex, endIndex);
 }, [filteredSchemas, currentPage, pageSize]);

 // Calculate total pages for filtered results
 const totalPages = useMemo(() => {
 return Math.ceil(filteredSchemas.length / pageSize) || 1;
 }, [filteredSchemas.length, pageSize]);


 // Reset to page 1 when filters or sort change
 const [prevListView, setPrevListView] = useState({ filters, activeTab, sortBy });
 if (
 prevListView.filters !== filters ||
 prevListView.activeTab !== activeTab ||
 prevListView.sortBy !== sortBy
 ) {
 setPrevListView({ filters, activeTab, sortBy });
 setCurrentPage(1);
 }

 // Scroll to top of page when page changes
 useEffect(() => {
 window.scrollTo({
 top: 0,
 behavior: 'smooth'
 });
 }, [currentPage, pageSize]);

 // Check if any filters are active
 const hasActiveFilters = useMemo(() => {
 return (
 filters.title.trim() !== '' ||
 (filters.creator !== '__all__' && filters.creator !== '') ||
 filters.isVerified !== null ||
 filters.minFields !== '' ||
 filters.maxFields !== '' ||
 filters.minExtractions !== '' ||
 filters.maxExtractions !== ''
 );
 }, [filters]);

 // Sort change handler
 const onSortChange = (value: SortBy) => {
 setSortBy(value);
 };

 // Helper to remove individual filters
 const removeFilter = (filterType: keyof FilterState | 'fields' | 'extractions') => {
 if (filterType === 'fields') {
 setFilters({ ...filters, minFields: '', maxFields: '' });
 } else if (filterType === 'extractions') {
 setFilters({ ...filters, minExtractions: '', maxExtractions: '' });
 } else {
 const defaultValues: Record<keyof FilterState, string | boolean | null> = {
 title: '',
 creator: '__all__',
 isVerified: null,
 minFields: '',
 maxFields: '',
 minExtractions: '',
 maxExtractions: '',
 };
 setFilters({ ...filters, [filterType]: defaultValues[filterType] });
 }
 };

 if (loading) {
 return (
 <PageContainer fillViewport className="flex items-center justify-center">
 <LoadingIndicator message="Loading schemas" variant="centered" size="lg" />
 </PageContainer>
 );
 }

 if (errorMessage) {
 return (
 <PageContainer fillViewport className="flex items-center justify-center">
 <ErrorCard
 title="Schemas didn't load"
 message={errorMessage}
 onRetry={fetchSchemas}
 />
 </PageContainer>
 );
 }

 const filterChip = "inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-sm text-foreground transition-colors duration-150 hover:bg-muted active:scale-[0.98]";

 const activeFilterChips = hasActiveFilters && (
 <div className="flex flex-wrap items-center gap-2">
 {filters.title.trim() !== '' && (
 <button type="button" className={filterChip} onClick={() => removeFilter('title')}>
 Title: {filters.title}
 <X className="size-3.5 text-ink-muted" aria-hidden />
 <span className="sr-only">Remove filter</span>
 </button>
 )}
 {filters.creator !== '__all__' && filters.creator !== '' && (
 <button type="button" className={filterChip} onClick={() => removeFilter('creator')}>
 Author: {filters.creator}
 <X className="size-3.5 text-ink-muted" aria-hidden />
 <span className="sr-only">Remove filter</span>
 </button>
 )}
 {filters.isVerified !== null && (
 <button type="button" className={filterChip} onClick={() => removeFilter('isVerified')}>
 {filters.isVerified ? 'Verified' : 'Not verified'}
 <X className="size-3.5 text-ink-muted" aria-hidden />
 <span className="sr-only">Remove filter</span>
 </button>
 )}
 {(filters.minFields !== '' || filters.maxFields !== '') && (
 <button type="button" className={filterChip} onClick={() => removeFilter('fields')}>
 <span className="tabular-nums">Fields: {filters.minFields || '0'} to {filters.maxFields || 'any'}</span>
 <X className="size-3.5 text-ink-muted" aria-hidden />
 <span className="sr-only">Remove filter</span>
 </button>
 )}
 {(filters.minExtractions !== '' || filters.maxExtractions !== '') && (
 <button type="button" className={filterChip} onClick={() => removeFilter('extractions')}>
 <span className="tabular-nums">Extractions: {filters.minExtractions || '0'} to {filters.maxExtractions || 'any'}</span>
 <X className="size-3.5 text-ink-muted" aria-hidden />
 <span className="sr-only">Remove filter</span>
 </button>
 )}
 </div>
 );

 const renderSchemaList = (emptyTitle: string, emptyDescription: string, offerCreate: boolean) =>
 filteredSchemas.length === 0 ? (
 <EmptyState
 title={emptyTitle}
 titleAs="h2"
 description={emptyDescription}
 icon={FileJson}
 variant="default"
 primaryAction={offerCreate ? {
 label: "New schema",
 onClick: () => setChooserOpen(true),
 icon: Plus,
 } : undefined}
 />
 ) : (
 <div className={viewMode === 'grid'
 ? "grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-4"
 : "flex flex-col gap-3"
 }>
 {paginatedSchemas.map((schema) => (
 <SchemaCard
 key={schema.id}
 schema={schema}
 viewMode={viewMode}
 extractionCount={stats[schema.id] || 0}
 currentUserId={user?.id}
 onDelete={fetchSchemas}
 />
 ))}
 </div>
 );

 const tabTrigger = "h-8 flex-none rounded-sm border-transparent px-3 text-sm font-normal text-ink-soft shadow-none transition-colors duration-150 hover:text-foreground data-[state=active]:border-transparent data-[state=active]:bg-selection data-[state=active]:text-foreground data-[state=active]:shadow-none";

 return (
 <PageContainer fillViewport width="standard">
 <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
 <div className="flex max-w-2xl flex-col gap-2">
 <Headline as="h1">Schemas</Headline>
 <p className="text-[15px] leading-6 text-ink-soft">
 A schema lists the fields to fill in for each judgment. Pick one when you run an extraction.
 </p>
 </div>
 <div className="flex shrink-0 flex-wrap gap-2">
 <Button variant="outline" onClick={() => router.push('/schemas/base')}>
 Base schema
 </Button>
 <Button onClick={() => setChooserOpen(true)}>
 <Plus aria-hidden />
 New schema
 </Button>
 </div>
 </header>

 <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as TabValue)} className="flex flex-col gap-4">
 <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
 <div className="flex w-full items-center gap-2 lg:max-w-md">
 <div className="relative min-w-0 flex-1">
 <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
 <Input
 type="search"
 placeholder="Search schemas"
 value={filters.title}
 onChange={(e) => setFilters({ ...filters, title: e.target.value })}
 className="h-9 bg-card pl-9"
 aria-label="Search schemas by title"
 />
 </div>
 <div className="relative">
 <Button
 variant="outline"
 onClick={() => setShowFilters(!showFilters)}
 aria-expanded={showFilters}
 className={cn(showFilters && "bg-muted")}
 >
 <SlidersHorizontal aria-hidden />
 Filters
 </Button>
 <div
 className={cn(
 "absolute right-0 top-full z-50 mt-2 w-80 origin-top-right rounded-lg border border-border bg-card shadow-md transition-[opacity,transform] duration-200 ease-out-editorial motion-reduce:transition-none xl:w-96",
 showFilters ? "scale-100 opacity-100" : "pointer-events-none invisible scale-95 opacity-0"
 )}
 aria-hidden={!showFilters}
 >
 {showFilters && (
 <SchemaFilters
 filters={filters}
 onFiltersChange={setFilters}
 schemas={allSchemas}
 disableAnimation={true}
 />
 )}
 </div>
 </div>
 </div>

 <TabsList className="h-9 w-fit gap-0.5 rounded-md border border-border bg-card p-0.5">
 <TabsTrigger value="all" className={tabTrigger}>All</TabsTrigger>
 <TabsTrigger value="my-schemas" className={tabTrigger}>Mine</TabsTrigger>
 <TabsTrigger value="public-schemas" className={tabTrigger}>Public</TabsTrigger>
 </TabsList>

 <div className="flex items-center gap-2 lg:ml-auto">
 <p className="mr-2 text-sm tabular-nums text-ink-muted">
 {filteredSchemas.length === 0
 ? 'None found'
 : `${filteredSchemas.length} ${filteredSchemas.length === 1 ? 'schema' : 'schemas'}`}
 </p>
 <div className="flex h-9 items-center gap-0.5 rounded-md border border-border bg-card p-0.5" role="group" aria-label="Layout">
 <button
 type="button"
 onClick={() => setViewMode('grid')}
 aria-pressed={viewMode === 'grid'}
 aria-label="Grid view"
 className={cn("flex size-8 items-center justify-center rounded-sm transition-colors duration-150 active:scale-[0.96]", viewMode === 'grid' ? "bg-selection text-foreground" : "text-ink-muted hover:text-foreground")}
 >
 <LayoutGrid className="size-4" aria-hidden />
 </button>
 <button
 type="button"
 onClick={() => setViewMode('list')}
 aria-pressed={viewMode === 'list'}
 aria-label="List view"
 className={cn("flex size-8 items-center justify-center rounded-sm transition-colors duration-150 active:scale-[0.96]", viewMode === 'list' ? "bg-selection text-foreground" : "text-ink-muted hover:text-foreground")}
 >
 <List className="size-4" aria-hidden />
 </button>
 </div>
 <label htmlFor="schemas-sort" className="sr-only">Sort by</label>
 <select
 id="schemas-sort"
 value={sortBy}
 onChange={(e) => onSortChange(e.target.value as SortBy)}
 className="h-9 rounded-md border border-input bg-card px-2.5 text-sm text-foreground transition-colors hover:bg-muted"
 >
 <option value="updated_at">Last updated</option>
 <option value="created_at">Date created</option>
 <option value="title">Title</option>
 </select>
 </div>
 </div>

 {activeFilterChips}

 <TabsContent value="all" className="mt-0">
 {renderSchemaList("No schemas found", hasActiveFilters ? "Nothing matches these filters." : "Create a schema to start extracting data from judgments.", !hasActiveFilters)}
 </TabsContent>
 <TabsContent value="my-schemas" className="mt-0">
 {renderSchemaList("You have no schemas yet", hasActiveFilters ? "Nothing matches these filters." : "Schemas you create appear here.", !hasActiveFilters)}
 </TabsContent>
 <TabsContent value="public-schemas" className="mt-0">
 {renderSchemaList("No public schemas", "Published schemas appear here once someone shares one.", false)}
 </TabsContent>
 </Tabs>

 {totalPages > 1 && (
 <Pagination
 currentPage={currentPage}
 totalPages={totalPages}
 totalResults={filteredSchemas.length}
 pageSize={pageSize}
 onPageChange={setCurrentPage}
 onPageSizeChange={(size) => {
 setPageSize(size);
 setCurrentPage(1);
 }}
 pageSizeOptions={[8, 16, 32]}
 />
 )}
 <SchemaCreateChooser open={chooserOpen} onOpenChange={setChooserOpen} />
 </PageContainer>
 );
}
