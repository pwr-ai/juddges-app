"use client";

import { FC } from "react";
import { SearchDocument } from "@/types/search";
import Link from "next/link";
import { Pencil, ArrowLeft, X } from "lucide-react";
import CollectionDocumentsTable from "@/components/collection-documents-table";
import { Button } from "@/components/ui/button";
import { Headline } from "@/components/editorial";
import { DeleteConfirmationDialog, PageContainer } from "@/lib/styles/components";
import CollectionLoadingSkeleton from "./_components/CollectionLoadingSkeleton";
import AddDocumentsDialog from "./_components/AddDocumentsDialog";
import EditCollectionForm from "./_components/EditCollectionForm";
import DocumentsToolbar from "./_components/DocumentsToolbar";
import DocumentsCardGrid from "./_components/DocumentsCardGrid";
import EmptyCollectionState from "./_components/EmptyCollectionState";
import { useCollection, ITEMS_PER_PAGE, INITIAL_LOAD_LIMIT } from "./_components/useCollection";
import type { CollectionWithDocuments } from "@/types/collection";
import { useEffect } from "react";
import { useCollectionDetail } from "@/contexts/CollectionDetailContext";

interface CollectionClientProps {
  id: string;
  initialCollection: CollectionWithDocuments;
}

const CollectionClient: FC<CollectionClientProps> = ({ id, initialCollection }) => {
  const { setCollectionDetail } = useCollectionDetail();
  const {
    router,
    collection,
    documents,
    loadingDocuments,
    newDocumentIds,
    setNewDocumentIds,
    isLoading,
    isAdding,
    isEditing,
    setIsEditing,
    isClosing,
    setIsClosing,
    editName,
    setEditName,
    editDescription,
    setEditDescription,
    isTipDismissed,
    setIsTipDismissed,
    deleteDialogOpen,
    setDeleteDialogOpen,
    isDeleting,
    isAddDocumentDialogOpen,
    setIsAddDocumentDialogOpen,
    searchQuery,
    setSearchQuery,
    currentPage,
    setCurrentPage,
    allDocumentsLoaded,
    isLoadingAll,
    totalDocumentCount,
    viewMode,
    isLoadingFullTable,
    fullTableProgress,
    filteredDocumentIds,
    totalPages,
    paginatedDocumentIds,
    handleLoadAllDocuments,
    handleViewModeChange,
    handleAddDocuments,
    handleRemoveDocument,
    handleUpdateCollection,
    handleDeleteCollection,
  } = useCollection(id, initialCollection);

  useEffect(() => {
    if (!collection) {
      return;
    }
    setCollectionDetail({
      id: collection.id,
      name: collection.name,
      description: collection.description,
    });
    return () => {
      setCollectionDetail((current) =>
        current?.id === collection.id ? null : current
      );
    };
  }, [collection, setCollectionDetail]);

  if (isLoading) {
    return <CollectionLoadingSkeleton />;
  }

  if (!collection) {
    return <PageContainer width="standard" fillViewport><p className="text-sm text-ink-soft">This collection was not found. It may have been deleted.</p></PageContainer>;
  }

  return (
    <PageContainer width="standard" fillViewport>
      <div className="flex flex-col gap-4">
        <Link
          href="/collections"
          className="-ml-2 inline-flex h-8 items-center gap-1.5 self-start rounded-md px-2 text-sm text-ink-soft transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Collections
        </Link>

        {isEditing ? (
          <EditCollectionForm
            editName={editName}
            setEditName={setEditName}
            editDescription={editDescription}
            setEditDescription={setEditDescription}
            isClosing={isClosing}
            onSave={handleUpdateCollection}
            onCancel={() => {
              setIsClosing(true);
              setTimeout(() => {
                setIsEditing(false);
                setIsClosing(false);
                setEditName("");
                setEditDescription("");
              }, 300);
            }}
          />
        ) : (
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex min-w-0 max-w-3xl flex-col gap-2">
              <Headline as="h1" className="break-words">{collection.name}</Headline>
              {collection.description && (
                <p className="text-[15px] leading-6 text-ink-soft">{collection.description}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setEditName(collection.name);
                  setEditDescription(collection.description ?? "");
                  setIsEditing(true);
                }}
                aria-label="Edit collection"
              >
                <Pencil aria-hidden />
                Edit
              </Button>
              <AddDocumentsDialog
                open={isAddDocumentDialogOpen}
                onOpenChange={setIsAddDocumentDialogOpen}
                newDocumentIds={newDocumentIds}
                setNewDocumentIds={setNewDocumentIds}
                onAddDocuments={handleAddDocuments}
                isAdding={isAdding}
              />
            </div>
          </header>
        )}
      </div>

      <div>
        {collection.documents.length > 0 && (
          <>
            <DocumentsToolbar
              loadedDocumentCount={collection.documents.length}
              totalDocumentCount={totalDocumentCount}
              allDocumentsLoaded={allDocumentsLoaded}
              initialLoadLimit={INITIAL_LOAD_LIMIT}
              viewMode={viewMode}
              onViewModeChange={handleViewModeChange}
              isLoadingFullTable={isLoadingFullTable}
              fullTableProgress={fullTableProgress}
              isLoadingAll={isLoadingAll}
              onLoadAllDocuments={handleLoadAllDocuments}
              showSearch={collection.documents.length > 3}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              filteredCount={filteredDocumentIds.length}
            />
          </>
        )}

        {/* Full-columns table view */}
        {viewMode === 'table' && collection.documents.length > 0 && (
          <CollectionDocumentsTable
            documents={collection.documents
              .map((docId) => documents.get(String(docId)))
              .filter((d): d is SearchDocument => Boolean(d))}
            collectionName={collection.name}
            searchQuery={searchQuery}
          />
        )}

        {/* Card grid (existing) */}
        {viewMode === 'cards' && (
          <DocumentsCardGrid
            collectionDocumentIds={collection.documents}
            documents={documents}
            loadingDocuments={loadingDocuments}
            paginatedDocumentIds={paginatedDocumentIds}
            onRemoveDocument={handleRemoveDocument}
            searchQuery={searchQuery}
            filteredDocumentIds={filteredDocumentIds}
            setSearchQuery={setSearchQuery}
            totalPages={totalPages}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
            setCurrentPageValue={setCurrentPage}
            itemsPerPage={ITEMS_PER_PAGE}
          />
        )}

        {collection.documents.length === 0 && (
          <EmptyCollectionState
            newDocumentIds={newDocumentIds}
            setNewDocumentIds={setNewDocumentIds}
            onAddDocuments={handleAddDocuments}
            isAdding={isAdding}
            onGoToSearch={() => router.push('/search')}
          />
        )}

        {/* Help text for small collections */}
        {collection && collection.documents.length > 0 && collection.documents.length < 3 && !isTipDismissed && (
          <div className="mt-6 flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-4">
            <p className="text-sm leading-6 text-ink-soft">
              Add more judgments from search results, or paste their IDs with Add judgments.
            </p>
            <button
              type="button"
              onClick={() => setIsTipDismissed(true)}
              className="-m-1 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Dismiss tip"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Delete collection"
        itemName="collection"
        itemTitle={collection?.name}
        isDeleting={isDeleting}
        onConfirm={handleDeleteCollection}
      />
    </PageContainer>
  );
}

export default CollectionClient;
