/**
 * Schema Card Component
 * Reusable card component for displaying schema items in list/grid views
 */

"use client";

import React, { useState } from 'react';
import { Play, Trash2, Pencil, Copy, MoreHorizontal, BadgeCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BaseCard } from '../base-card';
import { SchemaStatusBadge } from '../schema-status-badge';
import { DeleteConfirmationDialog } from '../delete-confirmation-dialog';
import { ExtractionSchema, SchemaStatus } from '@/types/extraction_schemas';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
 DropdownMenu,
 DropdownMenuContent,
 DropdownMenuItem,
 DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logger } from "@/lib/logger";
import { schemaStudioHref } from "@/lib/schemas/studio-url";

/**
 * Props for SchemaCard component
 */
export interface SchemaCardProps {
 /** Schema data */
 schema: ExtractionSchema;
 /** View mode: 'list' or 'grid' */
 viewMode?: 'list' | 'grid';
 /** Optional extraction count */
 extractionCount?: number;
 /** Optional className for additional styling */
 className?: string;
 /** Current user ID to determine ownership */
 currentUserId?: string;
 /** Callback when schema is deleted (to refresh the list) */
 onDelete?: () => void;
}

/**
 * Schema Card Component
 *
 * A reusable card component for displaying schemas with name, description,
 * field count, extraction usage, and status badges.
 */
export function SchemaCard({
 schema,
 viewMode = 'list',
 extractionCount = 0,
 className,
 currentUserId,
 onDelete,
}: SchemaCardProps): React.JSX.Element {
 const router = useRouter();
 const isListMode = viewMode === 'list';
 const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
 const [isDeleting, setIsDeleting] = useState(false);

 // Check if schema is owned by current user
 const isUserSchema = currentUserId && schema.user_id === currentUserId;

 const handleStartExtraction = () => {
 router.push(`/extract?schema=${schema.id}`);
 };

 const handleViewDetails = () => {
 router.push(`/schemas/${schema.id}`);
 };

 const handleEdit = (e?: React.MouseEvent) => {
 e?.stopPropagation();
 router.push(schemaStudioHref(schema.id));
 };

 const handleDuplicate = (e?: React.MouseEvent) => {
 e?.stopPropagation();
 router.push(schemaStudioHref(schema.id, { duplicate: 'true' }));
 };

 const handleDeleteClick = (e?: React.MouseEvent) => {
 e?.stopPropagation();
 setDeleteDialogOpen(true);
 };

 const handleDeleteConfirm = async () => {
 setIsDeleting(true);
 try {
 const response = await fetch(`/api/schemas?id=${schema.id}`, {
 method: 'DELETE',
 });

 if (!response.ok) {
 const errorData = await response.json().catch(() => ({}));
 throw new Error(errorData.message || 'Failed to delete schema');
 }

 toast.success('Schema deleted successfully');
 setDeleteDialogOpen(false);
 onDelete?.();
 } catch (error) {
 toast.error('Failed to delete schema', {
 description: error instanceof Error ? error.message : 'An error occurred',
 });
 } finally {
 setIsDeleting(false);
 }
 };

 // Calculate field count from schema text
 const getFieldCount = (): number => {
 if (schema.field_count !== undefined && schema.field_count > 0) {
 return schema.field_count;
 }
 try {
 if (schema.text && typeof schema.text === 'object') {
 if ('properties' in schema.text && typeof schema.text.properties === 'object' && schema.text.properties !== null) {
 const props = schema.text.properties as Record<string, unknown>;
 return Object.keys(props).length;
 }
 if (!('type' in schema.text) && !('$schema' in schema.text)) {
 return Object.keys(schema.text).length;
 }
 }
 } catch (error) {
 logger.warn('Failed to calculate field count:', error);
 }
 return 0;
 };

 const fieldCount = getFieldCount();

 const formatDate = (dateString: string) => {
 const date = new Date(dateString);
 return date.toLocaleDateString('en-US', {
 year: 'numeric',
 month: 'short',
 day: 'numeric',
 });
 };

 const getInitials = (email: string) => {
 return email.substring(0, 2).toUpperCase();
 };

 const formatDateShort = (dateString: string) => {
 const date = new Date(dateString);
 const now = new Date();
 const diffTime = Math.abs(now.getTime() - date.getTime());
 const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

 // If less than 7 days ago, show relative time
 if (diffDays < 7) {
 if (diffDays === 0) return 'Today';
 if (diffDays === 1) return 'Yesterday';
 return `${diffDays}d ago`;
 }

 // If same year, show only month and day
 if (date.getFullYear() === now.getFullYear()) {
 return date.toLocaleDateString('en-US', {
 month: 'short',
 day: 'numeric',
 });
 }

 // Otherwise show compact format: MMM DD, YY
 return date.toLocaleDateString('en-US', {
 month: 'short',
 day: 'numeric',
 year: '2-digit',
 });
 };

 const iconButton = "relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-foreground";

 const menu = (
  <DropdownMenu>
   <DropdownMenuTrigger asChild>
    <button type="button" aria-label="More actions" className={iconButton}>
     <MoreHorizontal className="h-4 w-4" />
    </button>
   </DropdownMenuTrigger>
   <DropdownMenuContent align="end" className="w-44">
    {isUserSchema && (
     <DropdownMenuItem onClick={handleEdit}>
      <Pencil className="mr-2 h-4 w-4" />
      <span>Edit</span>
     </DropdownMenuItem>
    )}
    <DropdownMenuItem onClick={handleDuplicate}>
     <Copy className="mr-2 h-4 w-4" />
     <span>Duplicate</span>
    </DropdownMenuItem>
    {isUserSchema && (
     <DropdownMenuItem onClick={handleDeleteClick} className="text-destructive focus:text-destructive">
      <Trash2 className="mr-2 h-4 w-4" />
      <span>Delete</span>
     </DropdownMenuItem>
    )}
   </DropdownMenuContent>
  </DropdownMenu>
 );

 const runButton = (
  <button
   type="button"
   onClick={handleStartExtraction}
   className="relative z-10 inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
   <Play className="h-3.5 w-3.5" />
   Run extraction
  </button>
 );

 const updated = formatDateShort(schema.updated_at).replace(/^(Today|Yesterday)$/, (m) => m.toLowerCase());
 const metaItems = [
  `${fieldCount} ${fieldCount === 1 ? 'field' : 'fields'}`,
  `${extractionCount} ${extractionCount === 1 ? 'extraction' : 'extractions'}`,
  ...(isListMode ? [`Updated ${updated}`] : []),
 ];

 const metaLine = (
  <p className="flex flex-wrap items-center gap-x-1.5 text-xs leading-5 text-ink-soft tabular-nums">
   {metaItems.map((item, i) => (
    <React.Fragment key={item}>
     {i > 0 && <span aria-hidden="true">·</span>}
     <span>{item}</span>
    </React.Fragment>
   ))}
   {schema.is_verified && (
    <>
     <span aria-hidden="true">·</span>
     <span className="inline-flex items-center gap-1 text-foreground">
      <BadgeCheck className="h-3.5 w-3.5" />
      Verified
     </span>
    </>
   )}
  </p>
 );

 const title = (
  <h2 className="min-w-0 text-[15px] font-medium leading-snug text-foreground line-clamp-2">
   <Link
    href={`/schemas/${schema.id}`}
    className="rounded-sm after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
   >
    {schema.name}
   </Link>
  </h2>
 );

 const badge = schema.status ? <SchemaStatusBadge status={schema.status} size="sm" className="shrink-0" /> : null;

 const description = (
  <p className={cn("text-sm leading-6 text-ink-soft", isListMode ? "line-clamp-1" : "line-clamp-3")}>
   {schema.description || 'No description'}
  </p>
 );

 const author = schema.user?.email ? (
  <p className="truncate text-xs leading-5 text-ink-soft">{schema.user.email}</p>
 ) : null;

 return (
  <BaseCard
   variant="light"
   clickable={false}
   className={cn("group relative h-full p-0 sm:p-0", isListMode && "w-full", className)}
  >
   {isListMode ? (
    <div className="flex items-center gap-6 px-5 py-4">
     <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2.5">
       {title}
       {badge}
      </div>
      {metaLine}
      {description}
     </div>
     <div className="flex shrink-0 items-center gap-1">
      {runButton}
      {menu}
     </div>
    </div>
   ) : (
    <div className="flex h-full flex-col">
     <div className="flex flex-1 flex-col gap-1.5 p-5">
      <div className="flex items-start justify-between gap-3">
       {title}
       {badge}
      </div>
      {metaLine}
      <div className="mt-2">{description}</div>
      {author && <div className="mt-auto pt-3">{author}</div>}
     </div>
     <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
      {runButton}
      {menu}
     </div>
    </div>
   )}

   <DeleteConfirmationDialog
    open={deleteDialogOpen}
    onOpenChange={setDeleteDialogOpen}
    onConfirm={handleDeleteConfirm}
    isDeleting={isDeleting}
    title="Delete schema"
    description={`Delete "${schema.name}"? This can't be undone.`}
   />
  </BaseCard>
 );
}
