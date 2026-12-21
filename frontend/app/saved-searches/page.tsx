"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSavedSearchStore } from '@/lib/store/savedSearchStore';
import { useSearchStore } from '@/lib/store/searchStore';
import { EmptyState, PageContainer } from '@/lib/styles/components';
import { Headline } from '@/components/editorial';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Bookmark,
  Search,
  MoreVertical,
  Trash2,
  Edit,
  FolderOpen,
  Share2,
  Play,
  Plus,
} from 'lucide-react';
import type { SavedSearch, SavedSearchConfig } from '@/types/saved-search';

function SavedSearchCard({
  search,
  onExecute,
  onEdit,
  onDelete,
}: {
  search: SavedSearch;
  onExecute: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const config = search.search_config as SavedSearchConfig;
  const filterCount = countFilters(config);
  const meta = [
    search.search_mode ? (search.search_mode === 'thinking' ? 'Thinking mode' : 'Fast mode') : null,
    search.languages.length > 0 ? search.languages.map(l => l.toUpperCase()).join(', ') : null,
    filterCount > 0 ? `${filterCount} filter${filterCount > 1 ? 's' : ''}` : null,
    search.folder,
    search.last_used_at ? `Used ${formatRelativeTime(search.last_used_at)}` : null,
    search.use_count > 0 ? `${search.use_count} use${search.use_count > 1 ? 's' : ''}` : null,
  ].filter(Boolean);

  return (
    <li className="flex items-start justify-between gap-4 px-4 py-4 transition-colors hover:bg-muted/50 sm:px-5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-sm font-medium leading-5 text-foreground">{search.name}</h3>
          {search.is_shared && (
            <Share2 className="size-4 shrink-0 text-ink-muted" aria-label="Shared" />
          )}
        </div>
        {search.query && (
          <p className="truncate text-sm leading-5 text-ink-soft">“{search.query}”</p>
        )}
        {search.description && (
          <p className="line-clamp-1 text-[13px] leading-5 text-ink-muted">{search.description}</p>
        )}
        {meta.length > 0 && (
          <p className="text-[13px] leading-5 tabular-nums text-ink-muted">{meta.join(' · ')}</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button variant="outline" size="sm" onClick={onExecute}>
          <Play aria-hidden />
          Run
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${search.name}`}>
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onExecute}>
              <Play className="size-4 text-ink-muted" aria-hidden />
              Run search
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onEdit}>
              <Edit className="size-4 text-ink-muted" aria-hidden />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onDelete} className="text-destructive">
              <Trash2 className="size-4" aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

function countFilters(config: SavedSearchConfig): number {
  if (!config?.filters) return 0;
  const f = config.filters;
  let count = 0;
  if (f.keywords?.length) count++;
  if (f.legalConcepts?.length) count++;
  if (f.issuingBodies?.length) count++;
  if (f.dateFrom || f.dateTo) count++;
  if (f.jurisdictions?.length) count++;
  if (f.courtLevels?.length) count++;
  if (f.legalDomains?.length) count++;
  if (f.customMetadata && Object.keys(f.customMetadata).length > 0) count++;
  return count;
}

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

export default function SavedSearchesPage() {
  const router = useRouter();
  const { searches, isLoading, error, folders, fetchSearches, deleteSearch, recordUsage } = useSavedSearchStore();
  const searchStore = useSearchStore();

  const [filterFolder, setFilterFolder] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SavedSearch | null>(null);
  const [editTarget, setEditTarget] = useState<SavedSearch | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editFolder, setEditFolder] = useState('');

  useEffect(() => {
    fetchSearches();
  }, [fetchSearches]);

  const filteredSearches = searches.filter(s => {
    if (filterFolder && s.folder !== filterFolder) return false;
    if (searchFilter) {
      const q = searchFilter.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.query.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const executeSearch = (search: SavedSearch) => {
    recordUsage(search.id);

    // Restore search state from saved config
    const config = search.search_config as SavedSearchConfig;

    searchStore.setQuery(search.query);
    if (search.search_mode) {
      searchStore.setSearchType(search.search_mode);
    }
    if (search.languages.length > 0) {
      searchStore.setSelectedLanguages(new Set(search.languages));
    }

    // Navigate to search page - the URL params hook will trigger the search
    // Filters are passed via URL params below so the search page can restore them
    const params = new URLSearchParams();
    // Saved searches are made on the curated engine (its results view holds
    // the save dialog), so they replay there, not on the full corpus (#867).
    params.set('engine', 'curated');
    if (search.query) params.set('q', search.query);
    if (search.search_mode) params.set('mode', search.search_mode);
    if (search.languages.length > 0) params.set('lang', search.languages.join(','));

    // Add filter params
    if (config.filters) {
      const f = config.filters;
      if (f.keywords?.length) params.set('keywords', f.keywords.join(','));
      if (f.legalConcepts?.length) params.set('legalConcepts', f.legalConcepts.join(','));
      if (f.issuingBodies?.length) params.set('issuingBodies', f.issuingBodies.join(','));
      if (f.dateFrom) params.set('dateFrom', f.dateFrom);
      if (f.dateTo) params.set('dateTo', f.dateTo);
      if (f.jurisdictions?.length) params.set('jurisdictions', f.jurisdictions.join(','));
      if (f.courtLevels?.length) params.set('courtLevels', f.courtLevels.join(','));
      if (f.legalDomains?.length) params.set('legalDomains', f.legalDomains.join(','));
    }

    router.push(`/search?${params.toString()}`);
  };

  const handleDelete = async () => {
    if (deleteTarget) {
      await deleteSearch(deleteTarget.id);
      setDeleteTarget(null);
    }
  };

  const handleEdit = (search: SavedSearch) => {
    setEditTarget(search);
    setEditName(search.name);
    setEditDescription(search.description || '');
    setEditFolder(search.folder || '');
  };

  const handleSaveEdit = async () => {
    if (editTarget) {
      const { updateSearch } = useSavedSearchStore.getState();
      await updateSearch(editTarget.id, {
        name: editName,
        description: editDescription || null,
        folder: editFolder || null,
      });
      setEditTarget(null);
    }
  };

  return (
    <PageContainer>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex max-w-2xl flex-col gap-2">
          <Headline as="h1">Saved searches</Headline>
          <p className="text-[15px] leading-6 text-ink-soft">
            Queries and filters you saved, ready to run again.
          </p>
        </div>
        <Button onClick={() => router.push('/search')} variant="outline" className="shrink-0">
          <Plus aria-hidden />
          New search
        </Button>
      </header>

      {(searches.length > 0 || searchFilter) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
            <Input
              type="search"
              placeholder="Filter saved searches"
              aria-label="Filter saved searches"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="h-9 pl-9"
            />
          </div>

          {folders.length > 0 && (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Folders">
              <Button
                variant={filterFolder === null ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setFilterFolder(null)}
                aria-pressed={filterFolder === null}
              >
                All
              </Button>
              {folders.map(folder => (
                <Button
                  key={folder}
                  variant={filterFolder === folder ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setFilterFolder(folder)}
                  aria-pressed={filterFolder === folder}
                >
                  <FolderOpen className="size-4 text-ink-muted" aria-hidden />
                  {folder}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          {[1, 2, 3].map(i => (
            <div key={i} className="flex flex-col gap-2 border-b border-border px-5 py-4 last:border-b-0">
              <div className="h-5 w-48 animate-pulse rounded-sm bg-muted" />
              <div className="h-5 w-72 max-w-full animate-pulse rounded-sm bg-muted" />
              <div className="h-4 w-56 animate-pulse rounded-sm bg-muted" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-card p-6">
          <p className="text-sm text-foreground">Saved searches could not be loaded</p>
          <p className="text-sm text-ink-soft">{error}</p>
          <Button variant="outline" size="sm" onClick={() => fetchSearches()}>
            Try again
          </Button>
        </div>
      ) : filteredSearches.length === 0 ? (
        <div className="rounded-lg border border-border bg-card">
          <EmptyState
            icon={searchFilter ? Search : Bookmark}
            title={searchFilter ? 'No matching saved searches' : 'No saved searches yet'}
            titleAs="h2"
            description={
              searchFilter
                ? `Nothing matches “${searchFilter}” in a name, query or description.`
                : 'Run a search, then use Save search above the results to keep it here.'
            }
            {...(searchFilter
              ? { secondaryAction: { label: 'Clear filter', onClick: () => setSearchFilter('') } }
              : { primaryAction: { label: 'Go to search', onClick: () => router.push('/search') } })}
          />
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {filteredSearches.map(search => (
            <SavedSearchCard
              key={search.id}
              search={search}
              onExecute={() => executeSearch(search)}
              onEdit={() => handleEdit(search)}
              onDelete={() => setDeleteTarget(search)}
            />
          ))}
        </ul>
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete saved search</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.name}” will be deleted. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Dialog */}
      <AlertDialog open={!!editTarget} onOpenChange={() => setEditTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Edit saved search</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="saved-search-name" className="text-sm font-medium">Name</label>
              <Input
                id="saved-search-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Search name"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="saved-search-description" className="text-sm font-medium">
                Description <span className="font-normal text-ink-muted">optional</span>
              </label>
              <Input
                id="saved-search-description"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="saved-search-folder" className="text-sm font-medium">
                Folder <span className="font-normal text-ink-muted">optional</span>
              </label>
              <Input
                id="saved-search-folder"
                value={editFolder}
                onChange={(e) => setEditFolder(e.target.value)}
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleSaveEdit} disabled={!editName.trim()}>
              Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}
