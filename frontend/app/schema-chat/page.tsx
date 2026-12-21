"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { SchemaStudioLayout } from "@/components/schema-studio/SchemaStudioLayout";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, X, Pencil, Check, FileCode, RefreshCw, Plus, Upload, CheckCircle2, Circle, Copy } from "lucide-react";
import { toast } from "sonner";
import { useSchemaEditorStore } from "@/hooks/schema-editor/useSchemaEditorStore";
import {
 Tooltip,
 TooltipContent,
 TooltipProvider,
 TooltipTrigger,
} from "@/lib/styles/components/tooltip";
import {
 Popover,
 PopoverContent,
 PopoverTrigger,
} from "@/components/ui/popover";
import { VerifiedBadge } from "@/lib/styles/components";
import { Button } from "@/components/ui/button";
import { SchemaStatusSelector } from "@/lib/styles/components/schema-status-selector";
import type { SchemaStatus } from "@/types/extraction_schemas";
import { Label } from "@/components/ui/label";
import { SaveActions } from "@/components/schema-studio/SaveActions";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TabsContent } from "@/components/ui/tabs";
import { TabSelector } from "@/components/schema-studio/TabSelector";
import { cn } from "@/lib/utils";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import { useSchemaNavigationInterception } from "@/hooks/schema-chat/useSchemaNavigationInterception";
import { useSchemaPreviewData } from "@/hooks/schema-chat/useSchemaPreviewData";
import { SchemaDialogs } from "@/components/schema-chat/SchemaDialogs";
import { useSchemaLoad } from "@/hooks/schema-chat/useSchemaLoad";
import { useSchemaSave } from "@/hooks/schema-chat/useSchemaSave";
import { useSchemaMetadataOps } from "@/hooks/schema-chat/useSchemaMetadataOps";
import { logger } from "@/lib/logger";

const IMPORT_PLACEHOLDER = `{
  "name": "Contract schema",
  "type": "object",
  "properties": {
    "party_name": {
      "type": "string",
      "description": "Name of the party"
    }
  },
  "required": ["party_name"]
}`;

interface Collection {
 id: string;
 name: string;
 document_count?: number;
}

function SchemaStudioPageContent(): React.JSX.Element {
 const { user } = useAuth();
 const router = useRouter();
 const pathname = usePathname();
 const searchParams = useSearchParams();
 const [selectedCollection] = useState<string>("");
 const [collections, setCollections] = useState<Collection[]>([]);
 const [sessionId, setSessionId] = useState<string>("");
 const [isInitializing, setIsInitializing] = useState(true);
 const [showPreviewDialog, setShowPreviewDialog] = useState(false);
 const [showNewSchemaDialog, setShowNewSchemaDialog] = useState(false);

 const {
 setFields,
 updateMetadata,
 initializeSession,
 schemaId,
 fields,
 metadata,
 isDirty,
 isSaving,
 setIsSaving,
 markClean,
 setError,
 } = useSchemaEditorStore();

 const schemaName = metadata?.name || "Untitled schema";
 const displayName = schemaName;

 // --- Extracted hooks ---

 const metadataOps = useSchemaMetadataOps({
 user,
 schemaId,
 fields,
 metadata,
 isSaving,
 sessionId,
 pathname,
 searchParams,
 router,
 schemaName,
 setIsSaving,
 setFields,
 updateMetadata,
 initializeSession,
 });

 const schemaLoad = useSchemaLoad({
 user,
 sessionId,
 isDirty,
 searchParams,
 pathname,
 router,
 isInitializing,
 initializeSession,
 setFields,
 updateMetadata,
 onSchemaLoaded: (opts) => {
 schemaLoad.setSelectedSchemaId(opts.selectedSchemaId);
 metadataOps.setIsVerified(opts.isVerified);
 metadataOps.setSchemaOwnerId(opts.schemaOwnerId);
 metadataOps.setSchemaStatus(opts.schemaStatus);
 },
 onSchemaReset: () => {
 metadataOps.setSchemaStatus("draft");
 },
 });

 const schemaSave = useSchemaSave({
 user,
 schemaId,
 fields,
 metadata,
 isDirty,
 isSaving,
 sessionId,
 schemaStatus: metadataOps.schemaStatus,
 isVerified: metadataOps.isVerified,
 setIsSaving,
 markClean,
 setError,
 updateMetadata,
 initializeSession,
 onSchemaSaved: (opts) => {
 metadataOps.setSchemaOwnerId(opts.ownerId);
 if (opts.status) metadataOps.setSchemaStatus(opts.status);
 },
 });

 // Prevent page reload when there are unsaved changes
 useUnsavedChangesWarning(
 isDirty,
"You have unsaved changes to your schema. Are you sure you want to leave?"
 );

 const {
 showNavigationDialog,
 setShowNavigationDialog,
 confirmNavigation,
 cancelNavigation,
 } = useSchemaNavigationInterception({ isDirty, router, pathname });

 const generatePreviewData = useSchemaPreviewData(fields, schemaName, metadata?.description);

 // --- Session initialization ---

 const fetchCollections = async (): Promise<void> => {
 try {
 const response = await fetch("/api/collections");
 if (!response.ok) throw new Error("Failed to fetch collections");
 const data = await response.json();
 setCollections(data);
 } catch (error) {
 logger.error("Error fetching collections: ", error);
 toast.error("Failed to load collections");
 }
 };

 const createNewSchema = (): void => {
 const newSessionId = `session-${Date.now()}-${Math.random().toString(36).substring(7)}`;
 setSessionId(newSessionId);
 initializeSession(newSessionId, null);
 schemaLoad.setSelectedSchemaId("");
 metadataOps.setIsVerified(false);
 metadataOps.setSchemaOwnerId(null);
 metadataOps.setSchemaStatus("draft");
 setShowNewSchemaDialog(false);

 const params = new URLSearchParams(searchParams.toString());
 params.delete("schemaId");
 params.delete("schema");
 params.delete("duplicate");
 const newSearch = params.toString();
 router.replace(newSearch ? `${pathname}?${newSearch}` : pathname, { scroll: false });
 toast.success("New schema session started");
 };

 const handleNewSession = (): void => {
 if (isDirty) {
 setShowNewSchemaDialog(true);
 return;
 }
 createNewSchema();
 };

 useEffect(() => {
 const newSessionId = `session-${Date.now()}-${Math.random().toString(36).substring(7)}`;
 setSessionId(newSessionId);
 const store = useSchemaEditorStore.getState();
 if (!store.sessionId || store.sessionId !== newSessionId) {
 initializeSession(newSessionId, null);
 }
 setIsInitializing(false);
 fetchCollections();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 // --- Guards ---

 if (!user) {
 return (
    <div className="container mx-auto px-6 py-16 text-center">
      <h2 className="font-medium text-2xl  text-foreground mb-4">Authentication Required</h2>
      <p className="text-ink-soft">Please sign in to access the Schema Studio.</p>
    </div>
    );
  }

  if (isInitializing) {
    return (
      <div className="container mx-auto px-6 py-16 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-foreground" />
      </div>
    );
  }

  // --- Render ---

  return (
    <>
      <div className="relative flex h-[calc(100vh-4rem)] w-full flex-col bg-card">
        <div className="w-full max-w-page-wide mx-auto px-0 py-0 flex flex-col flex-1 min-h-0">
          <div className="w-full flex flex-col flex-1 min-h-0">
            {/* Toolbar */}
            <div className="flex-shrink-0 border-b border-border bg-card px-4 py-3 sm:px-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex min-w-0 flex-col gap-0.5 md:flex-1">
                  {metadataOps.isEditingSchemaName ? (
                    <div className="flex items-center gap-1">
                      <Input
                        value={metadataOps.tempSchemaName}
                        onChange={(e) => metadataOps.setTempSchemaName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            if (metadataOps.tempSchemaName.trim()) {
                              metadataOps.handleSaveName(metadataOps.tempSchemaName);
                            } else {
                              metadataOps.setTempSchemaName(schemaName);
                            }
                            metadataOps.setIsEditingSchemaName(false);
                          }
                          if (e.key === "Escape") {
                            metadataOps.setTempSchemaName(schemaName);
                            metadataOps.setIsEditingSchemaName(false);
                          }
                        }}
                        onBlur={() => { if (metadataOps.tempSchemaName.trim()) metadataOps.handleSaveName(metadataOps.tempSchemaName); else metadataOps.setTempSchemaName(schemaName); metadataOps.setIsEditingSchemaName(false); }}
                        autoFocus
                        aria-label="Schema name"
                        className="h-8 w-56 text-sm font-medium"
                      />
                      <Button variant="ghost" size="icon" className="size-8 text-ink-muted" onClick={() => { if (metadataOps.tempSchemaName.trim()) metadataOps.handleSaveName(metadataOps.tempSchemaName); else metadataOps.setTempSchemaName(schemaName); metadataOps.setIsEditingSchemaName(false); }} aria-label="Save schema name">
                        <Check aria-hidden />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-8 text-ink-muted" onClick={() => { metadataOps.setTempSchemaName(schemaName); metadataOps.setIsEditingSchemaName(false); }} aria-label="Cancel editing">
                        <X aria-hidden />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="group -mx-2 flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-left transition-colors duration-150 hover:bg-muted active:bg-muted"
                        onClick={() => { metadataOps.setTempSchemaName(schemaName); metadataOps.setIsEditingSchemaName(true); }}
                        aria-label="Rename schema"
                      >
                        <span className="truncate text-base font-medium text-foreground">{displayName}</span>
                        <Pencil className="size-4 shrink-0 text-ink-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
                      </button>
                      {metadataOps.schemaStatus && (
                        <SchemaStatusSelector
                          status={metadataOps.schemaStatus}
                          isOwner={metadataOps.isOwner}
                          onStatusChange={metadataOps.handleStatusChange}
                          isLoading={metadataOps.isUpdatingStatus}
                          disabled={isSaving}
                          size="sm"
                        />
                      )}
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={metadataOps.handleToggleVerification}
                              disabled={isSaving || !!(schemaId && metadataOps.schemaOwnerId && metadataOps.schemaOwnerId !== user?.id)}
                              className={cn(
                                "flex h-7 items-center gap-1.5 rounded-md px-2 text-sm transition-colors duration-150 hover:bg-muted active:scale-[0.98]",
                                metadataOps.isVerified ? "text-foreground" : "text-ink-muted",
                                "disabled:cursor-not-allowed disabled:opacity-50"
                              )}
                              aria-label={metadataOps.isVerified ? "Remove verification" : "Mark as verified"}
                            >
                              {metadataOps.isVerified ? (
                                <><CheckCircle2 className="size-4 text-primary" aria-hidden />Verified</>
                              ) : (
                                <><Circle className="size-4" aria-hidden />Not verified</>
                              )}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>
                              {schemaId && metadataOps.schemaOwnerId && metadataOps.schemaOwnerId !== user?.id
                                ? "Only the owner can verify a schema. Duplicate it to get your own copy."
                                : metadataOps.isVerified ? "Remove verification" : "Mark as verified"}
                            </p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  )}

                  {metadataOps.isEditingSchemaDescription ? (
                    <div className="flex items-center gap-1">
                      <Input
                        value={metadataOps.tempSchemaDescription}
                        onChange={(e) => metadataOps.setTempSchemaDescription(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { metadataOps.handleSaveDescription(metadataOps.tempSchemaDescription); metadataOps.setIsEditingSchemaDescription(false); }
                          if (e.key === "Escape") { metadataOps.setTempSchemaDescription(metadata?.description || ""); metadataOps.setIsEditingSchemaDescription(false); }
                        }}
                        onBlur={() => { metadataOps.handleSaveDescription(metadataOps.tempSchemaDescription); metadataOps.setIsEditingSchemaDescription(false); }}
                        placeholder="What this schema is for"
                        aria-label="Schema description"
                        autoFocus
                        className="h-8 w-72 text-sm"
                      />
                      <Button variant="ghost" size="icon" className="size-8 text-ink-muted" onClick={() => { metadataOps.handleSaveDescription(metadataOps.tempSchemaDescription); metadataOps.setIsEditingSchemaDescription(false); }} aria-label="Save schema description">
                        <Check aria-hidden />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-8 text-ink-muted" onClick={() => { metadataOps.setTempSchemaDescription(metadata?.description || ""); metadataOps.setIsEditingSchemaDescription(false); }} aria-label="Cancel editing">
                        <X aria-hidden />
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="-mx-2 flex h-7 w-fit max-w-full items-center rounded-md px-2 text-left text-sm text-ink-muted transition-colors duration-150 hover:bg-muted hover:text-ink-soft"
                      onClick={() => { metadataOps.setTempSchemaDescription(metadata?.description || ""); metadataOps.setIsEditingSchemaDescription(true); }}
                    >
                      <span className="truncate">{metadata?.description || "Add a description"}</span>
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 md:flex-nowrap">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={fields.length === 0 ? 0 : undefined}>
                          <Button variant="ghost" size="icon" className="size-8 text-ink-soft" onClick={handleNewSession} aria-label="New Schema" disabled={fields.length === 0}>
                            <Plus aria-hidden />
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>{fields.length === 0 ? "Add a field before starting a new schema" : "New schema"}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={fields.length === 0 ? 0 : undefined}>
                          <Button variant="ghost" size="icon" className="size-8 text-ink-soft" onClick={metadataOps.handleDuplicateSchema} aria-label="Duplicate Schema" disabled={fields.length === 0}>
                            <Copy aria-hidden />
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>{fields.length === 0 ? "Add fields before duplicating" : "Duplicate as your own draft"}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <span aria-hidden className="mx-1 h-5 w-px bg-border" />

                  <Popover open={schemaLoad.showSchemaPopover} onOpenChange={schemaLoad.setShowSchemaPopover}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" aria-label="Import Schema">
                        <Upload aria-hidden />
                        Open
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="z-[100] w-80 p-4" align="end" side="bottom" sideOffset={8}>
                      <TabSelector
                        value={schemaLoad.importTab}
                        onValueChange={(v) => schemaLoad.setImportTab(v as "load" | "import")}
                        tabs={[
                          { value: "load", label: "Saved schemas" },
                          { value: "import", label: "Paste JSON" },
                        ]}
                        className="w-full"
                      >
                        <TabsContent value="load" className="mt-0 flex flex-col gap-3">
                          <div className="flex items-center gap-2">
                            <Input
                              type="text"
                              placeholder="Search schemas"
                              value={schemaLoad.schemaSearchQuery}
                              onChange={(e) => schemaLoad.setSchemaSearchQuery(e.target.value)}
                              className="h-9 text-sm"
                              aria-label="Search saved schemas"
                            />
                            <Button variant="ghost" size="icon" className="size-9 shrink-0 text-ink-muted" onClick={schemaLoad.fetchSavedSchemas} disabled={schemaLoad.isLoadingSchemas} aria-label="Refresh schemas">
                              {schemaLoad.isLoadingSchemas ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
                            </Button>
                          </div>
                          <ScrollArea className="h-[200px] w-full">
                            {schemaLoad.isLoadingSchemas ? (
                              <div className="flex items-center justify-center gap-2 py-8 text-sm text-ink-muted">
                                <Loader2 className="size-4 animate-spin" aria-hidden />
                                Loading schemas
                              </div>
                            ) : schemaLoad.savedSchemas.length === 0 ? (
                              <p className="py-8 text-center text-sm text-ink-muted">No saved schemas yet</p>
                            ) : (
                              <div className="flex flex-col gap-0.5 pr-3">
                                {schemaLoad.savedSchemas
                                  .filter((schema) => {
                                    if (!schemaLoad.schemaSearchQuery.trim()) return true;
                                    const query = schemaLoad.schemaSearchQuery.toLowerCase();
                                    return schema.name.toLowerCase().includes(query) || (schema.category ?? "").toLowerCase().includes(query);
                                  })
                                  .sort((a, b) => {
                                    if (a.is_verified && !b.is_verified) return -1;
                                    if (!a.is_verified && b.is_verified) return 1;
                                    return 0;
                                  })
                                  .map((schema) => (
                                    <button
                                      key={schema.id}
                                      type="button"
                                      onClick={() => { schemaLoad.setSelectedSchemaId(schema.id); schemaLoad.handleLoadSchema(schema.id); schemaLoad.setShowSchemaPopover(false); }}
                                      className={cn(
                                        "flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors duration-150 hover:bg-muted active:bg-muted",
                                        schemaLoad.selectedSchemaId === schema.id && "bg-selection hover:bg-selection"
                                      )}
                                    >
                                      <FileCode className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
                                      <span className="flex min-w-0 flex-1 flex-col">
                                        <span className="flex items-center gap-1.5">
                                          <span className="truncate font-medium text-foreground">{schema.name}</span>
                                          {schema.is_verified && <VerifiedBadge size="sm" />}
                                        </span>
                                        <span className="text-ink-muted">
                                          {schema.category ? schema.category + ", " : ""}updated {new Date(schema.updatedAt).toLocaleDateString()}
                                        </span>
                                      </span>
                                    </button>
                                  ))}
                              </div>
                            )}
                          </ScrollArea>
                          {schemaId && (
                            <p className="text-sm text-ink-muted">
                              Open now: {schemaLoad.savedSchemas.find((s) => s.id === schemaId)?.name || "unsaved schema"}
                            </p>
                          )}
                        </TabsContent>

                        <TabsContent value="import" className="mt-0 flex flex-col gap-3">
                          <Label htmlFor="import-text" className="text-sm font-normal leading-5 text-ink-soft">
                            Paste a JSON Schema with a &quot;properties&quot; object. &quot;name&quot;, &quot;description&quot; and &quot;required&quot; are optional.
                          </Label>
                          <Textarea
                            id="import-text"
                            className="min-h-60 font-mono text-xs"
                            value={schemaLoad.importText}
                            onChange={(e) => schemaLoad.setImportText(e.target.value)}
                            placeholder={IMPORT_PLACEHOLDER}
                          />
                          <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => { schemaLoad.setImportText(""); schemaLoad.setImportTab("load"); }}>
                              Cancel
                            </Button>
                            <Button size="sm" onClick={schemaLoad.handleImportFromJSON} disabled={!schemaLoad.importText.trim()}>
                              Import
                            </Button>
                          </div>
                        </TabsContent>
                      </TabSelector>
                    </PopoverContent>
                  </Popover>

                  <SaveActions
                    onSave={schemaSave.handleOpenSaveDialog}
                    onExport={schemaSave.handleExport}
                    onDiscard={schemaSave.handleDiscard}
                    isDirty={isDirty}
                    isSaving={isSaving}
                  />
                </div>
              </div>
            </div>

            {/* Main split-pane layout */}
 <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
 <SchemaStudioLayout
 sessionId={sessionId}
 collectionId={selectedCollection && selectedCollection !=="none"? selectedCollection : undefined}
 collectionName={
 selectedCollection && selectedCollection !=="none"
 ? collections.find((c) => c.id === selectedCollection)?.name
 : undefined
 }
 onPreviewClick={() => setShowPreviewDialog(true)}
 />
 </div>
 </div>
 </div>
 </div>

 <SchemaDialogs
 showPreviewDialog={showPreviewDialog}
 onPreviewOpenChange={setShowPreviewDialog}
 previewData={generatePreviewData}
 showSaveDialog={schemaSave.showSaveDialog}
 onSaveOpenChange={schemaSave.setShowSaveDialog}
 saveDialogError={schemaSave.saveDialogError}
 onSaveDialogErrorChange={schemaSave.setSaveDialogError}
 saveSchemaName={schemaSave.saveSchemaName}
 onSaveSchemaNameChange={schemaSave.setSaveSchemaName}
 saveSchemaDescription={schemaSave.saveSchemaDescription}
 onSaveSchemaDescriptionChange={schemaSave.setSaveSchemaDescription}
 isSaving={isSaving}
 fieldsCount={fields.length}
 onSave={schemaSave.handleSave}
 showNewSchemaDialog={showNewSchemaDialog}
 onNewSchemaOpenChange={setShowNewSchemaDialog}
 onConfirmNewSchema={createNewSchema}
 showLoadSchemaDialog={schemaLoad.showLoadSchemaDialog}
 onLoadSchemaOpenChange={() => {}}
 pendingLoadSchemaId={schemaLoad.pendingLoadSchemaId}
 currentSchemaId={schemaId}
 onCancelLoadSchema={schemaLoad.cancelLoadSchema}
 onConfirmLoadSchema={schemaLoad.confirmLoadSchema}
 showNavigationDialog={showNavigationDialog}
 onNavigationOpenChange={setShowNavigationDialog}
 onCancelNavigation={cancelNavigation}
 onConfirmNavigation={confirmNavigation}
 />
 </>
 );
}

// useSearchParams() opts a page out of static prerendering unless it sits under
// a Suspense boundary, and Next fails the build rather than warning. Previously
// AppLayoutWrapper short-circuited every route to a loading panel before this
// page rendered, so the bailout never triggered and the missing boundary went
// unnoticed. See #481.
export default function SchemaStudioPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <SchemaStudioPageContent />
    </Suspense>
  );
}
