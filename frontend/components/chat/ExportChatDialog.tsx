"use client";

import React, { useState } from "react";
import {
 Dialog,
 DialogContent,
 DialogDescription,
 DialogFooter,
 DialogHeader,
 DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileText, FileDown, Loader2, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { ExportFormat, ChatExportData } from "@/lib/chat-export";
import { logger } from "@/lib/logger";

interface ExportChatDialogProps {
 open: boolean;
 onOpenChange: (open: boolean) => void;
 chatId: string;
}

export function ExportChatDialog({
 open,
 onOpenChange,
 chatId,
}: ExportChatDialogProps) {
 const [format, setFormat] = useState<ExportFormat>("pdf");
 const [includeSources, setIncludeSources] = useState(true);
 const [isExporting, setIsExporting] = useState(false);

 const handleExport = async () => {
 setIsExporting(true);
 try {
 // Fetch export data from API
 const response = await fetch(`/api/chats/${chatId}/export`);
 if (!response.ok) {
 const error = await response.json().catch(() => ({}));
 throw new Error(error.message || "Failed to fetch chat data");
 }

 const data: ChatExportData = await response.json();

 if (!data.messages || data.messages.length === 0) {
 toast.error("No messages to export");
 return;
 }

 // Dynamic import to avoid loading heavy libraries upfront
 const { exportChat } = await import("@/lib/chat-export");
 await exportChat(data, format, includeSources);

 toast.success("Chat exported", {
 description: `Saved as ${format.toUpperCase()} file`,
 });
 onOpenChange(false);
 } catch (error) {
 logger.error("Export failed: ", error);
 toast.error("Export failed", {
 description:
 error instanceof Error ? error.message : "Please try again",
 });
 } finally {
 setIsExporting(false);
 }
 };

 const formats: Array<{
 value: ExportFormat;
 label: string;
 description: string;
 icon: React.ReactNode;
 }> = [
 {
 value: "pdf",
 label: "PDF",
 description: "For sharing and printing",
 icon: <FileText className="size-4 text-ink-muted" aria-hidden/>,
 },
 {
 value: "docx",
 label: "Word (DOCX)",
 description: "For editing into a memo",
 icon: <FileDown className="size-4 text-ink-muted" aria-hidden/>,
 },
 ];

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="sm:max-w-md">
 				<DialogHeader>
					<DialogTitle className="text-lg font-medium text-foreground">
						Export conversation
					</DialogTitle>
					<DialogDescription className="text-sm text-ink-soft">
						Saves the questions, the answers and, if you want, the judgments they cite.
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-4 py-2">
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-2 text-sm font-medium text-foreground">Format</legend>
						<div className="grid grid-cols-2 gap-2">
							{formats.map((f) => (
								<button
									key={f.value}
									type="button"
									onClick={() => setFormat(f.value)}
									aria-pressed={format === f.value}
									className={cn(
										"flex flex-col items-start gap-1 rounded-md border px-3 py-3 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
										format === f.value
											? "border-primary bg-selection"
											: "border-border bg-card hover:border-rule-strong hover:bg-muted"
									)}
								>
									<span className="flex items-center gap-2 text-sm font-medium text-foreground">
										{f.icon}
										{f.label}
									</span>
									<span className="text-sm leading-5 text-ink-soft">{f.description}</span>
								</button>
							))}
						</div>
					</fieldset>

					<div className="flex items-center justify-between gap-4 rounded-md border border-border bg-card px-3 py-3">
						<div className="flex flex-col gap-0.5">
							<p className="text-sm font-medium text-foreground">Include sources</p>
							<p className="text-sm text-ink-soft">Adds the cited judgments with their summaries</p>
						</div>
						<button
							type="button"
							onClick={() => setIncludeSources(!includeSources)}
							className={cn(
								"relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
								includeSources ? "bg-primary" : "bg-rule-strong"
							)}
							role="switch"
							aria-checked={includeSources}
							aria-label="Include sources"
							data-testid="include-sources-toggle"
						>
							<span
								className={cn(
									"absolute left-0.5 top-0.5 size-5 rounded-full bg-card shadow-sm transition-transform duration-200 ease-out-editorial",
									includeSources ? "translate-x-5" : "translate-x-0"
								)}
							/>
						</button>
					</div>
				</div>

				<DialogFooter className="gap-2 sm:gap-0">
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isExporting}
					>
						Cancel
					</Button>
					<Button
						className="min-w-28"
						onClick={handleExport}
						disabled={isExporting}
						data-testid="export-confirm-button"
					>
						{isExporting ? (
							<>
								<Loader2 className="animate-spin" aria-hidden />
								Exporting
							</>
						) : (
							<>
								<FileDown aria-hidden />
								Export
							</>
						)}
					</Button>
				</DialogFooter>
 </DialogContent>
 </Dialog>
 );
}
