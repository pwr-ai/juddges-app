"use client";

import {
 flexRender,
 SortingState,
 ColumnFiltersState,
 ColumnVisibilityState,
} from "@tanstack/react-table";
import {
 LegacyColumnDef,
 getCoreRowModel,
 getFilteredRowModel,
 getSortedRowModel,
 useLegacyTable,
} from "@tanstack/react-table/legacy";
import {
 Table,
 TableBody,
 TableCell,
 TableHead,
 TableHeader,
 TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Search, FileCode, Calendar, List, Hash, CheckSquare, Link as LinkIcon, Check, X, Type } from "lucide-react";
import { useState } from "react";
import { FlatField, formatSchemaFieldName, getFieldTypeLabel } from "@/lib/schema-utils";
import { Badge, VariantButton, DropdownButton } from "@/lib/styles/components";
import { FieldTypeBadge, getFieldMarker } from "@/components/editorial/FieldTypeBadge";
import { cn } from "@/lib/utils";

interface SchemaFieldsTableProps {
 /** Flattened field data */
 fields: FlatField[];
 /** Optional callback for row click */
 onRowClick?: (field: FlatField) => void;
 /** Callback when a field is updated */
 onFieldUpdate?: (fieldPath: string, updates: { name?: string; description?: string; type?: string }) => void;
 /** Whether cells are editable */
 editable?: boolean;
}

/**
 * Enhanced table view for schema fields with sorting, filtering, and search
 */
export function SchemaFieldsTable({ fields, onRowClick, onFieldUpdate, editable = false }: SchemaFieldsTableProps) {
 const [sorting, setSorting] = useState<SortingState>([]);
 const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
 const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({});
 const [globalFilter, setGlobalFilter] = useState("");
 const [editingCell, setEditingCell] = useState<{ rowId: string; column: string } | null>(null);
 const [editValue, setEditValue] = useState<string>("");

 // Get display type - if validation contains"Format: date", show as date type
 // If validation contains enum values, show as enum type
 const getDisplayType = (field: FlatField): string => {
 if (field.validation && field.validation.includes('Format: date')) {
 return 'date';
 }
 // Check if field has enum validation (could be"Enum: "or"Allowed values: "or contains enum values)
 if (field.validation && (
 field.validation.toLowerCase().includes('enum:') ||
 field.validation.toLowerCase().includes('allowed values:') ||
 field.validation.toLowerCase().includes('enum values:')
 )) {
 return 'enum';
 }
 return field.type;
 };

 // Handle cell edit
 const handleCellEdit = (rowId: string, column: string, currentValue: string) => {
 if (!editable || !onFieldUpdate) return;
 setEditingCell({ rowId, column });
 setEditValue(currentValue);
 };

 const handleCellSave = (row: FlatField) => {
 if (!editingCell || !onFieldUpdate) return;

 const updates: { name?: string; description?: string; type?: string } = {};
 if (editingCell.column === "name") {
 updates.name = editValue.trim();
 } else if (editingCell.column === "description") {
 updates.description = editValue.trim();
 }

 if (Object.keys(updates).length > 0) {
 onFieldUpdate(row.path, updates);
 }

 setEditingCell(null);
 setEditValue("");
 };

 const handleTypeChange = (row: FlatField, newTypeLabel: string) => {
 if (!onFieldUpdate) return;

 // Map display label back to actual type
 // The newTypeLabel is the display label (text, number, yes/no, list, nested, choice)
 // We need to pass the actual type value
 const typeMap: Record<string, string> = {
"text": "string",
"number": "number",
"yes/no": "boolean",
"list": "array",
"nested": "object",
"choice": "string", // enum is stored as string with enum validation
 };

 const actualType = typeMap[newTypeLabel] || newTypeLabel;
 onFieldUpdate(row.path, { type: actualType });
 };

 const handleCellCancel = () => {
 setEditingCell(null);
 setEditValue("");
 };

 // Define columns
 const columns: LegacyColumnDef<FlatField>[] = [
 {
 accessorKey: "path",
 header: "Field",
 cell: ({ row }) => {
 const level = row.original.level;
 const isNested = level > 0;
 const isEditing = editable && editingCell?.rowId === row.id && editingCell?.column === "name";
 const displayName = formatSchemaFieldName(row.original.name);

 return (
 <div
 className={cn(
"flex w-full min-w-[9rem] max-w-[500px] items-center gap-2 py-1 sm:min-w-[250px]",
        isNested && "border-l-2 border-l-rule-strong pl-3 ml-2 pr-2"
      )}
      style={{ paddingLeft: isNested ? undefined : `${level * 20}px` }}
    >
      {isNested && (
        <span className="text-ink-soft text-sm shrink-0 font-mono">└</span>
      )}
 {isEditing ? (
 <div className="flex flex-col gap-2 w-full min-w-[250px] max-w-[500px]"onClick={(e) => e.stopPropagation()}>
 <Input
 value={editValue}
 onChange={(e) => {
 e.stopPropagation();
 setEditValue(e.target.value);
 }}
 onKeyDown={(e) => {
 e.stopPropagation();
 if (e.key === "Enter") {
 e.preventDefault();
 handleCellSave(row.original);
 } else if (e.key === "Escape") {
 e.preventDefault();
 handleCellCancel();
 }
 }}
 onBlur={(e) => {
 e.stopPropagation();
 // Small delay to allow button clicks to register
 setTimeout(() => {
 if (editingCell?.rowId === row.id && editingCell?.column === "name") {
 handleCellSave(row.original);
 }
 }, 200);
 }}
 autoFocus
 className={cn(
"h-9 text-sm font-medium w-full",
"bg-card"
 )}
 onClick={(e) => e.stopPropagation()}
 onFocus={(e) => e.stopPropagation()}
 placeholder="Field name"
 />
 <div className="flex items-center gap-2 justify-end">
 <button
 onClick={(e) => {
 e.stopPropagation();
 handleCellSave(row.original);
 }}
 className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.98]"
 title="Save"
 >
 <Check className="size-4" aria-hidden/>
 Save
 </button>
 <button
 onClick={(e) => {
 e.stopPropagation();
 handleCellCancel();
 }}
 className="flex h-8 items-center gap-1.5 rounded-md px-3 text-sm text-ink-soft transition-colors hover:bg-muted active:scale-[0.98]"
 title="Cancel"
 >
 <X className="size-4" aria-hidden/>
 Cancel
 </button>
 </div>
 </div>
 ) : (
 <span
 className={cn(
"text-sm font-medium",
 isNested ? "text-ink-soft": "text-foreground",
 editable && onFieldUpdate &&"cursor-pointer hover:text-primary transition-colors"
 )}
 onClick={(e) => {
 if (editable && onFieldUpdate) {
 e.stopPropagation();
 handleCellEdit(row.id,"name", row.original.name);
 }
 }}
 >
 {displayName}
 </span>
 )}
 </div>
 );
 },
 },
 {
 accessorKey: "type",
 header: "Type",
 cell: ({ row }) => {
 const displayType = getDisplayType(row.original);
 const typeLabel = getFieldTypeLabel(displayType);
 const marker = getFieldMarker(displayType);
 const MarkerIcon = marker.icon;

 // Nested and choice types should not be changeable in table view - use field editor instead
 const isComplexType = typeLabel === "nested" || typeLabel === "choice";

 if (editable && onFieldUpdate && !isComplexType) {
 // Only allow simple types to be changed in table view
 const availableOptions = [
 { value: "text", label: "text" },
 { value: "number", label: "number" },
 { value: "yes/no", label: "yes/no" },
 { value: "list", label: "list" },
 ];

 return (
 <div className="py-1">
 <DropdownButton
 icon={<MarkerIcon className="h-3.5 w-3.5" />}
 label={typeLabel}
 value={typeLabel}
 options={availableOptions}
 onChange={(value) => handleTypeChange(row.original, value)}
 align="start"
 className="w-32"
 />
 </div>
 );
 }

 return (
 <div className="py-1">
 <FieldTypeBadge type={displayType} />
 </div>
 );
 },
 },
 {
 accessorKey: "description",
 header: "Description",
 cell: ({ row }) => {
 const isEditing = editable && editingCell?.rowId === row.id && editingCell?.column === "description";
 const description = row.original.description || "";

 return (
 <div className="w-full min-w-[250px] max-w-[500px] py-1">
 {isEditing ? (
 <div className="flex flex-col gap-2 w-full min-w-[250px] max-w-[500px]"onClick={(e) => e.stopPropagation()}>
 <Textarea
 value={editValue}
 onChange={(e) => {
 e.stopPropagation();
 setEditValue(e.target.value);
 }}
 onKeyDown={(e) => {
 e.stopPropagation();
 if (e.key === "Escape") {
 e.preventDefault();
 handleCellCancel();
 }
 }}
 onBlur={(e) => {
 e.stopPropagation();
 // Small delay to allow button clicks to register
 setTimeout(() => {
 if (editingCell?.rowId === row.id && editingCell?.column === "description") {
 handleCellSave(row.original);
 }
 }, 200);
 }}
 autoFocus
 className={cn(
"text-sm min-h-20 resize-none w-full",
"bg-card"
 )}
 onClick={(e) => e.stopPropagation()}
 onFocus={(e) => e.stopPropagation()}
 placeholder="What this field holds"
 />
 <div className="flex items-center gap-2 justify-end">
 <button
 onClick={(e) => {
 e.stopPropagation();
 handleCellSave(row.original);
 }}
 className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.98]"
 title="Save"
 >
 <Check className="size-4" aria-hidden/>
 Save
 </button>
 <button
 onClick={(e) => {
 e.stopPropagation();
 handleCellCancel();
 }}
 className="flex h-8 items-center gap-1.5 rounded-md px-3 text-sm text-ink-soft transition-colors hover:bg-muted active:scale-[0.98]"
 title="Cancel"
 >
 <X className="size-4" aria-hidden/>
 Cancel
 </button>
 </div>
 </div>
 ) : (
 <div
 onClick={(e) => {
 if (editable && onFieldUpdate) {
 e.stopPropagation();
 handleCellEdit(row.id,"description", description);
 }
 }}
 className={cn(
 editable && onFieldUpdate &&"cursor-pointer hover:bg-muted rounded-md p-2 -m-2 transition-colors"
 )}
 >
 {description ? (
 <p className="text-sm text-ink-soft leading-relaxed break-words">
 {description}
 </p>
 ) : (
 <span className="text-sm text-ink-muted">
 {editable && onFieldUpdate ? "Add a description": "No description"}
 </span>
 )}
 </div>
 )}
 </div>
 );
 },
 },
 ];

 const table = useLegacyTable({
 data: fields,
 columns,
 getCoreRowModel: getCoreRowModel(),
 onSortingChange: setSorting,
 getSortedRowModel: getSortedRowModel(),
 onColumnFiltersChange: setColumnFilters,
 getFilteredRowModel: getFilteredRowModel(),
 onColumnVisibilityChange: setColumnVisibility,
 onGlobalFilterChange: setGlobalFilter,
 state: {
 sorting,
 columnFilters,
 columnVisibility,
 globalFilter,
 },
 });

 return (
 <div className="flex flex-col gap-4">
 {/* Toolbar */}
 <div className="flex flex-wrap items-center gap-3">
 {/* Search */}
 <div className="relative w-full sm:max-w-sm">
 <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-muted" aria-hidden/>
 <Input
 placeholder="Search fields"
 value={globalFilter ?? ""}
 onChange={(event) => setGlobalFilter(event.target.value)}
 className="h-9 bg-card pl-9 text-foreground"
 aria-label="Search fields"
 />
 </div>
 {/* Stats - next to search input */}
 {table.getFilteredRowModel().rows.length !== fields.length && (
 <p className="text-sm tabular-nums text-ink-muted" aria-live="polite">
 {table.getFilteredRowModel().rows.length} of {fields.length} fields
 </p>
 )}
 </div>

 {/* Table */}
 <div className="overflow-hidden rounded-lg border border-border bg-card">
 <Table scrollLabel="Schema fields table">
 <TableHeader>
 {table.getHeaderGroups().map((headerGroup) => (
 <TableRow
 key={headerGroup.id}
 className="border-b border-border bg-card hover:bg-card"
 >
 {headerGroup.headers.map((header) => {
 return (
 <TableHead
 key={header.id}
 className="h-10 whitespace-nowrap px-4 text-sm font-normal text-ink-muted"
 >
 {header.isPlaceholder ? null : (
 <div
 className={
 header.column.getCanSort()
 ? "cursor-pointer select-none flex items-center gap-1.5 hover:text-foreground transition-colors"
 : ""
 }
 onClick={header.column.getToggleSortingHandler()}
 >
 {flexRender(
 header.column.columnDef.header,
 header.getContext()
 )}
 {{
 asc: " ↑",
 desc: " ↓",
 }[header.column.getIsSorted() as string] ?? null}
 </div>
 )}
 </TableHead>
 );
 })}
 </TableRow>
 ))}
 </TableHeader>
 <TableBody>
 {table.getRowModel().rows?.length ? (
 table.getRowModel().rows.map((row) => {
 return (
 <TableRow
 key={row.id}
 data-state={row.getIsSelected() && "selected"}
 className={cn(
 onRowClick && !editingCell && "cursor-pointer transition-colors",
 "border-b border-border",
 "bg-card",
 !editingCell && "hover:bg-muted/60"
 )}
 onClick={() => {
 if (!editingCell) {
 onRowClick?.(row.original);
 }
 }}
 >
 {row.getVisibleCells().map((cell) => (
 <TableCell
 key={cell.id}
 className="whitespace-normal break-words px-4 py-3 align-top"
 >
 {flexRender(
 cell.column.columnDef.cell,
 cell.getContext()
 )}
 </TableCell>
 ))}
 </TableRow>
 );
 })
 ) : (
 <TableRow>
 <TableCell
 colSpan={columns.length}
 className="h-24 bg-card text-center text-sm text-ink-muted"
 >
 No fields match
 </TableCell>
 </TableRow>
 )}
 </TableBody>
 </Table>
 </div>
 </div>
 );
}
