"use client";

import * as React from "react";
import {
 AlertDialog,
 AlertDialogAction,
 AlertDialogCancel,
 AlertDialogContent,
 AlertDialogDescription,
 AlertDialogFooter,
 AlertDialogHeader,
 AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useState } from "react";
import { Save, Download, Loader2, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
 DropdownMenu,
 DropdownMenuContent,
 DropdownMenuItem,
 DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Props for the SaveActions component
 */
interface SaveActionsProps {
 /** Callback when save is clicked */
 onSave: () => void;
 /** Callback when export is clicked */
 onExport: (format: "json"|"yaml") => void;
 /** Callback when discard is clicked */
 onDiscard: () => void;
 /** Whether there are unsaved changes */
 isDirty: boolean;
 /** Whether a save operation is in progress */
 isSaving: boolean;
 /** Show only export button (hide save and discard) */
 showOnlyExport?: boolean;
}

/**
 * SaveActions - Action buttons for saving, exporting, and discarding changes
 *
 * Features:
 * - Primary save button
 * - Export dropdown (JSON/YAML)
 * - Discard changes with confirmation
 * - Disabled states based on dirty/saving flags
 * - Loading indicator during save
 *
 * @example
 * ```tsx
 * <SaveActions
 * onSave={handleSave}
 * onExport={handleExport}
 * onDiscard={handleDiscard}
 * isDirty={true}
 * isSaving={false}
 * />
 * ```
 */
export function SaveActions({
 onSave,
 onExport,
 onDiscard,
 isDirty,
 isSaving,
 showOnlyExport = false,
}: SaveActionsProps) {
 const [showDiscardDialog, setShowDiscardDialog] = useState(false);

 /**
 * Handle discard with confirmation
 */
 const handleDiscardConfirm = () => {
 onDiscard();
 setShowDiscardDialog(false);
 };

 return (
 <>
 <div className="flex items-center gap-2">
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button variant="outline" size="sm">
 <Download aria-hidden />
 Export
 <ChevronDown className="text-ink-muted" aria-hidden />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="min-w-40">
 <DropdownMenuItem onSelect={() => onExport("json")}>JSON file</DropdownMenuItem>
 <DropdownMenuItem onSelect={() => onExport("yaml")}>YAML file</DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>

 {!showOnlyExport && (
 <Button
 size="sm"
 onClick={onSave}
 disabled={!isDirty || isSaving}
 className="min-w-28"
 >
 {isSaving ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
 {isSaving ? "Saving" : "Save schema"}
 </Button>
 )}
 </div>

 {/* Discard confirmation dialog */}
 <AlertDialog open={showDiscardDialog} onOpenChange={setShowDiscardDialog}>
 <AlertDialogContent className="bg-card border border-border">
 <AlertDialogHeader>
 <AlertDialogTitle className="text-lg font-medium text-foreground">Discard unsaved changes?</AlertDialogTitle>
 <AlertDialogDescription className="text-ink-soft">
 Everything since the last save will be lost. This can&apos;t be undone.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter className="border-t border-border pt-3">
 <AlertDialogCancel className="border-border text-foreground hover:bg-muted">Cancel</AlertDialogCancel>
 <AlertDialogAction
 onClick={handleDiscardConfirm}
 className="bg-destructive text-white hover:bg-destructive/90"
 >
 Discard changes
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>
 </>
 );
}

/**
 * TODO: Implementation checklist
 *
 * [x] Create save button with loading state
 * [x] Create export dropdown with JSON/YAML options
 * [x] Create discard button with confirmation
 * [x] Handle disabled states based on isDirty and isSaving
 * [ ] Add keyboard shortcut (Ctrl+S for save)
 * [ ] Add save success toast notification
 * [ ] Add save error handling and display
 * [ ] Implement auto-save toggle
 * [ ] Show last saved timestamp
 * [ ] Add"Save as Template"option
 * [ ] Add version history dropdown
 * [ ] Implement"Save and Test"action
 * [ ] Add export with custom filename
 * [ ] Support export to TypeScript types
 */
