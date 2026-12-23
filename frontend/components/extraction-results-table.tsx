"use client";

import React, { useState, useMemo, useCallback } from "react";
import { cn } from "@/lib/utils";
import {
 ChevronUp,
 ChevronDown,
 ChevronsUpDown,
 ChevronLeft,
 ChevronRight,
 ChevronsLeft,
 ChevronsRight,
 Search,
 X,
 Check,
 XCircle,
 ExternalLink,
 Download,
 FileSpreadsheet,
 FileText,
 FileJson,
 Loader2,
} from "lucide-react";
import { exportToCSV, exportToJSON, exportToXLSX, type ExportFormat } from "@/lib/file-export";

// ============================================================================
// Types
// ============================================================================

export type { ExportFormat };

export interface ExportOptions {
 /** Whether to show the export button */
 enabled?: boolean;
 /** Base filename (without extension) */
 filename?: string;
 /** Available export formats */
 formats?: ExportFormat[];
 /** Whether to export only filtered/sorted data or all data */
 exportFiltered?: boolean;
}

/**
 * Server-driven pagination: `rows` is already the current page and the parent
 * owns page/pageSize. Column filters and sorting then only act on that page, and
 * the placeholder says so instead of implying a search over every result.
 */
export interface ServerPagination {
 /** 1-based current page */
 page: number;
 pageSize: number;
 /** Total rows across all pages */
 total: number;
 onPageChange: (page: number) => void;
 onPageSizeChange: (size: number) => void;
}

export interface ExtractionResultsTableProps {
 columns: string[];
 rows: Array<{
 document_id: string;
 status: string;
 data: Record<string, unknown>;
 }>;
 pageSize?: number;
 pageSizeOptions?: number[];
 onDocumentClick?: (documentId: string) => void;
 onRowClick?: (row: { document_id: string; status: string; data: Record<string, unknown> }) => void;
 className?: string;
 emptyMessage?: string;
 /** Export configuration */
 exportOptions?: ExportOptions;
 /** Switch to server-side pagination (see {@link ServerPagination}) */
 serverPagination?: ServerPagination;
}

type SortDirection ="asc"|"desc"| null;

interface SortState {
 column: string | null;
 direction: SortDirection;
}

// ============================================================================
// Value Formatters
// ============================================================================

/**
 * Formats boolean values with semantic indicators
 */
function formatBoolean(value: boolean): React.ReactNode {
 return value ? (
 <span className="inline-flex items-center gap-1.5 text-sm text-foreground">
 <Check className="size-3.5 text-primary" aria-hidden />
 <span>Yes</span>
 </span>
 ) : (
 <span className="inline-flex items-center gap-1.5 text-sm text-ink-soft">
 <XCircle className="size-3.5 text-ink-muted" aria-hidden />
 <span>No</span>
 </span>
 );
}

/**
 * Formats enum/label values as badges
 */
function formatLabel(value: string): React.ReactNode {
 return (
 <span className="inline-flex items-center rounded-sm border border-border px-1.5 py-0.5 text-xs text-foreground">
 {value}
 </span>
 );
}

/**
 * Detects if a value looks like an enum/label
 */
function isEnumLike(value: string): boolean {
 if (value.length > 30 || value.length < 2) return false;
 // All uppercase with underscores (e.g.,"PENDING","IN_PROGRESS")
 if (/^[A-Z][A-Z0-9_]*$/.test(value)) return true;
 // PascalCase (e.g.,"Completed","InProgress")
 if (/^[A-Z][a-zA-Z0-9]*$/.test(value) && value.length <= 20) return true;
 // snake_case (e.g.,"in_progress")
 if (/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(value) && value.length <= 20) return true;
 return false;
}

/**
 * Formats a cell value based on its type
 */
function formatCellValue(value: unknown): React.ReactNode {
 if (value === null || value === undefined || value === "") {
 return <span className="text-muted-foreground/60 italic">-</span>;
 }

 if (typeof value === "boolean") {
 return formatBoolean(value);
 }

 if (typeof value === "number") {
 return <span className="tabular-nums">{Math.abs(value) >= 10000 ? value.toLocaleString() : String(value)}</span>;
 }

 if (typeof value === "string") {
 // Check for boolean strings
 const lowerValue = value.toLowerCase();
 if (lowerValue === "true"|| lowerValue === "tak"|| lowerValue === "yes") {
 return formatBoolean(true);
 }
 if (lowerValue === "false"|| lowerValue === "nie"|| lowerValue === "no") {
 return formatBoolean(false);
 }

 // Check for enum-like values
 if (isEnumLike(value)) {
 return formatLabel(value);
 }

 // Regular string - preserve whitespace and wrap
 return <span className="whitespace-pre-wrap break-words">{value}</span>;
 }

 // For arrays
 if (Array.isArray(value)) {
 if (value.length === 0) {
 return <span className="text-muted-foreground/60 italic">Empty list</span>;
 }
 // Check if it's an array of simple values that could be labels
 if (value.every(v => typeof v === "string"&& isEnumLike(v))) {
 return (
 <div className="flex flex-wrap gap-1">
 {value.map((v, i) => (
 <React.Fragment key={`${v}-${i}`}>{formatLabel(v)}</React.Fragment>
 ))}
 </div>
 );
 }
 return (
 <span className="font-mono text-xs whitespace-pre-wrap break-words">
 {JSON.stringify(value, null, 2)}
 </span>
 );
 }

 // For objects
 if (typeof value === "object") {
 return (
 <span className="font-mono text-xs whitespace-pre-wrap break-words">
 {JSON.stringify(value, null, 2)}
 </span>
 );
 }

 return String(value);
}

// ============================================================================
// Export Utilities
// ============================================================================

type TableRow = {
 document_id: string;
 status: string;
 data: Record<string, unknown>;
};

/**
 * Prepares table data for export - flattens to simple key-value pairs
 */
function prepareExportData(
 rows: TableRow[],
 columns: string[]
): Record<string, unknown>[] {
 return rows.map((row) => {
 const exportRow: Record<string, unknown> = {
 document_id: row.document_id,
 };

 columns.forEach((col) => {
 const value = row.data[col];
 // Convert complex values to strings for export
 if (value === null || value === undefined) {
 exportRow[col] ="";
 } else if (typeof value === "object") {
 exportRow[col] = JSON.stringify(value);
 } else {
 exportRow[col] = value;
 }
 });

 return exportRow;
 });
}

// ============================================================================
// Sub-components
// ============================================================================

interface ColumnFilterProps {
 value: string;
 onChange: (value: string) => void;
 placeholder?: string;
}

function ColumnFilter({
  value,
  onChange,
  placeholder = "Filter",
}: ColumnFilterProps): React.JSX.Element {
  return (
    <div className="relative mt-1.5">
      <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        onClick={(e) => e.stopPropagation()}
        className="w-full rounded-md border border-input bg-card py-1.5 pl-7 pr-7 text-xs font-normal text-foreground placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {value && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  pageSizeOptions: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

function Pagination({
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
}: PaginationProps): React.JSX.Element {
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-4 py-3 border-t border-border bg-muted">
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <span>Show</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className="cursor-pointer rounded-md border border-input bg-card px-2 py-1 text-foreground tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <span>per page</span>
      </div>

      <div className="text-sm text-ink-muted">
        {totalItems > 0 ? (
          <>
            Showing <span className="font-medium text-foreground tabular-nums">{startItem}</span> to{" "}
            <span className="font-medium text-foreground tabular-nums">{endItem}</span> of{" "}
            <span className="font-medium text-foreground tabular-nums">{totalItems}</span> results
          </>
        ) : (
          "No results"
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          className="p-2 border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="First page"
        >
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="p-2 border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1 mx-2">
          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
            let pageNum: number;
            if (totalPages <= 5) {
              pageNum = i + 1;
            } else if (currentPage <= 3) {
              pageNum = i + 1;
            } else if (currentPage >= totalPages - 2) {
              pageNum = totalPages - 4 + i;
            } else {
              pageNum = currentPage - 2 + i;
            }

            return (
              <button
                key={pageNum}
                onClick={() => onPageChange(pageNum)}
                className={cn(
                  "h-8 min-w-8 rounded-md px-2.5 text-sm tabular-nums transition-colors",
                  currentPage === pageNum
                    ? "bg-selection font-medium text-foreground"
                    : "text-ink-soft hover:bg-muted hover:text-foreground"
                )}
              >
                {pageNum}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages || totalPages === 0}
          className="p-2 border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage === totalPages || totalPages === 0}
          className="p-2 border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Last page"
        >
          <ChevronsRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

interface ExportDropdownProps {
 formats: ExportFormat[];
 onExport: (format: ExportFormat) => void;
 isExporting: boolean;
 itemCount: number;
}

function ExportDropdown({
 formats,
 onExport,
 isExporting,
 itemCount,
}: ExportDropdownProps): React.JSX.Element {
 const [isOpen, setIsOpen] = useState(false);

 const formatIcons: Record<ExportFormat, React.ReactNode> = {
 xlsx: <FileSpreadsheet className="h-4 w-4"/>,
 csv: <FileText className="h-4 w-4"/>,
 json: <FileJson className="h-4 w-4"/>,
 };

  const formatLabels: Record<ExportFormat, string> = {
    xlsx: "Excel (.xlsx)",
    csv: "CSV (.csv)",
    json: "JSON (.json)",
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        disabled={isExporting || itemCount === 0}
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors",
          "bg-card border-border text-foreground",
          "hover:bg-muted",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        )}
      >
        {isExporting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" />
        )}
        <span>{isExporting ? "Exporting" : `Export (${itemCount})`}</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} />
      </button>

      {isOpen && (
        <>
          {/* Backdrop to close dropdown */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          {/* Dropdown menu */}
          <div className="absolute right-0 mt-1 w-48 py-1 bg-card border border-border shadow-sm z-50">
            {formats.map((format) => (
              <button
                key={format}
                onClick={() => {
                  onExport(format);
                  setIsOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
              >
                {formatIcons[format]}
                <span>{formatLabels[format]}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function ExtractionResultsTable({
 columns,
 rows,
 pageSize: initialPageSize = 20,
 pageSizeOptions = [10, 20, 50, 100],
 onDocumentClick,
 onRowClick,
 className,
 emptyMessage ="No extraction results available",
 exportOptions = {},
 serverPagination,
}: ExtractionResultsTableProps): React.JSX.Element {
 // Merge export options with defaults
 const {
 enabled: exportEnabled = true,
 filename: exportFilename = `export-${new Date().toISOString().split("T")[0]}`,
 formats: exportFormats = ["xlsx","csv","json"],
 exportFiltered = true,
 } = exportOptions;

 // State
 const [sortState, setSortState] = useState<SortState>({ column: null, direction: null });
 const [filters, setFilters] = useState<Record<string, string>>({});
 const [localPage, setLocalPage] = useState(1);
 const [localPageSize, setLocalPageSize] = useState(initialPageSize);
 const currentPage = serverPagination ? serverPagination.page : localPage;
 const pageSize = serverPagination ? serverPagination.pageSize : localPageSize;
 const [isExporting, setIsExporting] = useState(false);

 // All columns including document_id
 const allColumns = useMemo(() => ["document_id", ...columns], [columns]);

 // Filter rows
 const filteredRows = useMemo(() => {
 return rows.filter((row) => {
 return Object.entries(filters).every(([key, filterValue]) => {
 if (!filterValue) return true;

 let cellValue: unknown;
 if (key === "document_id") {
 cellValue = row.document_id;
 } else {
 cellValue = row.data[key];
 }

 if (cellValue === null || cellValue === undefined) return false;
 return String(cellValue).toLowerCase().includes(filterValue.toLowerCase());
 });
 });
 }, [rows, filters]);

 // Sort rows
 const sortedRows = useMemo(() => {
 if (!sortState.column || !sortState.direction) return filteredRows;

 return [...filteredRows].sort((a, b) => {
 let aVal: unknown;
 let bVal: unknown;

 if (sortState.column === "document_id") {
 aVal = a.document_id;
 bVal = b.document_id;
 } else {
 aVal = a.data[sortState.column!];
 bVal = b.data[sortState.column!];
 }

 if (aVal === null || aVal === undefined) return 1;
 if (bVal === null || bVal === undefined) return -1;

 let comparison = 0;
 if (typeof aVal === "number"&& typeof bVal === "number") {
 comparison = aVal - bVal;
 } else if (typeof aVal === "boolean"&& typeof bVal === "boolean") {
 comparison = aVal === bVal ? 0 : aVal ? -1 : 1;
 } else {
 comparison = String(aVal).localeCompare(String(bVal));
 }

 return sortState.direction === "desc"? -comparison : comparison;
 });
 }, [filteredRows, sortState]);

 // Paginate rows
 const paginatedRows = useMemo(() => {
 if (serverPagination) return sortedRows;
 const start = (currentPage - 1) * pageSize;
 return sortedRows.slice(start, start + pageSize);
 }, [sortedRows, currentPage, pageSize, serverPagination]);

 const totalItems = serverPagination ? serverPagination.total : sortedRows.length;
 const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

 // Handlers
 const handleSort = useCallback((columnKey: string) => {
 setSortState((prev) => {
 if (prev.column !== columnKey) {
 return { column: columnKey, direction: "asc"};
 }
 if (prev.direction === "asc") {
 return { column: columnKey, direction: "desc"};
 }
 return { column: null, direction: null };
 });
 }, []);

 const handleFilterChange = useCallback((columnKey: string, value: string) => {
 setFilters((prev) => ({ ...prev, [columnKey]: value }));
 setLocalPage(1);
 }, []);

 const onServerPageChange = serverPagination?.onPageChange;
 const onServerPageSizeChange = serverPagination?.onPageSizeChange;
 const handlePageChange = useCallback((page: number) => {
 const next = Math.max(1, Math.min(page, totalPages));
 if (onServerPageChange) onServerPageChange(next);
 else setLocalPage(next);
 }, [totalPages, onServerPageChange]);

 const handlePageSizeChange = useCallback((size: number) => {
 if (onServerPageSizeChange) {
 onServerPageSizeChange(size);
 return;
 }
 setLocalPageSize(size);
 setLocalPage(1);
 }, [onServerPageSizeChange]);

 // Export handler
 const handleExport = useCallback(
 async (format: ExportFormat) => {
 setIsExporting(true);

 try {
 // Choose which data to export: filtered/sorted or all
 const dataToExport = exportFiltered ? sortedRows : rows;
 const exportData = prepareExportData(dataToExport, columns);

 if (exportData.length === 0) {
 return;
 }

 switch (format) {
 case"xlsx":
 await exportToXLSX(exportData, exportFilename,"Extraction Results");
 break;
 case"csv":
 exportToCSV(exportData, exportFilename);
 break;
 case"json":
 exportToJSON(exportData, exportFilename);
 break;
 }
 } finally {
 // Small delay to show the loading state
 setTimeout(() => setIsExporting(false), 500);
 }
 },
 [sortedRows, rows, columns, exportFilename, exportFiltered]
 );

  // Render sort icon
  const renderSortIcon = (columnKey: string): React.JSX.Element => {
    if (sortState.column !== columnKey) {
      return <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground/60" />;
    }
    return sortState.direction === "asc" ? (
      <ChevronUp className="h-3.5 w-3.5 text-foreground" />
    ) : (
      <ChevronDown className="h-3.5 w-3.5 text-foreground" />
    );
  };

  return (
    <div className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      {/* Toolbar with export */}
      {exportEnabled && (
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted">
          <div className="text-sm tabular-nums text-ink-muted">
            {sortedRows.length} {sortedRows.length === 1 ? "result" : "results"}
            {Object.values(filters).some(Boolean) && (
              <span className="ml-1 text-destructive">(filtered)</span>
            )}
          </div>
          <ExportDropdown
            formats={exportFormats}
            onExport={handleExport}
            isExporting={isExporting}
            itemCount={exportFiltered ? sortedRows.length : rows.length}
          />
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-20">
            <tr className="bg-muted">
              {allColumns.map((column) => {
                const isDocId = column === "document_id";
                return (
                  <th
                    key={column}
                    className={cn(
                      "text-left p-3 font-medium text-xs",
                      "border-b border-border",
                      "border-r border-border last:border-r-0",
                      isDocId && "sticky left-0 z-30 bg-muted min-w-[200px]"
                    )}
                    style={{ minWidth: isDocId ? "200px" : "150px" }}
                  >
                    <div className="space-y-1">
                      <div
                        className="flex items-center gap-2 cursor-pointer hover:text-foreground transition-colors select-none"
                        onClick={() => handleSort(column)}
                      >
                        <span>{isDocId ? "Document ID" : column}</span>
                        {renderSortIcon(column)}
                      </div>
                      <ColumnFilter
                        value={filters[column] || ""}
                        onChange={(value) => handleFilterChange(column, value)}
                        placeholder={serverPagination ? "Filter page" : "Filter"}
                      />
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {paginatedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={allColumns.length}
                  className="text-center py-16 text-muted-foreground"
                >
                  <div className="flex flex-col items-center gap-2">
                    <Search className="h-8 w-8 text-muted-foreground/40" />
                    <span>{emptyMessage}</span>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedRows.map((row) => (
                <tr
                  key={row.document_id}
                  className="border-b border-border last:border-0 hover:bg-muted transition-colors"
                >
                  {allColumns.map((column) => {
                    const isDocId = column === "document_id";
                    const value = isDocId ? row.document_id : row.data[column];

                    return (
                      <td
                        key={column}
                        className={cn(
                          "p-3 align-top text-sm",
                          "border-r border-border last:border-r-0",
                          isDocId && "sticky left-0 z-10 bg-card font-mono text-xs"
                        )}
                        onClick={isDocId ? undefined : () => onRowClick?.(row)}
                      >
                        {isDocId ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDocumentClick?.(row.document_id);
                            }}
                            title={row.document_id}
                            className="group flex max-w-[11rem] items-center gap-2 font-mono text-xs text-foreground transition-colors hover:text-primary hover:underline"
                          >
                            <span className="truncate text-left">{row.document_id}</span>
                            <ExternalLink className="h-3 w-3 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </button>
                        ) : (
                          formatCellValue(value)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
 currentPage={currentPage}
 totalPages={totalPages}
 pageSize={pageSize}
 totalItems={totalItems}
 pageSizeOptions={pageSizeOptions}
 onPageChange={handlePageChange}
 onPageSizeChange={handlePageSizeChange}
 />
 </div>
 );
}

export default ExtractionResultsTable;
