"use client";

import React from "react";
import { SidebarTrigger } from "./ui/sidebar";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LanguageContext";
import { useRouter, usePathname, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { VariantButton, UserAvatar, UserCard, Badge } from "@/lib/styles/components";

import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSearchStore } from "@/lib/store/searchStore";
import { X, Trash2, Pencil, Printer, FileText, BookmarkPlus, ExternalLink, ArrowLeft, MessageSquare, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/lib/styles/components/tooltip";
import { SaveToCollectionPopover } from "@/lib/styles/components/save-to-collection-popover";
import { logger } from "@/lib/logger";
import { useNavigationGuardStore } from "@/lib/store/navigationGuardStore";
import { useCollectionDetail } from "@/contexts/CollectionDetailContext";

/**
 * Context title in the top bar. Pages that render their own `h1` get a plain
 * paragraph here so each page has exactly one `h1`; pass `asHeading` only on
 * routes where the top bar is the page title.
 */
function NavbarHeading({
  children,
  asHeading = false,
}: {
  children: React.ReactNode;
  asHeading?: boolean;
}): React.ReactElement {
  const Tag = asHeading ? "h1" : "p";
  return (
    <Tag className="truncate font-sans text-[15px] font-medium leading-6 tracking-normal text-foreground">
      {children}
    </Tag>
  );
}

export function Navbar(): React.ReactElement {
  const { user } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const requestNavigation = useNavigationGuardStore((state) => state.request);
  const pathname = usePathname();
  const params = useParams();
  const searchParams = useSearchParams();
  const { collectionDetail, setCollectionDetail } = useCollectionDetail();
  const [isUserCardOpen, setIsUserCardOpen] = React.useState(false);
  const [collectionName, setCollectionName] = React.useState<string | null>(null);
  const [isEditingTitle, setIsEditingTitle] = React.useState(false);
  const [editingTitle, setEditingTitle] = React.useState("");
  const [isDeletingCollection, setIsDeletingCollection] = React.useState(false);
  // Fetched document metadata, keyed by the document id it was fetched for.
  const [fetchedMetadata, setFetchedMetadata] = React.useState<{ id: string; data: any } | null>(null);
  const [isCollectionPopoverOpen, setIsCollectionPopoverOpen] = React.useState(false);

  // Check if we're on the dashboard page, chat page, search page, collections page, extractions page, or schemas page
  const isDashboard = pathname === "/";
  const isChat = pathname === "/chat" || pathname.startsWith("/chat/");
  const isSearch = pathname === "/search";
  const isCollections = pathname === "/collections" || pathname.startsWith("/collections/");
  const isCollectionDetail = pathname?.startsWith("/collections/") && pathname !== "/collections" && params?.id;
  const isDocumentPage = pathname?.startsWith("/documents/") && params?.id;
  const isSchemas = pathname === "/schemas" || pathname.startsWith("/schemas/");
  const isPrecedents = pathname === "/precedents";
  const isExtract = pathname === "/extract";
  const isExtractions = pathname === "/extractions";
  const isExtractionResults = pathname?.startsWith("/extractions/") && params?.id;

  // Get search type from store to show AI badge when thinking mode is active
  const searchType = useSearchStore((state) => state.searchType);

  // Fetch document metadata when on document page. Everything shown is derived
  // from the route + the id-keyed fetch result, so nothing is reset in the effect.
  const documentId = isDocumentPage && params?.id && user ? String(params.id) : null;
  React.useEffect(() => {
    if (!documentId) return;
    let cancelled = false;
    const fetchMetadata = async () => {
      try {
        const res = await fetch(`/api/documents/${documentId}/metadata`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setFetchedMetadata({ id: documentId, data });
        }
      } catch (error) {
        logger.error('Failed to fetch document metadata for navbar:', error);
      }
    };
    fetchMetadata();
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  const fullMetadata = documentId && fetchedMetadata?.id === documentId ? fetchedMetadata.data : null;
  const documentMetadata: { document_number?: string | null; document_id?: string } | null = fullMetadata;
  const htmlUrl = documentId ? `/api/documents/${documentId}/html` : '';

  const collectionId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const collectionData =
    isCollectionDetail && collectionDetail?.id === collectionId
      ? collectionDetail
      : null;

  // Keep the editable label aligned with the page-hydrated collection
  // (adjusted during render when collectionData changes, not in an effect).
  const [prevCollectionData, setPrevCollectionData] = React.useState(collectionData);
  if (prevCollectionData !== collectionData) {
    setPrevCollectionData(collectionData);
    setCollectionName(collectionData ? collectionData.name : null);
  }

  const handleTitleClick = (): void => {
    if (collectionData) {
      setEditingTitle(collectionData.name);
      setIsEditingTitle(true);
    }
  };

  const handleTitleSave = async (): Promise<void> => {
    if (!editingTitle.trim() || !collectionData || !params?.id) {
      setIsEditingTitle(false);
      return;
    }

    if (editingTitle === collectionData.name) {
      setIsEditingTitle(false);
      return;
    }

    const collectionId = Array.isArray(params.id) ? params.id[0] : params.id;
    try {
      const res = await fetch(`/api/collections/${collectionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editingTitle }),
      });
      if (res.ok) {
        setCollectionDetail(prev => prev ? { ...prev, name: editingTitle } : null);
        setCollectionName(editingTitle);
        setIsEditingTitle(false);
        toast.success("Collection renamed");
        // Refresh the page to update the collection data
        router.refresh();
      } else {
        throw new Error('Failed to update collection');
      }
    } catch (error) {
      logger.error('Failed to update collection name', error);
      toast.error("Couldn't rename the collection");
      setEditingTitle(collectionData.name);
    }
  };

  const handleTitleCancel = (): void => {
    setEditingTitle("");
    setIsEditingTitle(false);
  };

  const handleDeleteCollection = async (): Promise<void> => {
    if (!collectionData || !params?.id || isDeletingCollection) {
      return;
    }

    if (!confirm(`Delete "${collectionData.name}"? This can't be undone.`)) {
      return;
    }

    setIsDeletingCollection(true);
    const collectionId = Array.isArray(params.id) ? params.id[0] : params.id;
    try {
      const res = await fetch(`/api/collections/${collectionId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        toast.success("Collection deleted");
        router.push('/collections');
      } else {
        throw new Error('Failed to delete collection');
      }
    } catch (error) {
      logger.error('Failed to delete collection', error);
      toast.error("Couldn't delete the collection");
    } finally {
      setIsDeletingCollection(false);
    }
  };

  // Document action handlers
  const handlePrint = async (): Promise<void> => {
    if (!htmlUrl) return;

    try {
      const res = await fetch(htmlUrl, { cache: 'no-store' });
      const htmlString = await res.text();

      const printWindow = window.open('', '_blank');
      if (printWindow && htmlString) {
        printWindow.document.write(htmlString);
        printWindow.document.close();
        printWindow.onload = () => {
          printWindow.focus();
          printWindow.print();
        };
        setTimeout(() => {
          printWindow.focus();
          printWindow.print();
        }, 500);
      }
    } catch (error) {
      logger.error('Failed to print document:', error);
      toast.error("Couldn't print the document");
    }
  };

  const handleOpenInNewTab = (): void => {
    if (htmlUrl) {
      window.open(htmlUrl, '_blank');
    }
  };

  return (
    <header className={cn(
      "flex h-16 min-h-16 shrink-0 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8",
      "bg-background border-b border-border",
      "sticky top-0 z-30",
      isCollectionDetail && collectionData && user ? "relative" : ""
    )}>
      <div className="flex min-w-0 items-center gap-3">
        {user && (
          <SidebarTrigger className={cn(
            "-ml-2 size-8 rounded-md border-0 bg-transparent shadow-none",
            "text-ink-muted hover:bg-muted hover:text-foreground active:bg-border/70",
            "pointer-coarse:size-11",
            "transition-[color,background-color]"
          )} />
        )}
        {isDocumentPage && user && (() => {
          const from = searchParams.get('from');
          const chatId = searchParams.get('chatId');
          const collectionId = searchParams.get('collectionId');

          const getBackUrl = (): string | null => {
            if (from === 'chat' && chatId) {
              return `/chat/${chatId}`;
            } else if (from === 'collection' && collectionId) {
              return `/collections/${collectionId}`;
            } else if (from === 'search') {
              return '/search';
            } else if (from === 'collections') {
              return '/collections';
            }
            return null;
          };

          const backUrl = getBackUrl();
          const shouldShowBackButton = backUrl ? backUrl !== pathname : true;

          const getBackButtonInfo = (): { label: string; icon: React.ComponentType<{ className?: string }> } => {
            if (from === 'chat' && chatId) {
              return { label: 'Back to chat', icon: MessageSquare };
            } else if (from === 'collection' && collectionId) {
              return { label: 'Back to collection', icon: FolderOpen };
            } else if (from === 'search') {
              return { label: 'Back to search', icon: FileText };
            } else if (from === 'collections') {
              return { label: 'Back to collections', icon: FolderOpen };
            } else {
              return { label: 'Back', icon: ArrowLeft };
            }
          };

          const backButtonInfo = getBackButtonInfo();
          const BackIcon = backButtonInfo.icon;

          const handleBack = (): void => {
            if (backUrl) {
              requestNavigation(() => router.push(backUrl));
            } else {
              const hasHistory = typeof window !== 'undefined' &&
                (window.history.length > 1 ||
                  (document.referrer &&
                    document.referrer.startsWith(window.location.origin)));

              if (hasHistory) {
                requestNavigation(() => router.back());
              } else {
                requestNavigation(() => router.push("/"));
              }
            }
          };

          if (!shouldShowBackButton) return null;

          return (
            <VariantButton intent="icon"
              icon={BackIcon}
              onClick={handleBack}
              aria-label={backButtonInfo.label}
              variant="muted"
              size="md"
              className="shrink-0"
            />
          );
        })()}
        {isDashboard && user && (
          <NavbarHeading>Dashboard</NavbarHeading>
        )}
        {isChat && user && (
          <NavbarHeading>Assistant</NavbarHeading>
        )}
        {isSearch && user && (
          <NavbarHeading>Search</NavbarHeading>
        )}
        {isCollections && user && !isCollectionDetail && (
          <NavbarHeading>Collections</NavbarHeading>
        )}
        {isCollectionDetail && user && (
          <NavbarHeading>Collection</NavbarHeading>
        )}
        {isSchemas && user && (
          <NavbarHeading>Schemas</NavbarHeading>
        )}
        {isPrecedents && user && (
          <NavbarHeading>Precedent search</NavbarHeading>
        )}
      </div>

      {isCollectionDetail && collectionData && user && (
        <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-2 md:flex">
          {isEditingTitle ? (
            <div className="flex items-center gap-2">
              <Input
                value={editingTitle}
                onChange={(e) => setEditingTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleTitleSave();
                  } else if (e.key === 'Escape') {
                    handleTitleCancel();
                  }
                }}
                onBlur={handleTitleSave}
                autoFocus
                aria-label="Collection name"
                className="h-8 w-[min(28rem,40vw)] text-center text-[15px] font-medium"
              />
              <VariantButton intent="icon"
                icon={X}
                onClick={handleTitleCancel}
                variant="muted"
                size="sm"
                aria-label="Cancel renaming"
              />
            </div>
          ) : (
            <div className="flex min-w-0 max-w-md items-center gap-1">
              <p
                className={cn(
                  "font-sans text-[15px] font-medium leading-6 tracking-normal text-foreground",
                  "select-none",
                  "truncate",
                  "max-w-sm",
                  "text-center"
                )}
                title={collectionName || collectionData.name}
              >
                {collectionName || collectionData.name}
              </p>
              <div className="flex items-center shrink-0">
                <VariantButton intent="icon"
                  icon={Pencil}
                  onClick={handleTitleClick}
                  variant="muted"
                  size="sm"
                  aria-label="Rename collection"
                  className="shrink-0"
                />
                <VariantButton intent="icon"
                  icon={Trash2}
                  onClick={handleDeleteCollection}
                  variant="muted"
                  size="sm"
                  aria-label="Delete collection"
                  disabled={isDeletingCollection}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-1 items-center gap-3">
        {isExtract && user && (
          <NavbarHeading>Configure extraction</NavbarHeading>
        )}
        {isExtractions && user && (
          <NavbarHeading>Extractions</NavbarHeading>
        )}
        {isExtractionResults && user && (
          <NavbarHeading>Extraction results</NavbarHeading>
        )}
        {isDocumentPage && user && (
          <div className="flex min-w-0 items-center gap-3">
            <NavbarHeading>Judgment</NavbarHeading>
            {documentMetadata && (
              <div className="hidden min-w-0 items-center gap-2 border-l border-border pl-3 lg:flex">
                <span className="sr-only">Case number</span>
                <span className="truncate font-mono text-sm text-foreground">
                  {documentMetadata.document_number || documentMetadata.document_id}
                </span>
              </div>
            )}
            {fullMetadata && (
              <div className="hidden items-center gap-2 border-l border-border pl-3 xl:flex">
                {fullMetadata.document_type && (
                  <Badge variant="secondary" className="text-xs whitespace-normal break-words">
                    {fullMetadata.document_type.replace(/_/g, ' ').replace(/^\w/, (l: string) => l.toUpperCase())}
                  </Badge>
                )}
                {fullMetadata.language && (
                  <Badge variant="outline" className="text-xs whitespace-normal break-words">
                    {fullMetadata.language.toUpperCase()}
                  </Badge>
                )}
              </div>
            )}
            {fullMetadata && (
              <TooltipProvider>
                <div className="flex items-center gap-1 border-l border-border pl-3">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <VariantButton intent="icon"
                        icon={Printer}
                        onClick={handlePrint}
                        aria-label="Print"
                        variant="muted"
                        size="md"
                      />
                    </TooltipTrigger>
                    <TooltipContent>Print</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <VariantButton intent="icon"
                        icon={ExternalLink}
                        onClick={handleOpenInNewTab}
                        aria-label="Open in a new tab"
                        variant="muted"
                        size="md"
                      />
                    </TooltipTrigger>
                    <TooltipContent>Open in a new tab</TooltipContent>
                  </Tooltip>

                  <Popover open={isCollectionPopoverOpen} onOpenChange={setIsCollectionPopoverOpen}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <PopoverTrigger asChild>
                          <VariantButton intent="icon"
                            icon={BookmarkPlus}
                            aria-label="Add to collection"
                            variant="muted"
                            size="md"
                          />
                        </PopoverTrigger>
                      </TooltipTrigger>
                      <TooltipContent>Add to collection</TooltipContent>
                    </Tooltip>
                    <PopoverContent
                      align="end"
                      side="bottom"
                      sideOffset={8}
                      className="z-[100] w-auto border-0 bg-transparent p-0 shadow-none"
                      onInteractOutside={(e) => {
                        const target = e.target as HTMLElement;
                        if (
                          target.closest('[data-slot="save-to-collection-popover"]') ||
                          target.closest('[data-radix-select-viewport]') ||
                          target.closest('[role="listbox"]') ||
                          target.closest('[data-radix-popper-content-wrapper]')
                        ) {
                          e.preventDefault();
                        }
                      }}
                    >
                      <div data-slot="save-to-collection-popover">
                        <SaveToCollectionPopover
                          documents={fullMetadata ? [{
                            document_id: fullMetadata.document_id,
                            document_type: fullMetadata.document_type,
                            title: fullMetadata.title || null,
                            date_issued: fullMetadata.date_issued || null,
                            issuing_body: fullMetadata.issuing_body ? (typeof fullMetadata.issuing_body === 'object' ? fullMetadata.issuing_body as { name: string; jurisdiction?: string; type: string } : { name: String(fullMetadata.issuing_body), type: 'unknown' }) : null,
                            language: fullMetadata.language || null,
                            document_number: fullMetadata.document_number || null,
                            country: fullMetadata.country || null,
                            full_text: null,
                            summary: fullMetadata.summary || null,
                            thesis: fullMetadata.thesis || null,
                            legal_references: null,
                            legal_concepts: null,
                            keywords: fullMetadata.keywords || null,
                            score: null,
                            court_name: fullMetadata.court_name || null,
                            department_name: fullMetadata.department_name || null,
                            presiding_judge: fullMetadata.presiding_judge || null,
                            judges: fullMetadata.judges || null,
                            parties: fullMetadata.parties || null,
                            outcome: fullMetadata.outcome || null,
                            legal_bases: fullMetadata.legal_bases || null,
                            extracted_legal_bases: fullMetadata.extracted_legal_bases || null,
                            references: fullMetadata.references || null,
                            factual_state: null,
                            legal_state: null,
                          }] : []}
                          onClose={() => setIsCollectionPopoverOpen(false)}
                        />
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </TooltipProvider>
            )}
          </div>
        )}
      </div>


      <div className="flex shrink-0 items-center gap-2">
        {user ? (
          // Authenticated user controls
          <>
            <Popover open={isUserCardOpen} onOpenChange={setIsUserCardOpen}>
              <PopoverTrigger asChild>
                <button
                  className="rounded-full transition-transform duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2"
                  aria-label="Account menu"
                >
                  <UserAvatar clickable={true} />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                side="bottom"
                sideOffset={8}
                className="w-auto p-0 border-0 shadow-none bg-transparent"
              >
                <UserCard onClose={() => setIsUserCardOpen(false)} />
              </PopoverContent>
            </Popover>
          </>
        ) : (
          // Unauthenticated user controls
          <>
            <nav aria-label={t('navigation.publicLabel')} className="mr-2 hidden items-center gap-1 md:flex">
              {/* Guests only: every link here must be on the public route
                  policy (all four are). The public /changelog is reached
                  through the footer. Signed-in users reach these through the
                  footer too. */}
              {[
                { href: "/about", label: t('navigation.about') },
                { href: "/publications", label: t('navigation.publications') },
                { href: "/blog", label: t('navigation.blog') },
                { href: "/onboarding", label: t('navigation.gettingStarted') },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex h-8 items-center rounded-md px-3 text-sm",
                    "text-ink-soft hover:bg-muted hover:text-foreground active:bg-border/70",
                    "transition-[color,background-color] duration-150"
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => requestNavigation(() => router.push("/auth/login"))}
              className="font-normal text-ink-soft hover:bg-muted hover:text-foreground"
            >
              {t('navigation.signIn')}
            </Button>

            <Button
              size="sm"
              onClick={() => requestNavigation(() => router.push("/auth/sign-up"))}
            >
              {t('navigation.signUp')}
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
