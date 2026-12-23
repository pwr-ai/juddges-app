"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { CollectionWithDocuments } from "@/types/collection";
import { createCollection, getCollections, deleteCollection } from "@/lib/api/collections";
import { Plus, X, Search, Trash2 } from "lucide-react";
import logger from "@/lib/logger";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, DeleteConfirmationDialog, PageContainer } from "@/lib/styles/components";
import { EditorialCard, EditorialCardSkeleton, EditorialPagination, Headline } from "@/components/editorial";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { CollectionPairBadge } from "./_components/CollectionPairBadge";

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

// Pagination
const ITEMS_PER_PAGE = 12;

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export default function CollectionsPage() {
  const pageLogger = logger.child('CollectionsPage');
  const router = useRouter();
  const [collections, setCollections] = useState<CollectionWithDocuments[]>([]);
 const [newCollectionName, setNewCollectionName] = useState("");
 const [newCollectionDescription, setNewCollectionDescription] = useState("");
 const [isLoading, setIsLoading] = useState(true);
 const [isCreating, setIsCreating] = useState(false);
 const [isDialogOpen, setIsDialogOpen] = useState(false);
 const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
 const [collectionToDelete, setCollectionToDelete] = useState<string | null>(null);
 const [isDeleting, setIsDeleting] = useState(false);

 // Search and sort state
 const [searchQuery, setSearchQuery] = useState('');
 const [sortBy, setSortBy] = useState<'created' | 'updated' | 'name'>('created');
 const [currentPage, setCurrentPage] = useState(1);

 // Promise chain rather than try/catch/finally: every setState runs inside a
 // settled-promise callback, so none is reachable synchronously from the mount effect.
 const loadCollections = useCallback((): Promise<void> => {
 pageLogger.debug('Loading collections');
 return getCollections()
 .then((data) => {
 pageLogger.info('Collections loaded successfully', {
 count: data.length,
 collections: data.map(c => ({ id: c.id, name: c.name, documentCount: c.document_count ?? c.documents.length }))
 });
 setCollections(data);
 })
 .catch((error) => {
 pageLogger.error('Failed to load collections', error, { context: 'loadCollections' });
 })
 .finally(() => {
 setIsLoading(false);
 pageLogger.debug('Loading state set to false');
 });
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 useEffect(() => {
 pageLogger.info('CollectionsPage mounted');
 loadCollections();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 // Reset page when search/sort changes
 const [prevSearchQuery, setPrevSearchQuery] = useState(searchQuery);
 const [prevSortBy, setPrevSortBy] = useState(sortBy);
 if (searchQuery !== prevSearchQuery || sortBy !== prevSortBy) {
 setPrevSearchQuery(searchQuery);
 setPrevSortBy(sortBy);
 setCurrentPage(1);
 }

 // Filter collections by search query
 const filteredCollections = useMemo(() => {
 if (!searchQuery.trim()) return collections;
 const query = searchQuery.toLowerCase().trim();
 return collections.filter(
 (collection) =>
 collection.name.toLowerCase().includes(query) ||
 (collection.description?.toLowerCase().includes(query) ?? false)
 );
 }, [collections, searchQuery]);

 // Sort collections
 const sortedCollections = useMemo(() => {
 return [...filteredCollections].sort((a, b) => {
 if (sortBy === 'name') {
 return a.name.localeCompare(b.name);
 }
 const dateA = new Date(sortBy === 'created' ? a.created_at : a.updated_at).getTime();
 const dateB = new Date(sortBy === 'created' ? b.created_at : b.updated_at).getTime();
 return dateB - dateA; // Descending order (newest first)
 });
 }, [filteredCollections, sortBy]);

 // Pagination
 const totalPages = Math.ceil(sortedCollections.length / ITEMS_PER_PAGE);
 const paginatedCollections = useMemo(() => {
 const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
 return sortedCollections.slice(startIndex, startIndex + ITEMS_PER_PAGE);
 }, [sortedCollections, currentPage]);

 const handleCreateCollection = async (): Promise<void> => {
 if (!newCollectionName.trim()) {
 pageLogger.warn('Attempted to create collection with empty name');
 return;
 }

 pageLogger.info('Creating new collection', { name: newCollectionName });
 setIsCreating(true);
 try {
 const newCollection = await createCollection({
 name: newCollectionName,
 description: newCollectionDescription || undefined
 });
 pageLogger.info('Collection created successfully', {
 id: newCollection.id,
 name: newCollection.name,
 totalCollections: collections.length + 1
 });
 setCollections([...collections, { ...newCollection, documents: [] }]);
 setNewCollectionName("");
 setNewCollectionDescription("");
 setIsDialogOpen(false);
 } catch (error) {
 pageLogger.error('Failed to create collection', error, {
 name: newCollectionName,
 context: 'handleCreateCollection'
 });
 const message = error instanceof Error ? error.message : 'Failed to create collection';
 toast.error(message);
 } finally {
 setIsCreating(false);
 }
 };

 const handleDeleteCollection = (id: string): void => {
 setCollectionToDelete(id);
 setDeleteDialogOpen(true);
 };

 const confirmDeleteCollection = async (): Promise<void> => {
 if (!collectionToDelete || isDeleting) {
 return;
 }

 const id = collectionToDelete;
 const collectionToRestore = collections.find(c => c.id === id);

 setDeleteDialogOpen(false);
 setCollectionToDelete(null);

 if (!collectionToRestore) {
 return;
 }

 setIsDeleting(true);
 // Optimistic remove; rollback on error.
 const snapshot = collections;
 setCollections(prev => prev.filter(c => c.id !== id));

 try {
 await deleteCollection(id);
 pageLogger.info('Collection deleted successfully', { deletedId: id });
 toast.success("Collection deleted", {
   description: `"${collectionToRestore.name}"`,
 });
 } catch (error) {
 pageLogger.error('Failed to delete collection', error, {
 id,
 context: 'confirmDeleteCollection',
 });
 setCollections(snapshot);
 toast.error('Failed to delete collection');
 } finally {
 setIsDeleting(false);
 }
 };

  const visibleCollections = collections;
  const openCreateDialog = (): void => setIsDialogOpen(true);
  const isEmpty = visibleCollections.length === 0;

  if (isLoading) {
    return (
      <PageContainer width="standard" fillViewport>
        <div className="flex items-end justify-between gap-6">
          <div className="space-y-3">
            <Skeleton className="h-9 w-56" />
            <Skeleton className="h-5 w-96 max-w-full" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <EditorialCardSkeleton key={i} minHeight="196px" />
          ))}
        </div>
      </PageContainer>
    );
  }

  const createDialog = (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="text-lg font-medium">New collection</DialogTitle>
        <DialogDescription>
          A collection holds the judgments for one case, topic or client matter.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">
            Name
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="name"
            placeholder="Swiss franc loan appeals, 2019–2024"
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newCollectionName.trim()) {
                handleCreateCollection();
              }
            }}
            autoFocus
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="description">
            Description <span className="font-normal text-ink-muted">optional</span>
          </Label>
          <Textarea
            id="description"
            placeholder="What the collection is for, the research question or its scope"
            value={newCollectionDescription}
            onChange={(e) => setNewCollectionDescription(e.target.value)}
            rows={3}
            className="resize-none"
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
          Cancel
        </Button>
        <Button
          onClick={handleCreateCollection}
          disabled={isCreating || !newCollectionName.trim()}
          className="min-w-32"
        >
          {isCreating ? "Creating…" : "Create collection"}
        </Button>
      </div>
    </DialogContent>
  );

  return (
    <PageContainer width="standard" fillViewport>
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <Headline as="h1">Collections</Headline>
            <p className="text-[15px] leading-6 text-ink-soft">
              Group judgments for a case, a topic or a client matter.
            </p>
          </div>
          {!isEmpty && (
            <DialogTrigger asChild>
              <Button className="shrink-0">
                <Plus aria-hidden />
                New collection
              </Button>
            </DialogTrigger>
          )}
        </header>
        {createDialog}
      </Dialog>

      {!isEmpty && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
            <Input
              type="search"
              placeholder="Search collections"
              aria-label="Search collections"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-9 pr-9"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <p className="text-sm tabular-nums text-ink-muted sm:ml-1">
            {searchQuery
              ? `${sortedCollections.length} of ${visibleCollections.length}`
              : `${visibleCollections.length} ${visibleCollections.length === 1 ? 'collection' : 'collections'}`}
          </p>
          <div className="flex items-center gap-2 sm:ml-auto">
            <label htmlFor="collections-sort" className="text-sm text-ink-muted">Sort by</label>
            <select
              id="collections-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'created' | 'updated' | 'name')}
              className="h-9 rounded-md border border-input bg-card px-2.5 text-sm text-foreground transition-colors hover:bg-muted"
            >
              <option value="created">Date created</option>
              <option value="updated">Last updated</option>
              <option value="name">Name</option>
            </select>
          </div>
        </div>
      )}

      {isEmpty ? (
        <section
          aria-labelledby="collections-empty-title"
          className="grid items-center gap-10 rounded-lg border border-border bg-card p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16 lg:p-12"
        >
          <div className="flex max-w-md flex-col items-start">
            <h2 id="collections-empty-title" className="text-xl font-medium text-foreground">
              No collections yet
            </h2>
            <p className="mt-3 text-[15px] leading-6 text-ink-soft">
              A collection holds the judgments for one case, topic or client matter. Search inside it, compare it with
              another collection, or run a schema extraction over all of it.
            </p>
            <p className="mt-3 text-[15px] leading-6 text-ink-soft">
              You can also add judgments to a new collection from search results or a judgment page.
            </p>
            <Button size="lg" className="mt-8" onClick={openCreateDialog}>
              <Plus aria-hidden />
              New collection
            </Button>
          </div>

          <figure aria-hidden className="flex flex-col gap-2">
            <figcaption className="text-xs text-ink-muted">Example</figcaption>
            <div className="rounded-lg border border-border bg-background p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="text-base font-medium text-foreground">Swiss franc loan appeals</span>
                <span className="shrink-0 pt-0.5 text-sm tabular-nums text-ink-muted">18 documents</span>
              </div>
              <p className="mt-1 text-sm text-ink-soft">Appellate rulings on abusive indexation clauses, 2019–2023</p>
              <ul className="mt-4 divide-y divide-border border-t border-border">
                {[
                  ["I ACa 1023/19", "Sąd Apelacyjny w Warszawie", "14 Oct 2020"],
                  ["V ACa 441/20", "Sąd Apelacyjny w Gdańsku", "3 Mar 2021"],
                  ["I ACa 78/21", "Sąd Apelacyjny w Krakowie", "22 Sep 2021"],
                ].map(([caseNo, court, date]) => (
                  <li key={caseNo} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-baseline gap-3 py-2.5 text-sm">
                    <span className="font-mono text-[13px] text-foreground">{caseNo}</span>
                    <span className="truncate text-ink-soft">{court}</span>
                    <span className="tabular-nums text-ink-muted">{date}</span>
                  </li>
                ))}
              </ul>
            </div>
          </figure>
        </section>
      ) : sortedCollections.length === 0 ? (
        <EmptyState
          title="No matching collections"
          titleAs="h2"
          description={`Nothing matches "${searchQuery}" in a name or description.`}
          icon={Search}
          secondaryAction={{
            label: "Clear search",
            onClick: () => setSearchQuery(''),
          }}
        />
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
            {paginatedCollections.map((collection) => {
              const docCount = collection.document_count ?? collection.documents.length;
              const updated = collection.updated_at && collection.updated_at !== collection.created_at;

              return (
                <EditorialCard
                  key={collection.id}
                  flat
                  clickable
                  className="group relative flex min-h-[196px] cursor-pointer flex-col gap-3 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="line-clamp-2 text-base font-medium leading-6 text-foreground">
                      <Link
                        href={`/collections/${collection.id}`}
                        className="after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none"
                      >
                        {collection.name}
                      </Link>
                    </h2>
                    <span className="shrink-0 pt-0.5 text-sm tabular-nums text-ink-muted">
                      {docCount} {docCount === 1 ? 'document' : 'documents'}
                    </span>
                  </div>

                  {collection.pair && (
                    <div>
                      <CollectionPairBadge pair={collection.pair} />
                    </div>
                  )}

                  <p className={cn("line-clamp-3 flex-1 text-sm leading-5", collection.description ? "text-ink-soft" : "text-ink-muted")}>
                    {collection.description || 'No description'}
                  </p>

                  <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                    <span className="text-xs tabular-nums text-ink-muted">
                      {updated
                        ? `Updated ${formatDateCompact(collection.updated_at)}`
                        : `Created ${formatDateCompact(collection.created_at)}`}
                    </span>
                    <div className="relative z-10 flex items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => router.push(`/collections/${collection.id}`)}
                        aria-label="Open collection"
                      >
                        Open
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteCollection(collection.id)}
                        className="size-8 text-ink-muted hover:text-destructive"
                        aria-label="Delete collection"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </EditorialCard>
              );
            })}
          </div>

          {totalPages > 1 && (
            <EditorialPagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={(page) => setCurrentPage(page)}
              totalItems={sortedCollections.length}
              itemsPerPage={ITEMS_PER_PAGE}
              itemLabel="collections"
            />
          )}
        </>
      )}

      <DeleteConfirmationDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Delete collection"
        itemName="collection"
        itemTitle={collectionToDelete ? collections.find(c => c.id === collectionToDelete)?.name : undefined}
        isDeleting={isDeleting}
        onConfirm={confirmDeleteCollection}
      />
    </PageContainer>
  );
}
