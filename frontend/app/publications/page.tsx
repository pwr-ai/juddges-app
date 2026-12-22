"use client";

import { useState, useMemo, useEffect } from "react";
import { PublicationCard } from "@/components/publications/publication-card";
import {
 PublicationList,
} from "@/components/publications/verified-publications";
import { sortPublications } from "@/lib/publications/sort";
import {
 partnerPublications,
 publications as projectPublications,
} from "@/lib/project-content";
import { PublicationType, PublicationWithResources } from "@/types/publication";
import { DropdownButton } from "@/lib/styles/components";
import {
 BookOpen,
 Filter,
 Calendar,
 FileType,
 ArrowUpDown,
 Loader2,
 AlertTriangle,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getPublications } from "@/lib/api/publications";
import { logger } from "@/lib/logger";
import { EditorialButton } from "@/components/editorial";
import { ContentPage, PageHeader } from "@/components/landing/content-page";

type FilterYear = number |"all";
type FilterType = PublicationType |"all";
type SortOption ="date"|"title";
type CatalogStatus = "loading" | "success" | "error";

function VerifiedPublications() {
 return (
 <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
 <section aria-labelledby="project-publications-heading" className="flex flex-col gap-2">
 <h2 id="project-publications-heading" className="text-lg font-medium leading-7 text-foreground">
 Project publications
 </h2>
 <PublicationList publications={projectPublications} />
 </section>
 <section aria-labelledby="partner-publications-heading" className="flex flex-col gap-2">
 <h2 id="partner-publications-heading" className="text-lg font-medium leading-7 text-foreground">
 Partner publications
 </h2>
 <PublicationList publications={partnerPublications} />
 </section>
 </div>
 );
}

export default function PublicationsPage() {
 const { user } = useAuth();
 const isAdmin = user?.app_metadata?.is_admin === true;
 const [publications, setPublications] = useState<PublicationWithResources[]>([]);
 const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>("loading");
 const [filterYear, setFilterYear] = useState<FilterYear>("all");
 const [filterType, setFilterType] = useState<FilterType>("all");
 const [sortBy, setSortBy] = useState<SortOption>("date");

 const [retryKey, setRetryKey] = useState(0);

 // catalogStatus starts as "loading"; a retry resets it in the click handler.
 const retryPublications = () => {
 setCatalogStatus("loading");
 setRetryKey((key) => key + 1);
 };

 useEffect(() => {
 let cancelled = false;
 const load = async () => {
 try {
 const data = await getPublications();
 if (cancelled) return;
 setPublications(data);
 setCatalogStatus("success");
 } catch (error) {
 if (cancelled) return;
 logger.error("Failed to fetch publications from API: ", error);
 setPublications([]);
 setCatalogStatus("error");
 }
 };
 void load();
 return () => {
 cancelled = true;
 };
 }, [retryKey]);

 const years = useMemo(() => {
 const pubYears = publications.map(p => p.year);
 return [...new Set(pubYears)].sort((a, b) => b - a);
 }, [publications]);

 const filteredPublications = useMemo(() => {
 let filtered = [...publications];

 // Filter by year
 if (filterYear !=="all") {
 filtered = filtered.filter(pub => pub.year === filterYear);
 }

 // Filter by type
 if (filterType !=="all") {
 filtered = filtered.filter(pub => pub.type === filterType);
 }

 // Sort
 return sortPublications(filtered, sortBy);
 }, [publications, filterYear, filterType, sortBy]);

 const resetFilters = () => {
 setFilterYear("all");
 setFilterType("all");
 setSortBy("date");
 };

 const hasActiveFilters = filterYear !=="all"|| filterType !=="all";

  return (
 <ContentPage width="wide">
 <PageHeader
 eyebrow="Research"
 title="Publications"
 description="Papers and software from the JuDDGES project on court judgment analysis and extraction."
 actions={
 isAdmin ? (
 <EditorialButton href="/publications/admin" variant="secondary" size="sm">
 Manage publications
 </EditorialButton>
 ) : undefined
 }
 />

 <VerifiedPublications />

 {isAdmin && catalogStatus === "loading" && (
 <div
 role="status"
 aria-live="polite"
 aria-label="Loading publications"
 className="flex min-h-32 items-center justify-center"
 >
 <Loader2
 className="size-5 animate-spin text-ink-muted"
 aria-hidden="true"
 />
 </div>
 )}

 {catalogStatus === "error" ? (
 !isAdmin ? null : (
 <section
 role="alert"
 className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-6 py-12 text-center"
 >
 <AlertTriangle className="size-5 text-destructive" aria-hidden />
 <h2 className="mt-2 text-lg font-medium text-foreground">
 Publications are temporarily unavailable
 </h2>
 <p className="mb-4 max-w-xl text-[15px] leading-6 text-ink-soft">
 The publications catalog could not be loaded. Nothing has been replaced with sample records.
 </p>
 <EditorialButton onClick={retryPublications}>Try again</EditorialButton>
 </section>
 )
 ) : catalogStatus === "loading" ? null : publications.length === 0 ? (
 !isAdmin ? null : (
 <section className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-6 py-12 text-center">
 <BookOpen className="size-5 text-ink-muted" aria-hidden />
 <h2 className="mt-2 text-lg font-medium text-foreground">No publications available</h2>
 <p className="max-w-xl text-[15px] leading-6 text-ink-soft">
 The catalog has no entries yet. Publications added under Manage publications appear here.
 </p>
 </section>
 )
 ) : (
 <section className="flex flex-col gap-4" aria-labelledby="catalog-heading">
 <h2 id="catalog-heading" className="text-lg font-medium leading-7 text-foreground">
 Publications catalog
 </h2>

 {/* Filters */}
 <section className="rounded-lg border border-border bg-card p-5">
 <div className="mb-4 flex min-h-8 items-center gap-2">
 <Filter className="size-4 text-ink-muted" aria-hidden />
 <span className="text-sm font-medium text-foreground">Filter and sort</span>
 {hasActiveFilters && (
 <EditorialButton variant="ghost" size="sm"
 onClick={resetFilters}
 className="ml-auto"
 >
 Clear filters
 </EditorialButton>
 )}
 </div>

 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 {/* Year Filter */}
 <div>
 <label className="mb-2 block text-sm font-medium text-ink-soft">Year</label>
 <DropdownButton
 ariaLabel={`Year filter: ${filterYear === "all" ? "All years" : filterYear}`}
 icon={<Calendar className="size-4" />}
 label="All years"
 value={String(filterYear)}
 options={[
 { value: "all", label: "All years"},
 ...years.map(year => ({ value: String(year), label: String(year) })),
 ]}
 onChange={(value) => setFilterYear(value === "all"? "all": parseInt(value))}
 className="w-full"
 />
 </div>

 {/* Type Filter */}
 <div>
 <label className="mb-2 block text-sm font-medium text-ink-soft">Type</label>
 <DropdownButton
 ariaLabel={`Type filter: ${
 filterType === "all"
 ? "All types"
 : filterType.charAt(0).toUpperCase() + filterType.slice(1)
 }`}
 icon={<FileType className="size-4" />}
 label="All types"
 value={filterType}
 options={[
 { value: "all", label: "All types"},
 { value: PublicationType.JOURNAL, label: "Journal"},
 { value: PublicationType.CONFERENCE, label: "Conference"},
 { value: PublicationType.WORKSHOP, label: "Workshop"},
 { value: PublicationType.PREPRINT, label: "Preprint"},
 ]}
 onChange={(value) => setFilterType(value as FilterType)}
 className="w-full"
 />
 </div>

 {/* Sort */}
 <div>
 <label className="mb-2 block text-sm font-medium text-ink-soft">Sort by</label>
 <DropdownButton
 ariaLabel={`Sort publications: ${
 sortBy === "date" ? "Date (newest first)" : "Title (A-Z)"
 }`}
 icon={<ArrowUpDown className="size-4" />}
 label="Sort by"
 value={sortBy}
 options={[
 { value: "date", label: "Date (newest first)"},
 { value: "title", label: "Title (A-Z)"},
 ]}
 onChange={(value) => setSortBy(value as SortOption)}
 className="w-full"
 />
 </div>
 </div>
 </section>

 {/* Results count */}
 <div className="text-sm tabular-nums text-ink-muted">
 Showing {filteredPublications.length} {filteredPublications.length === 1 ? 'publication' : 'publications'}
 {hasActiveFilters && ' (filtered)'}
 </div>

 {/* Publications list */}
 <div className="flex flex-col gap-4">
 {filteredPublications.length > 0 ? (
 filteredPublications.map(publication => (
 <PublicationCard key={publication.id} publication={publication} currentUserId={user?.id} />
 ))
 ) : (
 <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-6 py-12 text-center">
 <h3 className="text-base font-medium text-foreground">No publications match these filters</h3>
 <p className="mb-2 text-sm text-ink-soft">
 Change or clear the filters to see more.
 </p>
 <EditorialButton variant="secondary" onClick={resetFilters}>
 Clear all filters
 </EditorialButton>
 </div>
 )}
 </div>
 </section>
 )}

 {/* Footer note */}
 <p className="border-t border-border pt-6 text-sm text-ink-muted">
 To cite a publication, use the reference from its venue or contact the authors.
 </p>
 </ContentPage>
 );
}
