'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, Copy, Download, FileJson, Globe, Table as TableIcon } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
 PageContainer,
 LightCard,
 VariantButton,
 LoadingIndicator,
 ErrorCard,
 Badge,
} from '@/lib/styles/components';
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
 const setActiveLocale = setSelectedLocale;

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
 toast.success('Schema JSON copied to clipboard');
 } catch {
 toast.error('Failed to copy schema JSON');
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
 <LoadingIndicator
 message="Loading base schema..."
 subtitle="Fetching English and Polish schema variants"
 subtitleIcon={FileJson}
 variant="centered"
 size="lg"
 />
 </PageContainer>
 );
 }

 if (errorMessage || !definition || !activeSchema) {
 return (
 <PageContainer fillViewport className="flex items-center justify-center">
 <ErrorCard
 title="Failed to Load Base Schema"
 message={errorMessage || 'Base schema definition not available'}
 onRetry={fetchDefinition}
 />
 </PageContainer>
 );
 }

 return (
 <PageContainer fillViewport width="wide">
 <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
 <VariantButton intent="secondary" icon={ArrowLeft} onClick={() => router.push('/schemas')}>
 Back to Schemas
 </VariantButton>
 <div className="flex items-center gap-2">
 <VariantButton intent="secondary" size="sm"icon={Copy} onClick={handleCopyJson}>
 Copy JSON
 </VariantButton>
 <VariantButton intent="secondary" size="sm" icon={Download} onClick={handleDownloadJson}>
 Download JSON
 </VariantButton>
 </div>
 </div>

      <LightCard
        padding="lg"
        showBorder={true}
        showShadow={false}
        className="hover:border-rule-strong transition-colors"
      >
        <div className="space-y-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-semibold">Base Judgment Extraction Schema</h1>
              <p className="mt-1 text-sm text-foreground/80">
                This is the canonical schema used to extract structured information from all judgments added to the app.
              </p>
            </div>
            <Badge variant="outline" className="w-fit rounded-none border-rule">
              {definition.schema_key}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-none border border-rule p-3">
            <Globe className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground mr-1">Schema language:</span>
            <button
              type="button"
              onClick={() => setActiveLocale('en')}
              className={cn(
                'rounded-none border px-3 py-1 text-sm transition-colors',
                activeLocale === 'en'
                  ? 'bg-oxblood text-white border-oxblood'
                  : 'border-rule hover:bg-parchment-deep text-ink'
              )}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setActiveLocale('pl')}
              className={cn(
                'rounded-none border px-3 py-1 text-sm transition-colors',
                activeLocale === 'pl'
                  ? 'bg-oxblood text-white border-oxblood'
                  : 'border-rule hover:bg-parchment-deep text-ink'
              )}
            >
              Polish
            </button>
            <div className="ml-auto flex items-center gap-2 text-xs md:text-sm">
              <Badge variant="secondary" className="rounded-none bg-parchment-deep text-ink border-rule border">{fieldStats.total} fields</Badge>
              <Badge variant="secondary" className="rounded-none bg-parchment-deep text-ink border-rule border">{fieldStats.required} required</Badge>
            </div>
          </div>

          <Tabs defaultValue="table" className="w-full">
            <TabsList className="grid w-full grid-cols-2 max-w-sm">
              <TabsTrigger value="table" className="flex items-center gap-2">
                <TableIcon className="h-4 w-4" />
                Table
              </TabsTrigger>
              <TabsTrigger value="json" className="flex items-center gap-2">
                <FileJson className="h-4 w-4" />
                JSON
              </TabsTrigger>
            </TabsList>

            <TabsContent value="table" className="mt-4">
              <SchemaFieldsTable fields={flattenedFields} />
            </TabsContent>

            <TabsContent value="json" className="mt-4">
              <ScrollArea className="h-[540px] w-full rounded-none border border-rule bg-parchment-deep/30">
                <pre className="p-4 text-sm whitespace-pre-wrap font-mono">{schemaJson}</pre>
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </div>
      </LightCard>
 </PageContainer>
 );
}
