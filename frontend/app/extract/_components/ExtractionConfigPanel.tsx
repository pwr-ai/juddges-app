import { Plus, Link as LinkIcon, FolderOpen, FileCode, Info, Layers, Loader2 } from "lucide-react";
import { ExtractionSchema } from "@/types/extraction_schemas";
import { SchemaPreview } from "@/lib/styles/components/schema-preview";
import { SearchableDropdownButton } from "@/lib/styles/components";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collection, CollectionDocument, formatName } from "./types";
import { DocumentSelector } from "./DocumentSelector";

interface ExtractionConfigPanelProps {
  hasUrlPreselection: boolean;
  isFetching: boolean;
  isLoading: boolean;
  collections: Collection[];
  schemas: ExtractionSchema[];
  selectedCollection: string;
  onSelectCollection: (value: string) => void;
  selectedSchema: string;
  onSelectSchema: (value: string) => void;
  selectedLanguage: string;
  onSelectLanguage: (value: string) => void;
  selectedSchemaObject: ExtractionSchema | null | undefined;
  collectionDocuments: CollectionDocument[];
  isLoadingDocuments: boolean;
  documentsError: string | null;
  isDocumentsExpanded: boolean;
  onToggleExpanded: () => void;
  selectedDocuments: Set<string>;
  onToggleDocument: (documentId: string) => void;
  onSelectAll: () => void;
  onNavigateToCollection: () => void;
  onGenerateSchema: () => void;
  onExtract: () => void;
  onOpenBulkExtraction: () => void;
}

export function ExtractionConfigPanel({
  hasUrlPreselection,
  isFetching,
  isLoading,
  collections,
  schemas,
  selectedCollection,
  onSelectCollection,
  selectedSchema,
  onSelectSchema,
  selectedLanguage,
  onSelectLanguage,
  selectedSchemaObject,
  collectionDocuments,
  isLoadingDocuments,
  documentsError,
  isDocumentsExpanded,
  onToggleExpanded,
  selectedDocuments,
  onToggleDocument,
  onSelectAll,
  onNavigateToCollection,
  onGenerateSchema,
  onExtract,
  onOpenBulkExtraction,
}: ExtractionConfigPanelProps) {
  const noDocuments = !!(selectedCollection && collectionDocuments.length === 0);
  const selectedCount = selectedDocuments.size;
  const canExtract =
    !!selectedCollection &&
    !!selectedSchema &&
    !isLoading &&
    !isFetching &&
    !isLoadingDocuments &&
    !noDocuments &&
    selectedCount > 0;

  return (
    <section
      id="extraction-form-section"
      aria-label="New extraction"
      className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-col gap-6">
          {hasUrlPreselection && (
            <p className="flex items-center gap-2 text-sm text-ink-muted">
              <LinkIcon className="size-4" aria-hidden />
              Collection and schema taken from the link
            </p>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">Collection</span>
            <SearchableDropdownButton
              icon={<FolderOpen className="size-4" />}
              label={isFetching ? "Loading collections" : "Select a collection"}
              value={selectedCollection}
              options={collections.map((collection) => {
                const docCount = collection.document_count ?? collection.documents?.length ?? 0;
                return {
                  value: collection.id,
                  label: collection.name,
                  description: collection.description || undefined,
                  badge: String(docCount),
                };
              })}
              onChange={onSelectCollection}
              disabled={isFetching}
              searchPlaceholder="Search collections"
              maxHeight="max-h-[300px]"
            />
          </div>

          {selectedCollection && (
            <DocumentSelector
              collectionDocuments={collectionDocuments}
              isLoadingDocuments={isLoadingDocuments}
              documentsError={documentsError}
              isDocumentsExpanded={isDocumentsExpanded}
              onToggleExpanded={onToggleExpanded}
              selectedDocuments={selectedDocuments}
              onToggleDocument={onToggleDocument}
              onSelectAll={onSelectAll}
              onNavigateToCollection={onNavigateToCollection}
            />
          )}

          <div className="flex flex-col gap-2">
            <div className="flex h-8 items-center justify-between gap-3">
              <span className="text-sm font-medium text-foreground">Schema</span>
              <Button variant="ghost" size="sm" onClick={onGenerateSchema} className="-mr-2 text-ink-soft">
                <Plus aria-hidden />
                Draft a new schema
              </Button>
            </div>
            <SearchableDropdownButton
              icon={<FileCode className="size-4" />}
              label={isFetching ? "Loading schemas" : "Select a schema"}
              value={selectedSchema}
              options={schemas
                .filter((schema) => schema.status === 'published' || schema.status === null)
                .sort((a, b) => {
                  if (a.is_verified && !b.is_verified) return -1;
                  if (!a.is_verified && b.is_verified) return 1;
                  return 0;
                })
                .map((schema) => ({
                  value: schema.id,
                  label: formatName(schema.name),
                  description: schema.description ?? undefined,
                  status: schema.status ?? undefined,
                  isVerified: schema.is_verified,
                }))}
              onChange={onSelectSchema}
              disabled={isFetching || noDocuments}
              searchPlaceholder="Search schemas"
              maxHeight="max-h-[300px]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="extraction-language" className="text-sm font-medium text-foreground">
              Output language
            </label>
            <Select value={selectedLanguage} onValueChange={onSelectLanguage} disabled={noDocuments}>
              <SelectTrigger id="extraction-language" className="h-11 bg-muted">
                <SelectValue placeholder="Select language" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pl">Polish</SelectItem>
                <SelectItem value="en">English</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <p className="flex min-h-5 items-center gap-2 text-sm text-ink-muted" aria-live="polite">
              {selectedCollection && selectedSchema && collectionDocuments.length > 0 && selectedCount === 0 ? (
                <>
                  <Info className="size-4 shrink-0" aria-hidden />
                  Select at least one judgment to extract from
                </>
              ) : selectedCount > 0 ? (
                <span className="tabular-nums">
                  {selectedCount} {selectedCount === 1 ? "judgment" : "judgments"} selected
                </span>
              ) : (
                "Nothing selected yet"
              )}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="lg" onClick={onExtract} disabled={!canExtract} className="flex-1">
                {isLoading ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {isLoading ? "Starting" : isLoadingDocuments ? "Loading judgments" : "Start extraction"}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={onOpenBulkExtraction}
                disabled={
                  !selectedCollection ||
                  schemas.length < 2 ||
                  isFetching ||
                  isLoadingDocuments ||
                  noDocuments ||
                  selectedCount === 0
                }
              >
                <Layers aria-hidden />
                Several schemas
              </Button>
            </div>
          </div>
        </div>
      </div>

      <SchemaPreview schema={selectedSchemaObject || null} />
    </section>
  );
}
