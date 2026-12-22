"use client";

import { FC, useMemo, useState, useSyncExternalStore } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SearchDocument } from "@/types/search";
import {
  EXPORT_PRESET_LABELS,
  buildCollectionExportRows,
  buildExportFilename,
  flattenDocumentForExport,
  getExportColumns,
  type CollectionExportPreset,
} from "@/lib/collection-export";
import { exportToCSV, exportToXLSX, type ExportFormat } from "@/lib/file-export";
import { track } from "@/lib/analytics/track";
import logger from "@/lib/logger";

interface CollectionDocumentsTableProps {
  documents: SearchDocument[];
  collectionName: string;
  searchQuery?: string;
  className?: string;
}

const MAX_CELL_PREVIEW = 240;

function previewValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const str = typeof value === "string" ? value : String(value);
  if (str.length <= MAX_CELL_PREVIEW) return str;
  return `${str.slice(0, MAX_CELL_PREVIEW)}…`;
}

const CASE_NUMBER_KEY = /document_number|case_number|signature|citation/i;

// Tiny external store over localStorage so the persisted preset is read via
// useSyncExternalStore (server snapshot = null, so SSR and hydration agree).
const presetListeners = new Set<() => void>();

function subscribeToPresetStorage(listener: () => void): () => void {
  presetListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    presetListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function isCollectionExportPreset(value: string | null): value is CollectionExportPreset {
  return value === "default" || value === "full" || value === "research";
}

const CollectionDocumentsTable: FC<CollectionDocumentsTableProps> = ({
  documents,
  collectionName,
  searchQuery = "",
  className,
}) => {
  const [isExporting, setIsExporting] = useState<ExportFormat | null>(null);

  // Persist the chosen preset per-collection so a user's preference sticks.
  const presetStorageKey = `collection-export-preset:${collectionName}`;
  const storedPreset = useSyncExternalStore(
    subscribeToPresetStorage,
    () => window.localStorage.getItem(presetStorageKey),
    () => null
  );
  const preset: CollectionExportPreset = isCollectionExportPreset(storedPreset)
    ? storedPreset
    : "default";

  const handlePresetChange = (value: string): void => {
    window.localStorage.setItem(presetStorageKey, value as CollectionExportPreset);
    presetListeners.forEach((listener) => listener());
  };

  const columns = useMemo(() => getExportColumns(preset), [preset]);

  const rows = useMemo(
    () => documents.map((doc) => ({ doc, row: flattenDocumentForExport(doc) })),
    [documents]
  );

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(({ row }) =>
      columns.some((col) => {
        const value = row[col.key];
        if (value === null || value === undefined || value === "") return false;
        return String(value).toLowerCase().includes(query);
      })
    );
  }, [rows, searchQuery, columns]);

  const handleExport = async (format: ExportFormat): Promise<void> => {
    setIsExporting(format);
    try {
      // Export always uses the full document set, ignoring the in-table filter.
      const exportRows = buildCollectionExportRows(documents, preset);
      if (exportRows.length === 0) {
        toast.warning("Nothing to export. The collection is empty.");
        return;
      }
      const filename = buildExportFilename(collectionName);
      if (format === "xlsx") {
        await exportToXLSX(exportRows, filename, collectionName);
      } else {
        exportToCSV(exportRows, filename);
      }
      toast.success(`Exported ${exportRows.length} documents as ${format.toUpperCase()}`);
      track("judgment_exported", { format, count: exportRows.length, preset });
    } catch (error) {
      logger.error("Failed to export collection", error, {
        format,
        documentCount: documents.length,
      });
      toast.error("Failed to export collection");
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm tabular-nums text-ink-muted">
          {searchQuery
            ? `${filteredRows.length} of ${rows.length} judgments shown. Export includes all ${rows.length}.`
            : `${rows.length} ${rows.length === 1 ? "judgment" : "judgments"}`}
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              disabled={rows.length === 0 || isExporting !== null}
              className="shrink-0"
            >
              {isExporting !== null ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Download aria-hidden />
              )}
              Export
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={preset}
              onValueChange={handlePresetChange}
            >
              {(
                Object.keys(EXPORT_PRESET_LABELS) as CollectionExportPreset[]
              ).map((key) => (
                <DropdownMenuRadioItem
                  key={key}
                  value={key}
                  onSelect={(event) => event.preventDefault()}
                >
                  {EXPORT_PRESET_LABELS[key]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Download as</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => handleExport("xlsx")}
              disabled={isExporting !== null}
            >
              <FileSpreadsheet className="size-4 text-ink-muted" aria-hidden />
              Excel (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => handleExport("csv")}
              disabled={isExporting !== null}
            >
              <FileText className="size-4 text-ink-muted" aria-hidden />
              CSV (.csv)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div
        className={cn(
          "rounded-lg border border-border bg-card",
          "overflow-x-auto overflow-y-auto max-h-[70vh]"
        )}
      >
        <table className="min-w-full text-sm">
          <thead className="sticky top-0 z-10 bg-muted text-[13px]">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    "h-9 px-3 text-left font-medium text-ink-soft",
                    "border-b border-border whitespace-nowrap"
                  )}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-8 text-center text-sm text-ink-soft"
                >
                  {searchQuery
                    ? `No judgments match “${searchQuery}”`
                    : "No judgments in this collection"}
                </td>
              </tr>
            ) : (
              filteredRows.map(({ doc, row }, idx) => (
                <tr
                  key={`${doc.document_id}-${idx}`}
                  className={cn(
                    "border-b border-border transition-colors last:border-b-0 hover:bg-muted/60"
                  )}
                >
                  {columns.map((col) => {
                    const value = row[col.key];
                    const display = previewValue(value);
                    return (
                      <td
                        key={col.key}
                        className={cn(
                          "px-3 py-2 align-top whitespace-pre-wrap break-words",
                          "max-w-80 text-foreground",
                          CASE_NUMBER_KEY.test(col.key) && "whitespace-nowrap font-mono tabular-nums"
                        )}
                        title={
                          typeof value === "string" && value.length > MAX_CELL_PREVIEW
                            ? value
                            : undefined
                        }
                      >
                        {display || <span className="text-ink-muted">–</span>}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default CollectionDocumentsTable;
