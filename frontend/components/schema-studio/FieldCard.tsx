"use client";

import * as React from "react";
import { useState, useRef, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
 Popover,
 PopoverContent,
 PopoverTrigger,
} from "@/components/ui/popover";
import {
 Select,
 SelectContent,
 SelectItem,
 SelectTrigger,
 SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
 Pencil,
 Trash2,
 Bot,
 FolderTree,
 Type,
 Hash,
 ToggleLeft,
 List,
 Check,
 CircleDot,
 Layers,
 ChevronRight,
} from "lucide-react";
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
import { cn } from "@/lib/utils";
import { motion, type Variants } from "framer-motion";
import type { SchemaField } from "@/hooks/schema-editor/types";
import type { FieldType } from "./types";
import { TYPE_COLORS } from "./types";
import { useSchemaEditorStore } from "@/hooks/schema-editor/useSchemaEditorStore";

/**
 * Props for the FieldCard component
 */
interface FieldCardProps {
 /** The field to display */
 field: SchemaField;
 /** Callback when edit is requested */
 onEdit: (field: SchemaField) => void;
 /** Callback when delete is requested */
 onDelete: (fieldId: string) => void;
 /** Whether to highlight (for AI-created fields) */
 isHighlighted?: boolean;
 /** Whether the card is being dragged */
 isDragging?: boolean;
 /** Whether the field has validation errors */
 hasError?: boolean;
 /** Drag handle props (from dnd-kit) */
 dragHandleProps?: Record<string, unknown>;
 /** Whether the field is selected */
 isSelected?: boolean;
 /** Callback when selection changes */
 onSelect?: (fieldId: string, selected: boolean) => void;
 /** Whether this field has children (for group badge) */
 hasChildren?: boolean;
 /** Whether selection is disabled (e.g., when parent is selected) */
 isSelectionDisabled?: boolean;
 /** Callback when field is updated */
 onUpdate?: (fieldId: string, updates: Partial<SchemaField>) => void;
 /** Whether to show expanded actions (controlled externally) */
 isExpanded?: boolean;
 /** Callback when card is clicked to toggle expanded state */
 onToggleExpanded?: () => void;
}

/**
 * Get icon component or text for field type
 */
const getFieldTypeIcon = (type: FieldType) => {
 const iconProps = { className: "size-3.5", "aria-hidden": true };
 switch (type) {
 case"string":
 return <Type {...iconProps} />;
 case"number":
 return <Hash {...iconProps} />;
 case"boolean":
 return <ToggleLeft {...iconProps} />;
 case"array":
 return <List {...iconProps} />;
 case"object":
 return <FolderTree {...iconProps} />;
 default:
 return <Type {...iconProps} />;
 }
};

/**
 * FieldCard - Visual card representation of a schema field
 *
 * Features:
 * - Color-coded by field type (string=blue, number=green, etc.)
 * - Hover elevation effect
 * - Required/optional badge
 * - Edit and delete actions
 * - Drag handle for reordering
 * - Highlight animation for AI-created fields
 * - Error state visualization
 *
 * @example
 * ```tsx
 * <FieldCard
 * field={field}
 * onEdit={handleEdit}
 * onDelete={handleDelete}
 * isHighlighted={field.created_by === 'ai'}
 * />
 * ```
 */
export function FieldCard({
 field,
 onEdit,
 onDelete,
 isHighlighted = false,
 isDragging = false,
 hasError = false,
 dragHandleProps,
 isSelected = false,
 onSelect,
 hasChildren = false,
 isSelectionDisabled = false,
 onUpdate,
 isExpanded: controlledExpanded,
 onToggleExpanded,
}: FieldCardProps) {
 const [showDeleteDialog, setShowDeleteDialog] = useState(false);
 const [isEditingName, setIsEditingName] = useState(false);
 const [editingName, setEditingName] = useState(field.field_name);
 const [isTypePopoverOpen, setIsTypePopoverOpen] = useState(false);
 // Internal expanded state when not controlled externally
 const [internalExpanded, setInternalExpanded] = useState(false);
 const nameInputRef = useRef<HTMLInputElement>(null);
 const { updateField } = useSchemaEditorStore();

 // Use controlled or internal expanded state
 const isActionsExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;

 // Toggle expanded state
 const handleCardClick = (e: React.MouseEvent) => {
 // Don't toggle if clicking on interactive elements
 const target = e.target as HTMLElement;
 if (
 target.closest('button') ||
 target.closest('input') ||
 target.closest('[role="checkbox"]') ||
 target.closest('[data-radix-popper-content-wrapper]')
 ) {
 return;
 }

 if (onToggleExpanded) {
 onToggleExpanded();
 } else {
 setInternalExpanded(!internalExpanded);
 }
 };

 // Focus input when editing starts
 useEffect(() => {
 if (isEditingName && nameInputRef.current) {
 nameInputRef.current.focus();
 nameInputRef.current.select();
 }
 }, [isEditingName]);

 // Handle field name save
 const handleNameSave = () => {
 const trimmedName = editingName.trim();
 if (trimmedName && trimmedName !== field.field_name) {
 // Validate field name (basic validation)
 if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmedName)) {
 if (onUpdate) {
 onUpdate(field.id, { field_name: trimmedName });
 } else {
 updateField(field.id, { field_name: trimmedName });
 }
 }
 }
 setIsEditingName(false);
 setEditingName(field.field_name);
 };

 // Handle field name cancel
 const handleNameCancel = () => {
 setIsEditingName(false);
 setEditingName(field.field_name);
 };

 // Handle field name key press
 const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
 if (e.key === 'Enter') {
 handleNameSave();
 } else if (e.key === 'Escape') {
 handleNameCancel();
 }
 };

 // Check if field is a choice type (has enum validation)
 const isChoiceType = field.validation_rules?.enum && Array.isArray(field.validation_rules.enum) && field.validation_rules.enum.length > 0;

 // Check if field is a group (object with children)
 const isGroupType = hasChildren && field.field_type === "object";

 // Check if type can be changed (groups with children cannot change type)
 const canChangeType = !isGroupType;

 // Get type label for badge
 const getTypeLabel = () => {
 if (isChoiceType) return 'choice';
 if (isGroupType) return 'group';
 return field.field_type;
 };

 // Get type icon for badge
 const getTypeBadgeIcon = () => {
 if (isChoiceType) return <CircleDot className="size-3.5" aria-hidden/>;
 if (isGroupType) return <Layers className="size-3.5" aria-hidden/>;
 return getFieldTypeIcon(field.field_type);
 };

 // Handle type change
 const handleTypeChange = (newType: FieldType | 'choice' | 'group') => {
 // Don't allow changing type for groups with children
 if (!canChangeType) {
 return;
 }

 if (newType === 'choice') {
 // Choice is stored as string with enum validation
 if (onUpdate) {
 onUpdate(field.id, {
 field_type: 'string',
 validation_rules: {
 ...field.validation_rules,
 enum: field.validation_rules?.enum || []
 }
 });
 } else {
 updateField(field.id, {
 field_type: 'string',
 validation_rules: {
 ...field.validation_rules,
 enum: field.validation_rules?.enum || []
 }
 });
 }
 } else if (newType === 'group') {
 // Group is stored as object type
 if (onUpdate) {
 onUpdate(field.id, { field_type: 'object' });
 } else {
 updateField(field.id, { field_type: 'object' });
 }
 } else {
 // Regular type change
 // If changing from choice, clear enum
 const newValidationRules = { ...field.validation_rules };
 if (isChoiceType && newType !== 'string') {
 delete newValidationRules.enum;
 }

 if (onUpdate) {
 onUpdate(field.id, {
 field_type: newType,
 validation_rules: newValidationRules
 });
 } else {
 updateField(field.id, {
 field_type: newType,
 validation_rules: newValidationRules
 });
 }
 }
 setIsTypePopoverOpen(false);
 };


  // Check if this is a group field (object with children)
  const isGroup = hasChildren && field.field_type === "object";

  // Handle delete confirmation
  const handleDeleteConfirm = () => {
    onDelete(field.id);
    setShowDeleteDialog(false);
  };

  // Animation variants
  const cardVariants: Variants = {
    hidden: { opacity: 0, y: 4 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
    },
    exit: {
      opacity: 0,
      transition: { duration: 0.15 },
    },
  };

  return (
    <>
      <motion.div
        initial="hidden"
        animate="visible"
        exit="exit"
        variants={cardVariants}
      >
        <div
          onClick={handleCardClick}
          className={cn(
            "group relative cursor-pointer rounded-md border border-border bg-card transition-[background-color,border-color,box-shadow] duration-150",
            "hover:border-rule-strong",
            isDragging && "opacity-50",
            isSelected && "bg-selection/60",
            hasError && "border-destructive",
            isHighlighted && "border-primary",
            isActionsExpanded && "border-rule-strong"
          )}
        >
          <div className="relative px-3 py-2">
 <div className="flex items-center justify-between gap-3">
 {/* Selection checkbox and field name */}
 <div className="flex items-center gap-2 flex-1 min-w-0">
 {onSelect && (
 <Checkbox
 checked={isSelected}
 disabled={isSelectionDisabled}
 onCheckedChange={(checked) => {
 if (!isSelectionDisabled) {
 onSelect(field.id, checked === true);
 }
 }}
 className={cn(
 "shrink-0",
 isSelectionDisabled
 ? "cursor-not-allowed opacity-50"
 : "cursor-pointer"
 )}
 />
 )}
 {isEditingName ? (
 <Input
 ref={nameInputRef}
 value={editingName}
 onChange={(e) => setEditingName(e.target.value)}
 onBlur={handleNameSave}
 onKeyDown={handleNameKeyDown}
 className="h-7 min-w-24 max-w-52 px-2 py-0 text-sm font-medium"
 onClick={(e) => e.stopPropagation()}
 />
 ) : (
 <span
 className="-mx-1 cursor-text truncate rounded-sm px-1 font-mono text-sm text-foreground transition-colors hover:bg-muted"
 onClick={(e) => {
 e.stopPropagation();
 setIsEditingName(true);
 }}
 title="Rename field"
 >
 {field.field_name}
 </span>
 )}
 {/* AI-generated review badge */}
 {field.created_by === 'ai' && (
 <span className="shrink-0 text-xs text-ink-muted" title="Added by the assistant. Check it before saving.">
 Suggested
 </span>
 )}
 <Popover open={isTypePopoverOpen} onOpenChange={setIsTypePopoverOpen}>
 <PopoverTrigger asChild>
 <Badge
 variant="outline"
 className={cn(
"flex h-6 shrink-0 items-center gap-1.5 border-border px-2 py-0 text-xs font-normal text-ink-soft transition-colors",
 canChangeType ? "cursor-pointer hover:bg-muted hover:text-foreground": "cursor-not-allowed opacity-60"
 )}
 onClick={(e) => {
 e.stopPropagation();
 if (canChangeType) {
 setIsTypePopoverOpen(true);
 }
 }}
 title={canChangeType ? "Change type": "A group with fields inside keeps its type"}
 >
 {getTypeBadgeIcon()}
 <span>{getTypeLabel()}</span>
 </Badge>
 </PopoverTrigger>
            <PopoverContent
              className="w-56 p-1"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-col gap-0.5">
                <div className="px-2 pb-1 pt-1.5 text-sm font-medium text-foreground">Field type</div>
                <div className="px-2 pb-2 text-xs text-ink-muted">Set choice and group types in the full editor</div>
                {([
                  { type: 'string' as FieldType, label: 'text', icon: Type, color: TYPE_COLORS.string },
                  { type: 'number' as FieldType, label: 'number', icon: Hash, color: TYPE_COLORS.number },
                  { type: 'boolean' as FieldType, label: 'yes/no', icon: ToggleLeft, color: TYPE_COLORS.boolean },
                  { type: 'array' as FieldType, label: 'list', icon: List, color: TYPE_COLORS.array },
                  { type: 'object' as FieldType, label: 'group', icon: FolderTree, color: TYPE_COLORS.object },
                ]).map(({ type, label, icon: IconComponent }) => {
                  // Don't allow changing to object/group if it's already a group (has children)
                  const isSelected = field.field_type === type && !(type === 'object' && isGroupType);
                  const isDisabled = type === 'object' && isGroupType;

                  return (
                    <button
                      key={type}
                      onClick={() => !isDisabled && handleTypeChange(type)}
                      disabled={isDisabled}
                      className={cn(
                        "flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm transition-colors duration-150",
                        !isDisabled && "text-foreground hover:bg-muted",
                        isDisabled && "cursor-not-allowed text-ink-muted opacity-60",
                        isSelected && "bg-selection"
                      )}
                    >
                      <IconComponent className="size-4 shrink-0 text-ink-muted" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      {isSelected && <Check className="size-4 shrink-0 text-foreground" aria-hidden />}
                      {isDisabled && <span className="text-xs text-ink-muted">has fields</span>}
                    </button>
                  );
                })}
              </div>
            </PopoverContent>
 </Popover>
 </div>

 {/* Toggle indicator and actions */}
 <div className="flex items-center gap-1 shrink-0">
 {/* Toggle indicator - always visible */}
 <div
 className="flex size-6 items-center justify-center text-ink-muted transition-colors group-hover:text-foreground"
 title={isActionsExpanded ? "Hide actions": "Show actions"}
 >
 <ChevronRight className={cn("size-4 transition-transform duration-200 ease-out-editorial", isActionsExpanded && "rotate-90")} aria-hidden/>
 </div>

 {/* Actions - shown when expanded */}
 {isActionsExpanded && (
 <>
 <Button variant="ghost" size="icon" className="size-8 text-ink-muted hover:text-foreground" onClick={(e) => { e.stopPropagation(); onEdit(field); }} aria-label="Edit field">
 <Pencil aria-hidden/>
 </Button>
 <Button variant="ghost" size="icon" className="size-8 text-ink-muted hover:text-destructive" onClick={(e) => { e.stopPropagation(); setShowDeleteDialog(true); }} aria-label="Delete field">
 <Trash2 aria-hidden/>
 </Button>
 </>
 )}
 </div>
 </div>
 </div>
 </div>
 </motion.div>

 {/* Delete confirmation dialog */}
 <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-medium text-foreground">Delete this field?</AlertDialogTitle>
            <AlertDialogDescription className="text-ink-soft">
              &quot;{field.field_name}&quot; and anything nested in it will be removed from the schema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Delete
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
 * [x] Create base card UI with field information
 * [x] Add type color-coding with border
 * [x] Implement hover effects and elevation
 * [x] Add required/optional badge
 * [x] Add edit and delete actions
 * [x] Implement delete confirmation dialog
 * [x] Add drag handle for reordering
 * [x] Add AI-created indicator (Bot icon)
 * [x] Add validation rule indicators
 * [x] Add error state visualization
 * [x] Implement animations with framer-motion
 * [ ] Integrate with dnd-kit for actual drag-and-drop
 * [ ] Add inline quick-edit mode (click field name to edit)
 * [ ] Show nested field hierarchy (indent child fields)
 * [ ] Add expand/collapse for object/array fields
 * [ ] Implement field duplication action
 * [ ] Add field path tooltip
 * [ ] Show position number for debugging
 * [ ] Add keyboard shortcuts (Delete key to remove selected)
 */
