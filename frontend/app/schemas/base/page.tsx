'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, Copy, Download, FileJson, Table as TableIcon } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
 PageContainer,
 LoadingIndicator,
 ErrorCard,
} from '@/lib/styles/components';
import { Button } from '@/components/ui/button';
import { Headline } from '@/components/editorial';
import { cn } from '@/lib/utils';
import { parseSchemaToFields, flattenSchemaFields } from '@/lib/schema-utils';
import { SchemaFieldsTable } from '@/components/schemas/SchemaFieldsTable';
import { useTranslation } from '@/contexts/LanguageContext';

type SchemaLocale = 'en' | 'pl';

interface BaseSchemaDefinitionResponse {
 schema_key: string;
 default_locale: SchemaLocale;
 available_locales: SchemaLocale[];
 schemas: Record<string, Record<string, unknown>>;
}

export default function BaseSchemaPage(): React.JSX.Element {
 const router = useRouter();
 const { locale: appLocale } = useTranslation();
 const [loading, setLoading] = useState(true);
 const [errorMessage, setErrorMessage] = useState<string | null>(null);
 const [definition, setDefinition] = useState<BaseSchemaDefinitionResponse | null>(null);
 const appSchemaLocale: SchemaLocale = appLocale === 'pl' ? 'pl' : 'en';
 const [selectedLocale, setSelectedLocale] = useState<SchemaLocale>(appSchemaLocale);

 // Follow the app locale whenever it changes; the user can override it with the tabs.
 const [prevAppLocale, setPrevAppLocale] = useState(appLocale);
 if (prevAppLocale !== appLocale) {
 setPrevAppLocale(appLocale);
 setSelectedLocale(appSchemaLocale);
 }

 // Fall back to the default locale when the selected one is not offered.
 const activeLocale: SchemaLocale =
 definition && !new Set(definition.available_locales || []).has(selectedLocale)
 ? definition.default_locale || 'en'
 : selectedLocale;

 const loadDefinition = useCallback(
 () =>
 fetch('/api/extractions/base-schema/definition', {
 method: 'GET',
 })
 .then((response) => {
 if (!response.ok) {
 throw new Error('Failed to fetch base schema definition');
 }
 return response.json();
 })
 .then((data: BaseSchemaDefinitionResponse) => {
 setDefinition(data);
 setErrorMessage(null);
 })
 .catch((error) => {
 const message = error instanceof Error ? error.message : 'An error occurred';
 setErrorMessage(message);
 toast.error('Failed to load base schema definition');
 })
 .finally(() => {
 setLoading(false);
 }),
 []
 );

 const fetchDefinition = useCallback(() => {
 setLoading(true);
 void loadDefinition();
 }, [loadDefinition]);

 useEffect(() => {
 void loadDefinition();
 }, [loadDefinition]);

 const activeSchema = useMemo(() => {
 if (!definition) return null;
 return (
 definition.schemas?.[activeLocale] ||
 definition.schemas?.[definition.default_locale] ||
 null
 );
 }, [definition, activeLocale]);

 const fieldStats = useMemo(() => {
 if (!activeSchema) return { total: 0, required: 0 };
 const properties = activeSchema.properties as Record<string, unknown> | undefined;
 const required = activeSchema.required as unknown[] | undefined;
 return {
 total: properties ? Object.keys(properties).length : 0,
 required: Array.isArray(required) ? required.length : 0,
 };
 }, [activeSchema]);

 const flattenedFields = useMemo(() => {
 if (!activeSchema) return [];
 return flattenSchemaFields(parseSchemaToFields(activeSchema));
 }, [activeSchema]);

 const schemaJson = useMemo(() => {
 if (!activeSchema) return '';
 return JSON.stringify(activeSchema, null, 2);
 }, [activeSchema]);

 const handleCopyJson = async (): Promise<void> => {
 try {
 await navigator.clipboard.writeText(schemaJson);
 toast.success('Schema JSON copied');
 } catch {
 toast.error("Couldn't copy the schema JSON");
 }
 };

 const handleDownloadJson = (): void => {
 if (!activeSchema) return;
 const blob = new Blob([schemaJson], { type: 'application/json' });
 const url = URL.createObjectURL(blob);
 const link = document.createElement('a');
 link.href = url;
 link.download = `base-schema-${activeLocale}.json`;
 link.click();
 URL.revokeObjectURL(url);
 toast.success(`Downloaded base-schema-${activeLocale}.json`);
 };

 if (loading) {
 return (
 <PageContainer fillViewport className="flex items-center justify-center">
 <LoadingIndicator message="Loading base schema" variant="centered" size="lg" />
 </PageContainer>
 );
 }

 if (errorMessage || !definition || !activeSchema) {
 return (
 <PageContainer fillViewport className="flex items-center justify-center">
 <ErrorCard
 title="The base schema didn't load"
 message={errorMessage || 'The base schema definition is not available.'}
 onRetry={fetchDefinition}
 />
 </PageContainer>
 );
 }

 const segment = (active: boolean) =>
 cn(
 "inline-flex h-8 items-center gap-2 rounded-sm px-3 text-sm transition-colors duration-150 active:scale-[0.98]",
 active ? "bg-selection text-foreground" : "text-ink-soft hover:text-foreground"
 );

 return (
 <PageContainer fillViewport width="standard">
 <header className="flex flex-col gap-4">
 <Button variant="ghost" size="sm" className="-ml-2 w-fit text-ink-soft" onClick={() => router.push('/schemas')}>
 <ArrowLeft aria-hidden />
 Schemas
 </Button>
 <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
 <div className="flex max-w-2xl flex-col gap-2">
 <Headline as="h1">Base schema</Headline>
 <p className="text-[15px] leading-6 text-ink-soft">
 Every judgment added to the app is extracted with this schema. It comes in English and Polish.
 </p>
 </div>
 <div className="flex shrink-0 flex-wrap gap-2">
 <Button variant="outline" onClick={handleCopyJson}>
 <Copy aria-hidden />
 Copy JSON
 </Button>
 <Button variant="outline" onClick={handleDownloadJson}>
 <Download aria-hidden />
 Download JSON
 </Button>
 </div>
 </div>
 </header>

 <Tabs defaultValue="table" className="flex flex-col gap-4">
 <div className="flex flex-col gap-3 md:flex-row md:items-center">
 <div className="flex h-9 w-fit items-center gap-0.5 rounded-md border border-border bg-card p-0.5" role="group" aria-label="Schema language">
 <button type="button" onClick={() => setSelectedLocale('en')} aria-pressed={activeLocale === 'en'} className={segment(activeLocale === 'en')}>
 English
 </button>
 <button type="button" onClick={() => setSelectedLocale('pl')} aria-pressed={activeLocale === 'pl'} className={segment(activeLocale === 'pl')}>
 Polish
 </button>
 </div>
 <TabsList className="h-9 w-fit gap-0.5 rounded-md border border-border bg-card p-0.5">
 <TabsTrigger value="table" className="h-8 flex-none gap-2 rounded-sm border-transparent px-3 font-normal text-ink-soft shadow-none data-[state=active]:border-transparent data-[state=active]:bg-selection data-[state=active]:text-foreground data-[state=active]:shadow-none">
 <TableIcon className="size-4" aria-hidden />
 Table
 </TabsTrigger>
 <TabsTrigger value="json" className="h-8 flex-none gap-2 rounded-sm border-transparent px-3 font-normal text-ink-soft shadow-none data-[state=active]:border-transparent data-[state=active]:bg-selection data-[state=active]:text-foreground data-[state=active]:shadow-none">
 <FileJson className="size-4" aria-hidden />
 JSON
 </TabsTrigger>
 </TabsList>
 <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted md:ml-auto">
 <span className="tabular-nums">{fieldStats.total} fields, {fieldStats.required} required</span>
 <span className="font-mono text-xs">{definition.schema_key}</span>
 </p>
 </div>

 <TabsContent value="table" className="mt-0">
 <SchemaFieldsTable fields={flattenedFields} />
 </TabsContent>

 <TabsContent value="json" className="mt-0">
 <ScrollArea className="h-[540px] w-full rounded-lg border border-border bg-card">
 <pre className="whitespace-pre-wrap p-4 font-mono text-sm text-foreground">{schemaJson}</pre>
 </ScrollArea>
 </TabsContent>
 </Tabs>
 </PageContainer>
 );
}
