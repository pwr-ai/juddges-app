'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExtractionSchema } from '@/types/extraction_schemas';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
 AlertDialog,
 AlertDialogAction,
 AlertDialogCancel,
 AlertDialogContent,
 AlertDialogDescription,
 AlertDialogFooter,
 AlertDialogHeader,
 AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { Pencil, Download, Trash2, Copy, Play } from 'lucide-react';
import YAML from 'yaml';
import { parseSchemaToFields, flattenSchemaFields, parseSchemaText, getFieldTypeLabel, formatSchemaFieldName } from '@/lib/schema-utils';
import { SchemaFieldsTable } from '@/components/schemas/SchemaFieldsTable';
import { SchemaPreview } from '@/lib/styles/components/schemas/SchemaPreview';
import { useAuth } from '@/contexts/AuthContext';
import { PageContainer, SchemaStatusBadge, VerifiedBadge } from '@/lib/styles/components';
import { Button } from '@/components/ui/button';
import { Headline } from '@/components/editorial';
import { cn } from '@/lib/utils';
import { SchemaStatus } from '@/types/extraction_schemas';
import { schemaStudioHref } from '@/lib/schemas/studio-url';
import { SchemaPanelNav } from '@/components/schemas/SchemaPanelNav';

interface SchemaDetailClientProps {
 initialSchema: ExtractionSchema;
}

export default function SchemaDetailClient({ initialSchema }: SchemaDetailClientProps) {
 const router = useRouter();
 const { user } = useAuth();
 const schema = initialSchema;
 const [showRawSchema, setShowRawSchema] = useState(false);
 const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
 const [isDeleting, setIsDeleting] = useState(false);

 // Format date for display
 const formatDate = (dateString: string) => {
 const date = new Date(dateString);
 return date.toLocaleDateString('en-US', {
 year: 'numeric',
 month: 'short',
 day: 'numeric',
 hour: '2-digit',
 minute: '2-digit',
 });
 };

 const handleOpenInStudio = () => {
 if (!schema) return;
 router.push(schemaStudioHref(schema.id));
 };

 const handleDuplicate = () => {
 if (!schema) return;
 router.push(schemaStudioHref(schema.id, { duplicate: 'true' }));
 };

 const handleExportSchema = () => {
 if (!schema) return;

 const schemaData = {
 name: schema.name,
 description: schema.description,
 type: schema.type,
 category: schema.category,
 schema: schema.text,
 dates: schema.dates,
 };

 const dataStr = JSON.stringify(schemaData, null, 2);
 const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
 const exportFileDefaultName = `${schema.name.replace(/\s+/g, '_')}_schema.json`;

 const linkElement = document.createElement('a');
 linkElement.setAttribute('href', dataUri);
 linkElement.setAttribute('download', exportFileDefaultName);
 linkElement.click();

 toast.success(`Schema exported as ${exportFileDefaultName}`);
 };

 const handleDeleteClick = () => {
 setDeleteDialogOpen(true);
 };

 const handleDeleteConfirm = async () => {
 if (!schema) return;

 setIsDeleting(true);
 try {
 const response = await fetch(`/api/schemas?id=${schema.id}`, {
 method: 'DELETE',
 });

 if (!response.ok) {
 const errorData = await response.json().catch(() => ({}));
 throw new Error(errorData.message || 'Failed to delete schema');
 }

 toast.success(`Deleted "${schema.name}"`);

 router.push('/schemas');
 } catch (error) {
 const errorMessage = error instanceof Error ? error.message : 'An error occurred';
 toast.error(`Couldn't delete the schema: ${errorMessage}`);
 } finally {
 setIsDeleting(false);
 setDeleteDialogOpen(false);
 }
 };

 // Check if schema belongs to current user
 const isSchemaOwner = (): boolean => {
 if (!user || !schema?.user_id) return false;
 return schema.user_id === user.id;
 };

 return (
 <PageContainer fillViewport width="standard">
 <header className="flex flex-col gap-4">
 {/* Panel switch: overview / studio of the same schema */}
 <SchemaPanelNav
 schemaId={schema.id}
 active="overview"
 showStudio={isSchemaOwner()}
 className="-mt-1 border-b border-rule"
 />
 <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
 <div className="flex max-w-3xl flex-col gap-2">
 <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
 <Headline as="h1">{schema.name}</Headline>
 {(schema.status || schema.is_verified) && (
 <span className="flex items-center gap-2">
 {schema.status && (
 <SchemaStatusBadge status={schema.status as SchemaStatus} size="sm" />
 )}
 {schema.is_verified && <VerifiedBadge size="sm"/>}
 </span>
 )}
 </div>
 {schema.description && (
 <p className="text-[15px] leading-6 text-ink-soft">{schema.description}</p>
 )}
 </div>
 <div className="flex shrink-0 flex-wrap gap-2">
 <Button onClick={() => router.push(`/extract?schema=${schema.id}`)}>
 <Play aria-hidden />
 Run extraction
 </Button>
 {isSchemaOwner() && (
 <Button variant="outline" onClick={handleOpenInStudio}>
 <Pencil aria-hidden />
 Edit in studio
 </Button>
 )}
 <Button variant="outline" onClick={handleDuplicate}>
 <Copy aria-hidden />
 Duplicate
 </Button>
 <Button variant="outline" onClick={handleExportSchema}>
 <Download aria-hidden />
 Export
 </Button>
 {isSchemaOwner() && (
 <Button variant="ghost" onClick={handleDeleteClick} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
 <Trash2 aria-hidden />
 Delete
 </Button>
 )}
 </div>
 </div>
 <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
 <div className="flex gap-1.5">
 <dt className="text-ink-muted">Created</dt>
 <dd className="tabular-nums text-ink-soft">{formatDate(schema.created_at)}</dd>
 </div>
 <div className="flex gap-1.5">
 <dt className="text-ink-muted">Updated</dt>
 <dd className="tabular-nums text-ink-soft">{formatDate(schema.updated_at)}</dd>
 </div>
 {schema.user?.email && (
 <div className="flex gap-1.5">
 <dt className="text-ink-muted">Author</dt>
 <dd className="text-ink-soft">{schema.user.email}</dd>
 </div>
 )}
 </dl>
 </header>

 <section aria-labelledby="schema-fields-title" className="flex flex-col gap-4">
 <h2 id="schema-fields-title" className="text-base font-medium text-foreground">Fields</h2>
 <Tabs defaultValue="table" className="w-full">
 <TabsContent value="table" className="mt-0">
 <SchemaFieldsTable fields={flattenSchemaFields(parseSchemaToFields(schema.text))} />
 </TabsContent>
 <TabsContent value="json" className="mt-0">
 <ScrollArea className="h-[400px] max-h-[50vh] w-full rounded-lg border border-border bg-card">
 <pre className="whitespace-pre-wrap p-4 font-mono text-sm">{JSON.stringify(schema.text, null, 2)}</pre>
 </ScrollArea>
 </TabsContent>
 <TabsContent value="yaml" className="mt-0">
 <ScrollArea className="h-[400px] max-h-[50vh] w-full rounded-lg border border-border bg-card">
 <pre className="whitespace-pre-wrap p-4 font-mono text-sm">{YAML.stringify(schema.text)}</pre>
 </ScrollArea>
 </TabsContent>
 </Tabs>
 </section>

 <SchemaPreview schema={schema} />

 {/* Delete Confirmation Dialog */}
 <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>Delete this schema?</AlertDialogTitle>
 <AlertDialogDescription>
 &quot;{schema.name}&quot; will be removed for good. Extraction jobs that used it keep their results.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
 <AlertDialogAction
 onClick={handleDeleteConfirm}
 disabled={isDeleting}
 className="min-w-24 bg-destructive text-white hover:bg-destructive/90"
 >
 {isDeleting ? 'Deleting' : 'Delete'}
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>
 </PageContainer>
 );
}
