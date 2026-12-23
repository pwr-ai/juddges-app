"use client";

import { useState } from 'react';
import { useSearchStore } from '@/lib/store/searchStore';
import { useSavedSearchStore } from '@/lib/store/savedSearchStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
 Dialog,
 DialogContent,
 DialogDescription,
 DialogFooter,
 DialogHeader,
 DialogTitle,
 DialogTrigger,
} from '@/components/ui/dialog';
import { Bookmark, Check } from 'lucide-react';
import type { SavedSearchConfig } from '@/types/saved-search';

interface SaveSearchDialogProps {
 trigger?: React.ReactNode;
}

export function SaveSearchDialog({ trigger }: SaveSearchDialogProps) {
 const [open, setOpen] = useState(false);
 const [name, setName] = useState('');
 const [description, setDescription] = useState('');
 const [folder, setFolder] = useState('');
 const [isShared, setIsShared] = useState(false);
 const [isSaving, setIsSaving] = useState(false);
 const [saved, setSaved] = useState(false);

 const searchStore = useSearchStore();
 const { createSearch, folders } = useSavedSearchStore();

 const handleSave = async () => {
 if (!name.trim()) return;

 setIsSaving(true);

 // Capture current search state
 const config: SavedSearchConfig = {
 filters: {
 keywords: Array.from(searchStore.filters.keywords),
 legalConcepts: Array.from(searchStore.filters.legalConcepts),
 issuingBodies: Array.from(searchStore.filters.issuingBodies),
 languages: Array.from(searchStore.filters.languages),
 dateFrom: searchStore.filters.dateFrom?.toISOString()?.split('T')[0],
 dateTo: searchStore.filters.dateTo?.toISOString()?.split('T')[0],
 jurisdictions: Array.from(searchStore.filters.jurisdictions),
 courtLevels: Array.from(searchStore.filters.courtLevels),
 legalDomains: Array.from(searchStore.filters.legalDomains),
 customMetadata: searchStore.filters.customMetadata,
 },
 pageSize: searchStore.pageSize,
 };

 const result = await createSearch({
 name: name.trim(),
 description: description.trim() || undefined,
 folder: folder.trim() || undefined,
 query: searchStore.query,
 search_config: config,
 languages: Array.from(searchStore.selectedLanguages),
 search_mode: searchStore.searchType,
 is_shared: isShared,
 });

 setIsSaving(false);

 if (result) {
 setSaved(true);
 setTimeout(() => {
 setOpen(false);
 // Reset form after close animation
 setTimeout(() => {
 setName('');
 setDescription('');
 setFolder('');
 setIsShared(false);
 setSaved(false);
 }, 200);
 }, 800);
 }
 };

 const defaultTrigger = (
 <Button variant="outline" size="sm">
 <Bookmark aria-hidden />
 Save search
 </Button>
 );

 const languages = Array.from(searchStore.selectedLanguages).map(l => l.toUpperCase()).join(', ');
 const activeFilterCount = searchStore.getActiveFilterCount();

 return (
 <Dialog open={open} onOpenChange={setOpen}>
 <DialogTrigger asChild>
 {trigger || defaultTrigger}
 </DialogTrigger>
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle className="text-lg font-medium">Save search</DialogTitle>
 <DialogDescription>
 Keep this query and its filters under Saved searches.
 </DialogDescription>
 </DialogHeader>

      {saved ? (
        <div className="flex min-h-72 flex-col items-center justify-center gap-2" role="status">
          <Check className="size-5 text-primary" aria-hidden />
          <p className="text-sm font-medium text-foreground">Search saved</p>
        </div>
      ) : (
 <>
 <div className="flex flex-col gap-4">
 <div className="flex flex-col gap-2">
 <label htmlFor="save-search-name" className="text-sm font-medium">Name</label>
 <Input
 id="save-search-name"
 value={name}
 onChange={(e) => setName(e.target.value)}
 placeholder={searchStore.query ? `“${searchStore.query.slice(0, 50)}”` : 'Name this search'}
 autoFocus
 />
 </div>
 <div className="flex flex-col gap-2">
 <label htmlFor="save-search-description" className="text-sm font-medium">
 Description <span className="font-normal text-ink-muted">optional</span>
 </label>
 <Input
 id="save-search-description"
 value={description}
 onChange={(e) => setDescription(e.target.value)}
 />
 </div>
 <div className="flex flex-col gap-2">
 <label htmlFor="save-search-folder" className="text-sm font-medium">
 Folder <span className="font-normal text-ink-muted">optional</span>
 </label>
 <Input
 id="save-search-folder"
 value={folder}
 onChange={(e) => setFolder(e.target.value)}
 list="saved-search-folders"
 />
 {folders.length > 0 && (
 <datalist id="saved-search-folders">
 {folders.map(f => (
 <option key={f} value={f} />
 ))}
 </datalist>
 )}
 </div>
 <label htmlFor="share-search" className="flex min-h-8 items-center gap-2 text-sm text-ink-soft">
 <input
 type="checkbox"
 id="share-search"
 checked={isShared}
 onChange={(e) => setIsShared(e.target.checked)}
 className="size-4 rounded-sm border-input accent-primary"
 />
 Share with team members
 </label>

 <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-border pt-4 text-[13px] leading-5">
 {searchStore.query && (
 <>
 <dt className="text-ink-muted">Query</dt>
 <dd className="truncate text-foreground">“{searchStore.query}”</dd>
 </>
 )}
 <dt className="text-ink-muted">Mode</dt>
 <dd className="text-foreground">{searchStore.searchType === 'thinking' ? 'Thinking' : 'Fast'}</dd>
 {languages && (
 <>
 <dt className="text-ink-muted">Languages</dt>
 <dd className="text-foreground">{languages}</dd>
 </>
 )}
 {activeFilterCount > 0 && (
 <>
 <dt className="text-ink-muted">Filters</dt>
 <dd className="tabular-nums text-foreground">{activeFilterCount} active</dd>
 </>
 )}
 </dl>
 </div>

 <DialogFooter>
 <Button variant="ghost" onClick={() => setOpen(false)}>
 Cancel
 </Button>
 <Button onClick={handleSave} disabled={!name.trim() || isSaving} className="min-w-28">
 {isSaving ? 'Saving…' : 'Save search'}
 </Button>
 </DialogFooter>
 </>
 )}
 </DialogContent>
 </Dialog>
 );
}
